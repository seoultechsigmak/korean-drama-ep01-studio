"""This computer selects its own Higgsfield project and video folder, independently of the ZIP."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading

from studio_production import Ledger, Production, billing_workspace, check_disk, project, require

SUPPORT = Path.home() / 'Library' / 'Application Support' / 'InternationalStudio'

CHOOSE_PROJECT = '''
on run argv
    set titleText to item 1 of argv
    set choices to items 2 thru -1 of argv
    activate
    set response to choose from list choices with title "국제교류처 제작실" with prompt titleText OK button name "선택" cancel button name "취소"
    if response is false then return ""
    set selectedItem to item 1 of response
    repeat with ix from 1 to count of choices
        if (item ix of choices) is selectedItem then return ix as string
    end repeat
    return ""
end run
'''

CHOOSE_FOLDER = '''
on run argv
    activate
    try
        set destination to choose folder with prompt "생성한 원본과 추가 샷의 저장 폴더를 선택하세요."
        return POSIX path of destination
    on error number -128
        return ""
    end try
end run
'''


def dialog(script, *args):
    # Names travel as arguments, never as AppleScript source.
    try:
        result = subprocess.run(['/usr/bin/osascript', '-', *args], input=script, encoding='utf8',
                                capture_output=True, timeout=600)
    except subprocess.TimeoutExpired:
        raise ValueError('선택 시간이 지났습니다. 다시 시도하세요.') from None
    require(result.returncode == 0, 'Mac 선택 창을 열 수 없습니다. 터미널과 시스템 접근 권한을 확인하세요.')
    value = result.stdout.rstrip('\r\n')
    require(value, '설정 선택을 취소했습니다. 기존 설정을 유지합니다.')
    return value


def projects(hf):
    workspace = billing_workspace(hf)
    args = dict(workspace_id=workspace['id'], surface='cinematic_studio', archived=False, size=50)
    choices, seen = {}, set()
    while True:
        page = hf.call('list_projects', args.copy())
        for row in page['items']:
            # Generation bills the selected workspace. Do not silently bill a
            # personal workspace for a project owned by another team.
            if row.get('workspace_id') == workspace['id']:
                choices[row['project_id']] = row['name']
        if not page.get('has_more'):
            break
        cursor = page.get('cursor')
        require(cursor and cursor not in seen, '프로젝트 목록을 끝까지 확인하지 못했습니다.')
        seen.add(cursor)
        args['cursor'] = cursor
    require(choices, '현재 결제 작업공간에 사용 가능한 Cinema Studio 프로젝트가 없습니다. 힉스필드에서 프로젝트를 만들거나 팀 접근 권한을 확인하세요.')
    return workspace, list(choices.items())


def storage_path(support, scope):
    account = (scope['workspace_id'] + '/' + scope['project_id']).encode()
    return support / ('jobs-' + hashlib.sha256(account).hexdigest()[:24] + '.sqlite3')


class MacProduction(Production):
    def __init__(self, *, support=SUPPORT, **kwargs):
        self.support = support
        support.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.config = support / 'settings.json'
        self.setup_lock = threading.RLock()
        self.title = ''
        self.workspace_label = ''
        super().__init__(db=support / 'unset.sqlite3', scope={}, output=None, **kwargs)
        if self.config.exists():
            try:
                self.use(json.loads(self.config.read_text(encoding='utf8')))
            except (ValueError, KeyError, TypeError):
                # Ask the user to pick again instead of guessing a destination.
                pass

    def use(self, data):
        scope = {key: data[key] for key in ('project_id', 'workspace_id')}
        location = Path(data['output'])
        require(location.is_absolute() and all(isinstance(v, str) and v for v in scope.values()), '저장한 설정을 확인하세요.')
        self.title, self.workspace_label = data['title'], data['workspace_label']
        # Asset choices in an already configured review belong to the previous project.
        # Preserve the first review's attachments while the user picks a project initially.
        if self.scope and (self.scope != scope or self.output != location):
            self.files.clear()
        self.ledger = Ledger(storage_path(self.support, scope))
        self.scope, self.output = scope, location
        self.tickets.clear()
        # Quotes and picked frames belong to a specific project and output directory.
        if hasattr(self,'pickup_tickets'):
            self.pickup_tickets.clear()
        if hasattr(self,'rescue_tickets'):
            self.rescue_tickets.clear()

    def configure(self, request):
        with self.setup_lock, self.lock:
            require(not self.state['busy'], '작업이 끝난 후 설정을 변경하세요.')
            if self.two_step:
                from studio_references import waiting
                require(not waiting(self), '준비한 레퍼런스를 검토하거나 검토를 종료한 뒤 설정을 변경하세요.')
            with self.connector() as hf:
                workspace, entries = projects(hf)
            label = workspace.get('name') or ('개인 작업공간' if workspace['type'] == 'private' else '팀 작업공간')
            labels = [f"{i}. {' '.join(name.split())[:130]}  ·  {pid[:8]}" for i, (pid, name) in enumerate(entries, 1)]
            chosen = int(dialog(CHOOSE_PROJECT, f'{label}에서 에셋과 검수한 컷을 공유하고 크레딧을 사용할 프로젝트를 선택하세요.', *labels))
            require(1 <= chosen <= len(entries), '프로젝트를 다시 선택하세요.')
            pid, _ = entries[chosen - 1]
            scope = dict(workspace_id=workspace['id'], project_id=pid)
            dest = Path(dialog(CHOOSE_FOLDER)).resolve(strict=True)
            check_disk(dest)
            with self.connector() as hf:
                title = project(hf, scope)
            data = dict(scope, output=str(dest), title=title, workspace_label=label)
            with tempfile.NamedTemporaryFile(dir=self.support, mode='w', encoding='utf8',
                                             delete=False, prefix='settings-', suffix='.tmp') as out:
                json.dump(data, out, ensure_ascii=False)
            os.replace(out.name, self.config)
            self.use(data)
            self.state.update(current='', completed=[], cost=0, message='', error='')
            return dict(project=title, workspace=label, output=str(dest))

    def voices(self, request):
        # Prevent a simultaneous project change from mixing the teams' voice lists.
        with self.setup_lock:
            return super().voices(request)

    def location(self, request):
        with self.setup_lock:
            return super().location(request)

    def cast(self, request):
        with self.setup_lock:
            return super().cast(request)

    def prepare(self, request):
        require(request.get('reviewed') is True, '프리비즈에서 구도를 먼저 확인하세요.')
        with self.setup_lock:
            if not self.scope:
                self.configure({})
            summary = super().prepare(request)
            summary['workspace'] = self.workspace_label
            return summary

    def status(self):
        state = super().status()
        if not self.scope:
            state['output'] = '생성 설정에서 프로젝트와 저장 폴더를 선택하세요.'
        else:
            state.update(project=self.title, workspace=self.workspace_label)
        return state
