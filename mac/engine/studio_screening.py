"""An episode link and offline viewing copy. Original MP4s stay in place."""
import html
import re
import tempfile
from pathlib import Path
from urllib.parse import quote
from studio_pickups import _sources


def write_review(runner, episode, limit=30):
    if not re.fullmatch(r'[0-9]+-[0-9]+', episode) or limit not in (30,45):
        raise ValueError('회차와 영상 버전을 확인하세요.')
    root=runner.output.resolve()
    target=root/(f'{episode}화_45초_영상확인.html' if limit==45 else f'{episode}화_영상확인.html')
    entries=[]
    url=f'http://127.0.0.1:48317/?episode={episode}&amp;tab=films&amp;limit={limit}'
    videos=_sources(runner,episode,limit).values()
    for video in sorted(videos,key=lambda v:(v['legacy'],v['scene'],v['group'])):
        scene,number=video['scene'],video['group']
        src=quote(video['path'].relative_to(root).as_posix())
        link=('이전 영상 · 보기 전용' if video['legacy'] else
              f'<a href="{url}&amp;scene={scene}">이 씬에서 샷 선택</a>')
        entries.append(f'<article><h2>S#{scene} 영상 {number}</h2><video controls preload="metadata" src="{src}"></video>{link}</article>')
    label=f"{episode}화 · {'Happy Wan' if limit==45 else 'Muse Video 2.0'} · {limit}초"
    page=f"""<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>{html.escape(label)}</title><style>body{{font:16px system-ui;color:#193141;margin:4%}}main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:28px}}a{{color:#155643}}video{{width:100%;display:block;margin-bottom:12px}}h2{{font-size:18px}}</style>
<h1>{html.escape(label)}</h1><a href="{url}">전체 영상에서 샷 선택</a><main>{''.join(entries)}</main></html>"""
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        f=Path(tmp)/target.name
        f.write_text(page,encoding='utf8')
        if target.exists() and not target.read_text(encoding='utf8',errors='ignore').startswith('<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport"'):
            raise ValueError('같은 이름의 파일이 있습니다.')
        f.replace(target)
    return target
