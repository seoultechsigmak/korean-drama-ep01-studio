// Review in the studio. Only the loopback application can ask for a paid submission.
(() => {
  'use strict';
  const local = 'http://127.0.0.1:48317';
  const pages = 'https://seoultechsigmak.github.io';
  const onPC = location.origin === local;
  const onMac = /Mac/.test(navigator.platform);
  const windowsWeb = location.origin===pages && /^Win/.test(navigator.platform)
    && location.pathname.startsWith('/korean-drama-ep01-studio/') && window.top===window.self;
  const connected = onPC || windowsWeb;
  const connectionHelp='Windows 제작실에 연결할 수 없습니다. 브라우저에서 로컬 네트워크 접근을 허용하고 진행 내역을 다시 확인하세요.';
  function request(action, options={}) {
    if (!windowsWeb) return fetch('/api/'+action,options);
    return fetch(local+'/api/'+action,{...options,credentials:'omit',redirect:'error',
      referrer:pages+'/korean-drama-ep01-studio/',referrerPolicy:'unsafe-url',
      headers:{...options.headers,'X-Studio-Client':'windows-v1'}});
  }
  const library=document.querySelector('.cuts-link');
  if(library)library.hidden=!onMac;
  const start = onMac ? '제작실_시작.command' : '제작실_시작.cmd';
  const reviewed = new WeakSet(), edits = new Map();
  const chosenFiles = new Map();
  const el = (type, text, cls) => {
    const node = document.createElement(type);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const button = (label, fn, cls) => {
    const b = el('button', label, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const versionName = v => v === 2 ? '버전 2' : '기존';
  // Group ids include the duration. Preserve the original draft keys for version 1.
  const editPrefix = g => (g.promptVersion === 2 ? 'production-edit-v2:' : 'production-edit:') + g.id + ':';
  const revision = g => {
    // Keep existing browser drafts keyed to the previous template header.
    const original = g.text.replace(/16:9 · 720p (?=· (?:Audio ON|오디오 켬))/, '16:9 · 1080p ');
    let hash = 2166136261;
    for (let i = 0; i < original.length; ++i) hash = Math.imul(hash ^ original.charCodeAt(i), 16777619);
    return editPrefix(g) + (hash >>> 0);
  };
  function savedText(g) {
    const key = revision(g);
    if (!edits.has(key)) {
      try {
        let value = localStorage.getItem(key);
        if (g.promptVersion === 2) {
          if (value !== null) edits.set(key,value);
          return value ?? g.text;
        }
        if (value===null && Object.keys(localStorage).some(k=>k.startsWith('production-edit:'+g.id+':'))) {
          value=StudioVariants.migrateSheet(g,old=>localStorage.getItem(revision(old)));
        }
        if (value === null && g.previousCastText) {
          value = localStorage.getItem(revision({...g,text:g.previousCastText}));
        }
        const previousCafe='Place the unattended laptop near the restroom, away from 아델 and 루카스.';
        const correctedCafe='Keep the labelled teacher’s laptop by the restroom. The unattended laptop and phone stay on the other two tables.';
        if(value===null && g.text.includes(correctedCafe)){
          const stored=localStorage.getItem(revision({...g,text:g.text.replace(correctedCafe,previousCafe)}));
          if(stored!==null)value=stored.replace(previousCafe,correctedCafe);
        }
        if (value === null && g.previousVoiceText) {
          value = localStorage.getItem(revision({...g,text:g.previousVoiceText}));
        }
        if (value === null && g.previousTemplate) {
          const old = localStorage.getItem(revision(g.previousTemplate));
          if (old !== null) value = StudioVariants.migrate(g, old, g.previousTemplate);
        }
        if (value === null && g.limit === 45 && g.sourceGroup) {
          const old = localStorage.getItem(revision(g.sourceGroup));
          if (old !== null) value = StudioVariants.migrate(g, old);
        }
        if (value !== null) edits.set(key, value.replace(/16:9 · 1080p (?=· (?:Audio ON|오디오 켬))/, '16:9 · 720p '));
      } catch {}
    }
    return edits.has(key) ? edits.get(key) : g.text;
  }
  let resolved = new WeakMap();
  function edited(g) {
    const all = g && StudioVariants.siblings(g);
    if (!all) return g;
    if (!resolved.has(g)) {
      const current = StudioVariants.applyVoices(all,savedText);
      all.forEach((base,i)=>resolved.set(base,current[i]));
    }
    return resolved.get(g);
  }
  let session;
  async function post(action, data = {}, file) {
    if (!connected) throw Error('이 컴퓨터에서 ' + start + '를 열어 주세요.');
    if (!session) {
      const res = await request('session',{cache:'no-store'}).catch(()=>null);
      if(!res?.ok)throw Error(windowsWeb?connectionHelp:'실행기 연결을 확인하세요.');
      const info = await res.json();
      if (info.voicePolicy !== 'episode-v1' || info.staging !== 'previs-v1' || info.castPolicy !== 'cast-v1' || info.propPolicy !== 'single-nb3-v1' || info.directionPolicy !== 'direction-v2' || info.preflightPolicy !== 'preflight-v1' || info.videoPolicy !== 'physical-action-v1' || !StudioAssets.reviewFiles) throw Error('프롬프트 버전 2를 지원하는 최신 제작실 실행기로 다시 열어 주세요.');
      session = info.token;
    }
    const headers = {'X-Studio-Token': session};
    if (file) headers['X-Name'] = encodeURIComponent(file.name);
    else headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await request(action, {
        method: 'POST', headers, body: file || JSON.stringify(data),
        signal: action==='reference' ? globalThis.AbortSignal?.timeout?.(45000) : undefined
      });
    } catch {
      throw Error(windowsWeb?connectionHelp:'로컬 제작실 연결이 끊겼습니다. ' + start + '를 연 뒤 진행 내역을 확인하세요.');
    }
    if (response.status === 403) {
      session = null;
      throw Error('연결이 갱신되었습니다. 진행 내역을 확인하세요.');
    }
    if(action==='reviewfilm'&&response.ok)return response.blob();
    const result = await response.json();
    if (!response.ok) throw Error(result.error || '요청을 확인하세요.');
    return result;
  }

  let dialog, polling;
  function modal(title) {
    if (dialog) dialog.close();
    clearTimeout(polling);
    const d = el('dialog', undefined, 'production-dialog');
    dialog = d;
    const head = el('div', undefined, 'dialog-head');
    const body = el('div', undefined, 'dialog-body');
    const heading = el('h2', title);
    heading.id = 'production-title';
    d.setAttribute('aria-labelledby', heading.id);
    head.append(heading, button('닫기', () => d.close()));
    d.append(head, body);
    document.body.append(d);
    d.onclose = () => d.remove();
    d.showModal();
    return body;
  }

  const individualPolicy = '묶음이 보류돼도 개별 검수를 통과한 샷은 즉시 컷별영상에 올립니다. 보류한 묶음은 다음 영상의 참조로 쓰지 않습니다.';

  const layoutKey = () => ['front','previous'].find(k=>new URLSearchParams(location.search).get('layout')===k) || '';
  const layoutsByKey = {'':'최대 길이 우선',front:'앞 묶음 우선',previous:'기존 작업용'};
  function motionLabel(m) {
    if (!m) return '';
    const title = {dialogue:'대사',reaction:'표정·반응',movement:'이동',handoff:'소품 전달·배치',complex:'정밀 동작·접촉'}[m.level];
    return title+' · 권장 '+m.target+'초 이내'+(m.exception?' · 대사·연속 동작 보호로 연장':'');
  }

  function individualProgress(row, {total, delivered = [], pending = [], checking = [], held = [], reasons = {}}) {
    const labels = numbers => numbers.map(n => 'SH' + String(n).padStart(2, '0')).join(', ');
    row.append(el('p', (held.length?'묶음 보류':'개별 검수·전송 중')+' · 다음 영상의 참조에서 제외', 'prod-warn'));
    row.append(el('strong', '컷별영상 · 전체 ' + total + '샷 중 ' + delivered.length + '샷 전달'));
    if (delivered.length) row.append(el('p', '전달 완료 · ' + labels(delivered), 'prod-meta'));
    if (pending.length) row.append(el('p', '전달 대기 · ' + labels(pending), 'prod-warn'));
    for (const n of held) row.append(el('p', labels([n])+' 보류 · '+(reasons[n] || '세부 검수 필요'), 'prod-warn'));
    if (checking.length) row.append(el('p', '검수 대기 · ' + labels(checking), 'prod-meta'));
  }

  const credits = value => Number(value.toFixed(6)).toLocaleString('ko-KR',{maximumFractionDigits:6})+' 크레딧';
  function costs(rows){
    const bar=el('dl',undefined,'reference-costs');
    for(const [name,amount] of rows){
      const item=el('div');
      item.append(el('dt',name),el('dd',credits(amount)));
      bar.append(item);
    }
    return bar;
  }
  function notice(review) {
    const bar=document.getElementById('reference-notice');
    if(!bar)return;
    bar.hidden=!review;
    bar.replaceChildren();
    if(review)bar.append(el('strong',review.episode+'화 · '+review.seconds+'초 레퍼런스 검토 대기'),
      button('레퍼런스 검토하기',()=>historyPanel(),'primary'));
  }

  function referencePanel(box,d,review) {
    const {id,episode,seconds,spent,cap,videoCost,groups}=review;
    const section=el('section');
    section.id='reference-review';
    d.classList.add('reference-dialog');
    box.prepend(section);
    const header=el('div',undefined,'reference-intro');
    header.append(el('strong',episode+'화 · '+seconds+'초 · '+StudioAssets.title(seconds)+' · 영상 '+groups.length+'개'),
      el('p','실제 제작에 사용할 자료입니다. 사진은 눌러서 확대하고 음성은 재생해 확인해 주세요. 영상은 아직 제출하지 않았습니다.'),
      costs([['레퍼런스 사용액',spent],['영상 예상액',videoCost],['전체 상한',cap]]));
    const plan=el('details',undefined,'prod-entry');
    plan.append(el('summary','묶음별 영상 프롬프트와 예상 비용'));
    for(const g of groups){
      const entry=el('details');
      entry.append(el('summary',g.id+' · '+g.seconds+'초 · '+credits(g.cost)),el('pre',g.prompt));
      plan.append(entry);
    }
    const files=el('div');
    const controls=el('div',undefined,'reference-confirm');
    const agree=el('input');
    agree.id='video-consent';
    agree.type='checkbox';
    agree.disabled=true;
    const confirmation=el('label',undefined,'prod-agree');
    confirmation.append(agree,'이미지와 음성을 확인했습니다. 전체 상한 안에서 영상 생성, 검수와 통과한 컷 업로드를 승인합니다.');
    const approve=button('영상 제작 승인',e=>submit(e,false),'primary');
    approve.id='approve-video';
    approve.disabled=true;
    const discard=button('대기 해제',e=>submit(e,true));
    discard.id='discard-references';
    const actions=el('div',undefined,'prod-actions');
    const error=el('div');
    error.setAttribute('role','alert');
    const enough=spent+videoCost<=cap+1e-6;
    if(!enough)error.append(el('p','영상 예상액이 남은 상한을 초과합니다. 대기를 해제하고 제작 범위를 다시 선택해 주세요.','prod-warn'));
    actions.append(approve,discard);
    controls.append(el('h3','영상 제작 전 최종 확인'),
      el('p','남은 상한 '+credits(Math.max(0,cap-spent))+' · 영상 보정은 로컬에서만 합니다.','prod-meta'),
      confirmation,error,actions,
      el('p','대기를 해제해도 만든 자료는 남습니다. 이미 사용한 크레딧은 반환되지 않습니다.','prod-meta'));
    section.append(header,plan,files,controls);
    let loaded=false, sending=false;
    function update() {
      agree.disabled=sending||!loaded||!enough;
      approve.disabled=agree.disabled||!agree.checked;
      discard.disabled=sending;
    }
    agree.onchange=update;
    StudioAssets.reviewFiles({box:files,review,post,el,button,onReady:ready=>{
      loaded=ready;
      if(!ready)agree.checked=false;
      update();
    }});
    async function submit(event,release) {
      if(!event.isTrusted || sending || !d.open || !section.isConnected)return;
      if(release){
        if(!window.confirm('영상 제작 대기를 해제할까요? 새로 결제되지 않으며 만든 에셋은 그대로 남습니다. 이미 사용한 크레딧은 반환되지 않습니다.'))return;
      }else if(!loaded||!enough||!agree.checked||approve.disabled)return;
      sending=true;
      update();
      error.replaceChildren(el('p',release?'대기를 해제하고 있습니다…':'영상 제작을 시작하고 있습니다…','prod-meta'));
      try{
        if(release)await post('discard',{id,discard:true});
        else await post('video',{id,reviewed:true,approved:true,limit:cap});
        notice(null);
        if(d.open)void historyPanel();
      }catch(err){
        // The server may have accepted the request before the connection
        // closed. Re-query its state before allowing another approval.
        error.replaceChildren(el('p',err.message,'prod-warn'),button('진행 내역 다시 확인',()=>historyPanel()));
      }
    }
  }

  // Keep pending reviews discoverable after closing the dialog, restarting
  // the launcher or refreshing the page. This only reads server state.
  let statusTimer;
  async function findPending(open,showBusy=false) {
    clearTimeout(statusTimer);
    try{
      const state=await post('status');
      if(dialog?.open)return true;
      notice(state.referenceReview);
      if(open && (state.referenceReview || (showBusy&&state.busy)) && !document.querySelector('dialog[open]')){
        void historyPanel();
        return true;
      }else if(state.busy)statusTimer=setTimeout(()=>findPending(false),4000);
    }catch{/* A fresh Mac may still need project selection. The history button can retry. */}
    return false;
  }

  async function historyPanel() {
    clearTimeout(statusTimer);
    const box = modal('영상 생성 내역');
    const d = dialog;
    let busy=false;
    d.addEventListener('close',()=>{if(busy)void findPending(false);},{once:true});
    const read = async () => {
      if (!d.open) return;
      try {
        const state = await post('status');
        state.history=state.history.filter(item=>!/-45s-/i.test(item.id));
        if (!d.open) return;
        busy=state.busy;
        void refreshProgress();
        notice(state.referenceReview);
        box.replaceChildren(progress(state));
        if(!busy && state.referenceReview){
          d.querySelector('h2').textContent='레퍼런스 검토';
          referencePanel(box,d,state.referenceReview);
          box.append(el('h3','영상 생성 내역'));
        }

        if(state.error){const more=el('details');more.append(el('summary','상세 사유'),el('p',state.error));box.append(more);}
        if (state.busy) {
          box.append(el('p', '현재 작업 비용 ' + state.cost + ' 크레딧'));
          polling = setTimeout(read, 2500);
        } else if (!state.history.length && !state.referenceReview) box.append(el('p', '아직 제출한 영상이 없습니다.'));
        for (const item of state.history) {
          const row = el('section', undefined, 'prod-entry');
          if(item.job&&/보류/.test(item.stage||'')&&!item.result)row.append(button('영상 보기',()=>{clearTimeout(polling);watch([item]);}));
          const individualDone = item.individual?.pending?.length === 0 && item.individual?.checking?.length === 0;
          row.append(el('strong', readable(item.id) + ' · ' + item.cost + ' 크레딧'));
          if(item.job) row.title=item.job;
          if (!item.result && item.individual) individualProgress(row, item.individual);
          const audioNotice = item.result?.audioNotice || item.audioNotice;
          if (audioNotice) row.append(el('p', audioNotice, 'prod-warn'));
          if (item.colorMatch) {
            const c=item.colorMatch;
            row.append(el('p', (c.applied?'로컬 색보정 완료':c.warning?'색보정 확인 필요':'색상 확인')+' · '+c.reason,c.warning?'prod-warn':'prod-meta'));
          }
          if (item.stage) row.append(el('p',item.stage+(item.note?' · '+item.note:''),item.note?'prod-warn':'prod-meta'));
          if (item.result) {
            if (item.result.reviewed) row.append(el('strong',(item.result.corrected?'수정 후 재검수':'GPT 검수')+' 통과 · 컷별영상 '+item.result.delivered+'개 전달'));
            row.append(el('p', (item.result.rawOriginal?'원본 1개 · 색보정본 1개':'원본 1개')+' · 샷 ' + item.result.clips.length + '개 저장 완료'));
            const more = el('details');
            more.append(el('summary', '저장 파일 보기'), el('pre', [item.result.rawOriginal, item.result.original, ...item.result.clips].filter(Boolean).join('\n')));
            row.append(more);
            for (const warning of item.result.warnings) row.append(el('p', warning, 'prod-warn'));
          } else if (!item.job) {
            row.append(el('p', '제출 확인 중 · 작업 번호가 없으면 중복 생성이 차단됩니다.', 'prod-warn'));
          } else if (!state.busy && !state.referenceReview && !individualDone && !/보류/.test(item.stage||'')) {
            row.append(button('기존 영상 가져오기', async e => {
              e.currentTarget.disabled = true;
              try { await post('resume', {id:item.id}); await read(); }
              catch (err) { row.append(el('p', err.message, 'prod-warn')); }
            }));
          }
          box.append(row);
        }
      } catch (err) { box.replaceChildren(el('p', err.message, 'prod-warn'),button('다시 확인',read)); }
    };
    box.append(el('p', '진행 상황 확인 중…'));
    await read();
  }

  function handoff(plans) {
    const target=local;
    const body = modal('이 PC에서 생성 검토');
    body.append(el('strong',plans[0].episode+'화 · '+plans[0].limit+'초 · 프롬프트 '+versionName(plans[0].promptVersion)+' · '+plans.length+'묶음'));
    body.append(el('p', start + '를 먼저 실행해 주세요. 이 컴퓨터에서 이미지와 음성 레퍼런스 제작을 승인하고, 완성된 자료를 확인한 뒤 영상 제작을 따로 승인합니다.'));
    body.append(el('p', individualPolicy, 'prod-meta'));
    body.append(el('p', '새 창이 연결되지 않으면 실행 창과 팝업 허용 여부를 확인하세요.', 'prod-meta'));
    body.append(button('검토할 묶음 보내기', () => {
      const popup = window.open(target + '/?episode=' + encodeURIComponent(plans[0].episode) +
        '&tab=prompts&limit=' + plans[0].limit + '&promptVersion=' + plans[0].promptVersion + (layoutKey()?'&layout='+layoutKey():'') + '#review', '_blank');
      if (!popup) {body.append(el('p','팝업을 허용한 뒤 다시 시도하세요.'));return;}
      const ready = e => {
        if (e.source !== popup || e.origin !== target) return;
        if (['studio-ready','studio-ready-episode-v1','studio-ready-previs-v1','studio-ready-cast-v1','studio-ready-local-repair-only-v1','studio-ready-scene-color-v1','studio-ready-references-first-v1','studio-ready-physical-action-v1','studio-ready-preflight-v1'].includes(e.data)) {
          window.removeEventListener('message', ready);
          body.append(el('p','프롬프트 버전 2를 지원하는 최신 제작실 실행기로 다시 열어 주세요.','prod-warn'));
          return;
        }
        if (e.data !== 'studio-ready-direction-v2') return;
        window.removeEventListener('message', ready);
        popup.postMessage({kind:'review-studio', plans}, local);
      };
      window.addEventListener('message', ready);
      setTimeout(() => window.removeEventListener('message', ready), 60000);
    }, 'primary'));
  }

  function configureMac() {
    const box = modal('Mac 생성 설정');
    const note = el('p', '힉스필드 프로젝트와 Mac의 영상 저장 폴더를 선택합니다. 레퍼런스 제작과 영상 제작은 각각 승인한 뒤에만 시작합니다.');
    const select = button('프로젝트와 저장 폴더 선택', async () => {
      select.disabled = true;
      note.textContent = '힉스필드 연결을 확인 중입니다. Mac의 선택 창에서 프로젝트와 저장 폴더를 지정하세요.';
      try {
        const r = await post('configure');
        note.textContent = [r.workspace, r.project, r.output].join(' · ');
      } catch (err) { note.textContent = err.message; }
      finally { select.disabled = false; }
    }, 'primary');
    box.append(note, select);
  }

  function review(plans, estimateOnly = false) {
    if (!globalThis.StudioCast || !plans.length || plans[0].limit!==30 || ![1,2].includes(plans[0].promptVersion) || plans.some(p=>p.promptVersion!==plans[0].promptVersion || p.limit!==plans[0].limit || (!p.errors?.length&&(p.stageVersion!=='previs-v1'||p.previsAudit?.version!=='preflight-v1'||!p.previsAudit.passed)))) {
      modal('제작실 업데이트 필요').append(el('p','공개 제작실과 로컬 실행기를 모두 최신 버전으로 열고 한 가지 길이와 프롬프트 버전을 선택하세요.'));
      return;
    }
    if (!onPC && onMac) return StudioDirect.review(plans);
    if (!connected) return handoff(plans);
    const layout = layoutsByKey[layoutKey()];
    const box = modal('레퍼런스 제작 검토');
    const d = dialog, inputs = [], problems = [], fields = new Map();
    const answer = el('section', undefined, 'prod-summary');
    answer.setAttribute('aria-live', 'polite');
    const check = button('폴더와 예상 비용 확인', prepare, 'primary');
    const shots = plans.reduce((a, p) => a + p.shots.length, 0);
    box.append(el('strong', plans[0].episode + '화 · ' + plans[0].limit + '초 버전 · 영상 ' + plans.length + '개 · 샷 ' + shots + '개'),
      el('p', layout+' · 프롬프트 '+versionName(plans[0].promptVersion)+' · '+StudioAssets.title(plans[0].limit)+' · 720p · 16:9 · 오디오 포함', 'prod-meta'),
      el('p','먼저 이미지와 음성을 준비합니다. 실제 자료를 확인하고 영상 제작을 따로 승인해 주세요.','reference-step'));
    const assets = StudioAssets.panel({box, plans, post, el, button, answer});
    const all = new Set(plans.map(p => p.id));
    for (const p of plans) {
      const row = el('section', undefined, 'prod-entry');
      row.append(el('strong', p.episode + '화 › S#' + p.scene + '　묶음 ' + p.sequence),
        el('p', p.duration + '초 → ' + Math.max(p.limit===30?4:2,Math.ceil(p.duration)) + '초 생성 · ' + p.shots.length + '샷 · ' + motionLabel(p.motion)));
      if(p.previsAudit)row.append(el('p',auditSummary([p]),'prod-meta'));
      const more = el('details');
      more.append(el('summary', '최종 프롬프트와 분할 시간'),
        el('pre', p.shots.map(s => 'SH' + String(s.num).padStart(2,'0') + '　' + s.start + '–' + s.end + '초').join('\n') + '\n\n' + p.prompt));
      for(const ref of p.refs.filter(r=>r.previsSheet&&!r.inherited))row.append(StudioStaging.preview(ref));
      row.append(more);
      const details = el('details');
      details.append(el('summary', '참조 자료 ' + p.refs.length + '개'));
      for (const r of p.refs) {
        const label = el('label', r.tag + ' · ' + (r.previous ? p.previousId + ' 생성 영상' : r.label + (r.inherited ? ' · 앞 묶음 유지' : '')));
        label.className = 'prod-file';
        if (r.role==='video' && !r.url && !(r.previous && all.has(p.previousId))) {
          const key = [layout,p.episode,p.limit,p.scene,r.assetKey || p.id,r.tag,JSON.stringify(p.previousCuts)].join('|');
          if (fields.has(key)) {
            inputs.push([fields.get(key),r,key]);
            label.append(el('small',' · 앞에서 첨부한 파일 사용'));
            details.append(label);
            continue;
          }
          const file = el('input');
          file.type = 'file';
          fields.set(key,file);
          file.accept = r.role === 'video' ? '.mp4,.mov,.webm' : r.role === 'audio' ? '.wav,.mp3,.m4a' : '.png,.jpg,.jpeg,.webp';
          file.required = !r.previous && !chosenFiles.has(key);
          const note = el('small', r.previous && !chosenFiles.has(key) ? '기록이 없으면 같은 분할의 직전 검수본을 첨부하세요.' :
            chosenFiles.has(key) ? '이 창에서 선택한 파일 사용 · ' + chosenFiles.get(key).name : '필수 첨부');
          file.onchange = () => {
            if (!r.previous) {
              if (file.files[0]) chosenFiles.set(key, file.files[0]);
              else chosenFiles.delete(key);
              note.textContent = '필수 첨부';
              file.required = true;
            }
            answer.replaceChildren();
          };
          label.append(note, file);
          inputs.push([file, r, key]);
          row.append(label);
        } else details.append(label);
      }
      if (details.children.length > 1) row.append(details);
      for (const warning of p.warnings) row.append(el('p', warning, 'prod-warn'));
      problems.push(...p.errors.map(err => p.id + ' · ' + err));
      box.append(row);
    }
    if (onMac) box.append(el('p', '처음 조회할 때 Mac에서 힉스필드 프로젝트와 저장 폴더를 선택하세요. 프롬프트 탭의 ‘Mac 생성 설정’에서 변경할 수 있습니다.', 'prod-meta'));
    box.append(el('p', '조회 단계에서는 폴더를 만들거나 힉스필드에 자료를 보내지 않습니다.', 'prod-meta'));
    if (problems.length) {
      for (const msg of problems) box.append(el('p', msg, 'prod-warn'));
      return;
    }
    box.append(el('h3','03　검수 및 후작업 전달'),
      el('p', '캐릭터시트의 왼쪽 전신은 체형과 의상, 오른쪽 클로즈업은 얼굴 기준입니다. 전신 얼굴의 가림은 시트에서만 허용합니다.', 'prod-meta'),
      el('p', 'GPT가 이미지와 영상 프레임을 검수합니다. 영상은 로컬에서만 보정하며 유료 수정이나 자동 재생성을 요청하지 않습니다. 이미지 수정은 상한 안에서 한 번만 가능합니다.', 'prod-meta'),
      el('p', '분할한 파일마다 시작 자세부터 접촉·인계와 결과까지 확인합니다. 동작이 빠졌거나 편집으로 가려져 확인할 수 없으면 원래 샷 번호와 보류 사유를 남깁니다.', 'prod-meta'),
      el('p', '같은 씬에서 첫 영상은 그대로 두고 후속 영상의 밝기와 색을 비교합니다. 차이가 뚜렷할 때만 로컬에서 보정한 뒤 검수합니다.', 'prod-meta'),
      el('p', individualPolicy, 'prod-meta'),
      el('p', plans[0].episode+'화 › 컷별영상　·　원본은 로컬 보관', 'prod-destination'), check, answer);
    // Quote only. The user still has to tick the consent box and press the
    // trusted approval button. Never submit on navigation.
    if (estimateOnly) {
      check.scrollIntoView({block:'center'});
      void prepare();
    }
    async function prepare() {
      for (const [f] of inputs) if (!f.reportValidity()) return;
      check.disabled = true;
      assets.lock(true);
      for (const [f] of inputs) f.disabled = true;
      answer.replaceChildren(el('p', '저장 위치·자료·폴더·비용을 확인하고 있습니다…'));
      try {
        await assets.apply(()=>d.open);
        if(!d.open)return;
        const cache = new Map();
        for (const [file, r, key] of inputs) {
          delete r.attachment;
          const f = file.files[0] || chosenFiles.get(key);
          if (f) {
            if (!cache.has(f)) cache.set(f, (await post('attachment', {}, f)).attachment);
            r.attachment = cache.get(f);
          }
        }
        // The server accepts only the local attachment token, never client paths or a
        // full scene graph. Keep the latter with the reviewer on this computer.
        const submitted=plans.map(p=>({...p,refs:p.refs.map(({board,...r})=>r)}));
        const q = await post('prepare', {directionPolicy:'direction-v2',preflightPolicy:'preflight-v1',motionPolicy:'physical-action-v1',layout:layoutKey()||'adaptive',workflow:'delivery-2',staging:'previs-v1',castPolicy:'cast-v1',propPolicy:'single-nb3-v1', reviewed:true, plans:submitted, resolution:'720p', aspect_ratio:'16:9'});
        if (q.model!==plans[0].model || !q.assets || q.limit !== plans[0].limit || q.resolution !== '720p' || q.aspect_ratio !== '16:9' ||
            ![q.referenceCost,q.videoCost,q.total].every(n=>Number.isFinite(n)&&n>=0)) {
          throw Error('로컬 제작실의 설정이 다릅니다. ' + start + '를 다시 실행한 뒤 새로고침하세요.');
        }
        if (!d.open) return;
        answer.replaceChildren(el('strong', [q.workspace, q.project].filter(Boolean).join(' · ')), el('p', q.output, 'prod-meta'));
        assets.quoted(q.assets);
        const manifest = el('details',undefined,'prod-entry');
        manifest.append(el('summary','Assets · '+q.assets.length+'개 중 '+q.assets.filter(a=>a.action==='생성').length+'개 생성 · 지시문 확인'));
        for (const a of q.assets) manifest.append(el('strong',a.label+' · '+a.action+' · '+a.cost+' 크레딧'), el('p',a.prompt,'prod-meta'));
        answer.append(manifest);
        for (const line of q.lines) {
          answer.append(el('p', (line.newFolder ? '폴더 생성' : '기존 폴더') + ' · ' + line.original + ' · ' + line.cost + ' 크레딧'));
          const p = plans.find(p => p.id === line.id);
          for (const warning of line.warnings) if (!p.warnings.includes(warning)) answer.append(el('p', warning, 'prod-warn'));
        }
        answer.append(costs([['이미지·음성 예상액',q.referenceCost],['영상 예상액',q.videoCost],['예상 합계',q.total]]),
          el('p','이번 승인으로 이미지와 음성만 준비합니다. 예상 합계에 이미지 수정 비용은 포함되지 않습니다. 영상 비용은 다음 승인 전까지 청구되지 않습니다.','reference-step'),
          el('p','전체 상한은 레퍼런스와 영상 비용을 합산한 한도입니다. 이 견적은 15분간 유효합니다.','prod-meta'));
        const budget = el('label', '전체 상한 (크레딧)　');
        const limit = el('input');
        Object.assign(limit, {type:'number', min:String(q.total), value:String(+(q.total+q.reserve).toFixed(6)), required:true, step:'any'});
        budget.append(limit);
        const confirm = el('label', undefined, 'prod-agree');
        const agree = el('input');
        agree.id='references-consent';
        agree.type = 'checkbox';
        confirm.append(agree, '이미지·음성 레퍼런스 준비와 힉스필드 등록, GPT 검수용 자료 전송 및 필요한 이미지 수정을 승인합니다.');
        const approve = button('레퍼런스 제작 승인', async event => {
          if (!event.isTrusted || approve.disabled || !agree.checked || !limit.reportValidity() || !d.open || !answer.contains(approve)) return;
          approve.disabled = check.disabled = agree.disabled = limit.disabled = true;
          for (const [f] of inputs) f.disabled = true;
          try {
            await post('approve', {ticket:q.ticket, reviewed:true, approved:true, phase:'references', limit:Number(limit.value)});
            if (d.open) void historyPanel();
            else void findPending(false);
          } catch (err) {
            answer.replaceChildren(el('p', err.message, 'prod-warn'), button('진행 내역', historyPanel));
            check.disabled = false;
            for (const [f] of inputs) f.disabled = false;
          }
        }, 'primary');
        approve.id='approve-references';
        approve.disabled = true;
        agree.onchange = () => approve.disabled = !agree.checked || !limit.validity.valid;
        const available=el('p',undefined,'prod-meta');
        limit.oninput = () => {
          agree.checked=false;
          agree.disabled=!limit.validity.valid;
          approve.disabled=true;
          const remaining=limit.valueAsNumber-q.videoCost;
          available.textContent=limit.validity.valid && Number.isFinite(remaining)
            ? '영상 예상액을 남겨 두고 레퍼런스 준비에 최대 '+credits(Math.max(0,remaining))+'을 사용할 수 있습니다.'
            : '전체 상한을 예상 합계 이상으로 입력해 주세요.';
        };
        limit.oninput();
        answer.append(budget, available, confirm, approve);
        approve.scrollIntoView({block:'center'});
      } catch (err) { answer.replaceChildren(el('p', err.message, 'prod-warn')); }
      finally {
        check.disabled = false;
        assets.lock(false);
        for (const [f] of inputs) f.disabled = false;
      }
    }
  }

  function auditSummary(plans) {
    const total=key=>plans.reduce((sum,p)=>sum+(p.previsAudit?.[key]||0),0);
    return '프리비즈 자체 검수 · '+total('checked')+'컷 · 소품 이동 '+total('transfers')+'건 · 지정 동작 '+total('checkpoints')+'건';
  }
  function auditPanel(plans) {
    const report=el('details',undefined,'previs-audit');
    const blocked=plans.filter(p=>!p.previsAudit?.passed);
    const notes=plans.reduce((n,p)=>n+(p.previsAudit?.notes.length||0),0);
    const status=blocked.length?'보류 '+blocked.length+'묶음':notes?'구도 확인 '+notes+'건':'프리비즈 구도 검사 통과';
    report.append(el('summary',status+' · 자세히 보기'));
    report.append(el('p','16:9 화면 안의 소품 경로, 손의 중복, 소유자와 동작 시간을 확인했습니다. 손이 가려지는지와 표정·시선은 재생하며 확인하세요.','prod-meta'));
    for(const p of plans){
      const a=p.previsAudit;
      const line=el('div',undefined,'audit-line');
      line.append(el('strong','S#'+p.scene+' · G'+String(p.sequence).padStart(2,'0')),
        el('span',p.duration+'초 · '+motionLabel(p.motion)),
        el('span',a?.passed?a.checked+'컷 확인':'보류',a?.passed?'':'prod-warn'));
      report.append(line);
      for(const msg of [...(a?.errors||p.errors),...(a?.notes||[])])report.append(el('p',msg,'prod-warn'));
    }
    report.open=blocked.length>0;
    return {report,blocked};
  }

  // Use the same interval order as the shot planner, including CONTINUE cues.
  function cutExcerpts(text) {
    const cuts = [], directions = new Map();
    let cut, inDirection = false;
    for (const line of text.split(/\r?\n/)) {
      const s = line.trim();
      if (s === 'DIRECTION V2') inDirection = true;
      if (inDirection) {
        const cue = /^P(\d+)\s*·\s*(.*)/.exec(s);
        if (cue) directions.set(Number(cue[1]),s);
        if (s === 'END DIRECTION V2') inDirection = false;
        continue;
      }
      if (!s) cut = null;
      if (StudioShotPlan.timeline(s,[]).intervals) {
        cut = [];
        cuts.push(cut);
      }
      if (cut) cut.push(line);
    }
    return {cuts:cuts.map(lines=>lines.join('\n')),directions};
  }

  function comparePrompts({data,episode,g,getGroups,promptVersion,changeVersion}) {
    const body = modal(g.display_name + ' · ' + g.limit + '초 · 버전 비교');
    dialog.classList.add('prompt-compare');
    const picker = el('select');
    picker.setAttribute('aria-label','비교할 컷');
    const ranges = StudioShotPlan.timeline(g.text,[]).ranges;
    g.shot_ids.forEach((id,i)=>{
      const range = ranges[i];
      const number = data.items.find(item=>item.id===id)?.number || id;
      picker.add(new Option('컷 '+number+(range?'　'+range.start+'–'+range.end+'초':''),String(i)));
    });
    picker.add(new Option('묶음 전체 · 최종 프롬프트','all'));
    const controls = el('div',undefined,'compare-tools');
    controls.append(picker,el('span','버전을 바꾸면 이 회차의 모든 묶음에 적용됩니다. 편집 내용은 버전별로 보관합니다.','prod-meta'));
    const columns = el('div',undefined,'compare-columns');
    body.append(controls,columns);
    const renderers = [];
    for (const version of [1,2]) {
      const groups = getGroups(version);
      const base = groups.find(item=>item.id===g.id);
      if (!base || base.shot_ids.join()!==g.shot_ids.join()) {
        body.append(el('p','비교할 묶음의 컷 구성이 다릅니다. 제작실을 새로고침해 주세요.','prod-warn'));
        return;
      }
      const p = finalPlan(data,episode,groups,base);
      const text = edited(base).text;
      const {cuts,directions} = cutExcerpts(text);
      const section = el('section');
      section.dataset.compareVersion = version;
      const head = el('div',undefined,'compare-head');
      head.append(el('strong',versionName(version)+(savedText(base)!==base.text?' · 수정본':'')));
      if (promptVersion === version) head.append(el('span','사용 중','prod-meta'));
      else head.append(button(versionName(version)+' 사용',()=>{
        dialog.close();
        changeVersion(version,g.id);
      }));
      section.append(head);
      if (p.errors.length) section.append(el('p','편집 중인 본문을 표시합니다. '+p.errors.join(' · '),'prod-warn'));
      const excerpt = el('pre');
      const note = el('p',undefined,'compare-direction');
      section.append(excerpt,note);
      columns.append(section);
      renderers.push(()=>{
        const index = Number(picker.value);
        const all = picker.value === 'all';
        const matched = cuts.length === g.shot_ids.length;
        excerpt.textContent = all ? (p.errors.length ? text : p.prompt) :
          matched ? cuts[index] : '편집한 시간 표기를 확인해 주세요.';
        excerpt.scrollTop = 0;
        note.textContent = directions.get(index+1) || '';
        note.hidden = all || !matched || !note.textContent;
      });
    }
    picker.onchange = ()=>renderers.forEach(show=>show());
    picker.onchange();
  }

  function exportPrompts({data,episode,groups,limit,promptVersion,download}) {
    const plans = StudioVariants.plans(data,episode,groups,groups,edited);
    const errors = plans.filter(p=>p.errors.length || !p.stageVersion || !p.prompt || p.promptVersion!==promptVersion);
    if (errors.length || plans.length!==groups.length) {
      const body = modal('저장 전 확인');
      body.append(el('p','전체 묶음의 최종 프롬프트가 준비돼야 저장할 수 있습니다.'));
      for (const p of errors) body.append(el('p',p.id+' · '+(p.errors.join(' · ')||'구도와 프롬프트 버전을 확인해 주세요.'),'prod-warn'));
      return;
    }
    const name = episode+'화_'+limit+'초_프롬프트V'+promptVersion+'_전체.txt';
    const title = episode+'화 · '+StudioAssets.title(limit)+' · '+limit+'초 · 프롬프트 '+versionName(promptVersion)+' · '+plans.length+'묶음';
    const prompts = plans.map(p=>'===== '+p.id+' =====\n\n'+p.prompt);
    download(name,'\uFEFF'+[title,...prompts].join('\n\n\n'),'text/plain;charset=utf-8');
  }

  let renderNumber = 0;
  function render({data, episode, groups, tab, scope, query, setTab, limit, chooseLimit, previousLayout, referenceHTML, promptVersion, choosePromptVersion, download}) {
    const current = ++renderNumber;
    currentPlan={episode,groups,panel:document.getElementById('prompts-panel')};
    if(liveState)queueMicrotask(()=>{markPlan(liveState);document.getElementById('studio-status').replaceChildren(progress(liveState,true));});
    if(library) library.hidden=!onMac;
    if (!['prompts','previs'].includes(tab)) return;
    if (onPC && tab==='prompts' && location.hash==='#estimate' && groups.length && !scope && !query) {
      history.replaceState(null, '', location.pathname + location.search);
      // Only open the episode and duration explicitly selected at launch.
      fetch('/api/session',{cache:'no-store'}).then(r=>r.json()).then(async info=>{
        const b=info.launchBudget;
        if (current!==renderNumber || !b || b.episode!==episode || b.seconds!==limit || dialog?.open) return;
        if (await findPending(true,true) || current!==renderNumber || dialog?.open) return;
        review(StudioAssets.directions(data, StudioVariants.plans(data,episode,groups,groups,edited)), true);
      }).catch(e=>{if (current===renderNumber) modal('견적 확인').append(el('p',e.message));});
    }
    const panel = document.getElementById(tab + '-panel');
    panel.querySelector('.production-bar')?.remove();
    panel.querySelector('.variant-picker')?.remove();
    panel.querySelector('.previs-audit')?.remove();
    const included = groups.filter(g => !scope || g.scene_id === scope);
    if (!included.length) return;
    const bar = el('div', undefined, 'production-bar');
    const label = el('div');
    const meta = el('p', '', 'prod-meta');
    const actions = el('div', undefined, 'prod-actions');
    label.append(el('strong', tab === 'previs' ? '장면 구도를 확인해 주세요' : '프롬프트 검토'), meta);

    bar.append(label, actions);
    panel.prepend(bar);
    const layoutGroups = previousLayout==='previous' ? StudioVariants.oldGroups : previousLayout==='front' ? StudioVariants.frontGroups : StudioVariants.groups;
    const picker = el('div', undefined, 'variant-picker');
    const layouts = el('div', undefined, 'variant-options');
    layouts.setAttribute('role','group');
    layouts.setAttribute('aria-label','묶음 분할 기준');
    for (const [key,title] of Object.entries(layoutsByKey)) {
      const mode = button(title, () => chooseLimit(limit,key));
      mode.setAttribute('aria-pressed',String(previousLayout===key));
      mode.dataset.layout=key||'adaptive';
      layouts.append(mode);
    }
    const advanced=el('details');
    advanced.append(el('summary','고급 설정'),layouts);
    picker.append(el('span',episode+'화 · '+new Set(included.map(g=>g.scene_id)).size+'개 씬 · 영상 '+included.length+'개 · 최대 30초씩','prod-meta'),advanced);
    panel.prepend(picker);
    if (tab === 'previs') {
      meta.textContent = query ? '검색을 지우고 전체 구도를 확인하세요.' : '아래에서 인물 위치와 동선을 확인하세요. 다음 화면에서 프롬프트를 수정할 수 있어요.';
      const plans=StudioVariants.plans(data,episode,groups,included,edited);
      const {report,blocked}=auditPanel(plans);
      bar.after(report);
      const next = button('구도 확인 완료 → 프롬프트 보기', () => {
        if(blocked.length)return;
        // Camera framing is shared. Each plan still has to pass its own preflight.
        for (const seconds of [30]) for (const version of [1,2]) {
          for (const g of layoutGroups(data, episode, seconds, version)) {
            if (!scope || g.scene_id === scope) reviewed.add(g);
          }
        }
        setTab('prompts');
      }, 'primary');
      next.disabled = !!query || document.getElementById('original-movie-switch')?.textContent==='새 프리비즈 보기';
      if(!query&&next.disabled)meta.textContent='새 프리비즈 보기로 돌아와 생성 구도를 확인하세요.';
      if(blocked.length){
        next.disabled=true;
        meta.textContent='보류된 구도를 먼저 확인하세요. 통과한 씬은 씬을 선택해 별도로 진행할 수 있습니다.';
      }
      actions.append(next);
      return;
    }
    const rows = [];
    const getGroups = version => layoutGroups(data,episode,limit,version);
    const drafts = new Set(edits.keys());
    try { for (const key of Object.keys(localStorage)) drafts.add(key); } catch {}
    const oldDrafts = [...drafts].filter(key=>key.startsWith('production-edit:'));
    function hasOldDraft(g) {
      if (promptVersion!==2 || !oldDrafts.length) return false;
      const legacy = getGroups(1).find(base=>base.id===g.id);
      if (!legacy) return false;
      if (savedText(legacy)!==legacy.text) return true;
      return oldDrafts.some(key=>key.startsWith(editPrefix(legacy)) && key!==revision(legacy));
    }
    function changeVersion(version,id) {
      if (version === promptVersion) return;
      const saved = new Map(rows.map(({g,pick,card})=>[g.id,{
        checked:pick.checked, open:card.querySelector('textarea.prompt-text').closest('details').open
      }]));
      const top = rows.find(row=>row.g.id===id)?.card.getBoundingClientRect().top;
      choosePromptVersion(version);
      let target = panel.querySelector('[data-prompt-version="'+version+'"]');
      let trigger;
      for (const card of panel.querySelectorAll('#prompt-list .prompt-card')) {
        const old = saved.get(card.dataset.prompt);
        const pick = card.querySelector('.prod-agree input');
        if (!old || !pick) continue;
        card.querySelector('textarea.prompt-text').closest('details').open = old.open;
        pick.checked = old.checked && !pick.disabled;
        trigger = pick;
        if (card.dataset.prompt===id) {
          target = card.querySelector('[data-compare-prompt]');
          window.scrollBy(0,card.getBoundingClientRect().top-top);
        }
      }
      trigger?.dispatchEvent(new Event('change'));
      target?.focus({preventScroll:true});
    }
    const settings = el('div',undefined,'prompt-version-row');
    const versions = el('div',undefined,'variant-options');
    versions.setAttribute('role','group');
    versions.setAttribute('aria-label','프롬프트 버전');
    for (const version of [1,2]) {
      const choice = button(versionName(version),()=>changeVersion(version));
      choice.dataset.promptVersion = version;
      choice.setAttribute('aria-pressed',String(version===promptVersion));
      versions.append(choice);
    }
    const saveAll = button('회차 전체 TXT 저장',()=>exportPrompts({data,episode,groups,limit,promptVersion,download}));
    saveAll.dataset.saveAllPrompts = episode;
    saveAll.title = episode+'화 · '+limit+'초 · '+versionName(promptVersion)+' · 전체 '+groups.length+'묶음의 최종 프롬프트';
    settings.append(el('strong','프롬프트'),versions,el('span',promptVersion===2 ?
      '컷별 시선과 동작, 대사 타이밍과 현장음을 구체화합니다.' : '기존 프롬프트와 이 브라우저에 저장한 편집본을 사용합니다.','prod-meta'),saveAll);
    advanced.append(settings);
    function refreshVoices() {
      for (const {g,card} of rows) {
        const active = edited(g);
        const area = card.querySelector('textarea.prompt-text');
        if (area.value !== active.text) area.value = active.text;
        const refs = card.querySelector('.reference-grid');
        if (refs && referenceHTML) {
          const details=refs.closest('details');
          refs.outerHTML=referenceHTML(active);
          globalThis.StudioDirect?.loadPhotos(details);
        }
      }
    }
    let partial=false;
    const choose=button('일부 영상만 선택',()=>{
      partial=!partial;
      for(const r of rows) r.pick.checked=false;
      update();
    });
    const back=button('프리비즈 확인하기',()=>{document.getElementById('search').value='';setTab('previs');},'primary');
    const selected = () => rows.filter(r=>!r.pick.disabled && (!partial||r.pick.checked)).map(r=>r.g);
    const go = button('선택 검토', () => {
      const chosen = selected();
      if (chosen.length && chosen.every(g => reviewed.has(g))) {
        review(StudioAssets.directions(data,StudioVariants.plans(data, episode, groups, chosen, edited)));
      }
    }, 'primary');
    const toggle = button('모두 선택', () => {
      const all = rows.every(r => r.pick.disabled || r.pick.checked);
      for (const r of rows) r.pick.checked = !r.pick.disabled && !all;
      update();
    });
    function update() {
      const count=selected().length,available=rows.filter(r=>!r.pick.disabled).length;
      const locked=liveState?heldFor(liveState,episode).filter(i=>rows.some(r=>r.g.scene_id===i.id.split('-30s-')[0])):[];
      const ready=available===rows.filter(r=>!locked.some(i=>i.id.split('-30s-')[0]===r.g.scene_id)).length&&!!available;
      if(locked.length&&!available&&rows.every(r=>locked.some(i=>i.id.split('-30s-')[0]===r.g.scene_id))){
        for(const b of [go,back,toggle,choose])b.hidden=true;
        for(const row of rows)row.pick.closest('label').style.display='none';
        label.firstChild.textContent='다음 영상 제작 대기';
        meta.textContent='이미 만든 영상은 다시 생성하지 않습니다. 화면 위에서 영상을 확인하세요.';
        return;
      }
      back.hidden=ready||partial;
      choose.hidden=!available||rows.length===1;
      choose.textContent=partial?'선택 모드 닫기':'일부 영상만 선택';
      toggle.hidden=!partial;
      toggle.textContent=count===available?'선택 해제':'모두 선택';
      for(const row of rows) row.pick.closest('label').style.display=partial?'':'none';
      go.hidden=!ready&&!partial;
      go.disabled=!count;
      go.textContent=partial?'선택한 영상 '+count+'개 비용 확인':'레퍼런스와 비용 확인';
      meta.textContent=partial?'아래에서 원하는 영상을 선택하세요.':ready?'영상 '+count+'개의 예상 비용을 확인합니다. 승인 전에는 크레딧이 들지 않아요.':'프리비즈에서 구도를 먼저 확인하세요.';
    }
    for (const card of panel.querySelectorAll('#prompt-list .prompt-card')) {
      const g = included.find(g => g.id === card.dataset.prompt);
      if (!g) continue;
      const key = revision(g);
      const description = motionLabel(g.motion);
      if (description && g.motion.exception) card.querySelector('.prompt-head')?.after(el('p', description,'prod-warn'));
      const pick = el('input');
      pick.type = 'checkbox';
      pick.disabled = !reviewed.has(g);
      pick.checked = !pick.disabled && rows.length === 0 && (!!scope || included.length === 1);
      pick.onchange = update;
      const selector = el('label', undefined, 'prod-agree');
      selector.append(pick, pick.disabled ? '구도 확인 필요' : '생성 선택');
      rows.push({g,pick,card});
      const area = card.querySelector('textarea.prompt-text');
      const info = el('small');
      const details = area.closest('details');
      const reset = button('원문 복원', () => {
        if (confirm('이 묶음의 수정 내용을 지우고 원문으로 되돌릴까요?')) {
          area.value = g.text;
          save();
          refreshVoices();
        }
      });
      function save() {
        resolved = new WeakMap();
        const changed = area.value !== g.text;
        if (changed) edits.set(key, area.value); else edits.delete(key);
        reset.hidden = !changed;
        try {
          if (changed || (g.promptVersion !== 2 && (g.text.includes('Keep the labelled teacher’s laptop') || g.previousVoiceText || (g.previousTemplate && localStorage.getItem(revision(g.previousTemplate))!==null) || (g.limit===45 && g.sourceGroup && localStorage.getItem(revision(g.sourceGroup))!==null)))) {
            localStorage.setItem(key, area.value);
          } else localStorage.removeItem(key);
          info.textContent = changed ? '수정본 저장됨' : '제작실 원문';
        } catch { info.textContent = '브라우저 저장 실패 · 이 창을 유지하세요.'; }
      }
      reset.hidden = area.value === g.text;
      info.textContent = reset.hidden ? '제작실 원문' : '수정본 저장됨';
      area.readOnly = false;
      area.oninput = save;
      area.onchange = refreshVoices;
      const compare = button('버전 비교',()=>comparePrompts({data,episode,g,getGroups,promptVersion,changeVersion}));
      compare.dataset.comparePrompt = g.id;
      card.querySelector('.prompt-actions').prepend(selector, compare, button('프롬프트 수정', () => {
        details.open = true; area.focus(); area.scrollIntoView({block:'center'});
      }));
      const extra=el('details'),tools=el('div');
      extra.append(el('summary','더보기'),tools);
      tools.append(compare,...card.querySelectorAll('[data-save-prompt],[data-refine-prompt],[data-copy-prompt]'));
      card.querySelector('.prompt-actions').append(extra);
      details.append(info, reset);
      if (promptVersion===2) details.append(el('p','DIRECTION V2에서 컷별 연출을 수정할 수 있습니다. P는 프리비즈 칸 번호, SH는 영상의 샷 번호입니다. 번호와 순서를 유지하세요.','prod-meta'));
      details.append(el('p','편집한 대사와 연기 지시에 검토한 구도를 결합합니다. 기존 자동 구도 메모는 교체되며, 복사·저장에는 최종 프롬프트가 사용됩니다.','prod-meta'));
      tools.append(button('구도표·최종 프롬프트',()=>{
        const p=finalPlan(data,episode,groups,g);
        const box=modal(g.display_name+' · '+limit+'초 · '+versionName(promptVersion));
        if(!p||p.errors.length){
          box.append(el('p',p?.errors.join(' · ')||'구도표를 준비하지 못했습니다.','prod-warn'));
          return;
        }
        for(const ref of p.refs.filter(r=>r.realLocation))box.append(el('p',ref.tag+' · '+ref.label+(ref.lookupTitle?' · 파일명 자동 조회':''),'prod-meta'));
        for(const ref of p.refs.filter(r=>r.previsSheet&&!r.inherited)){
          const view=StudioStaging.preview(ref);box.append(view);view.open=true;
        }
        box.append(el('pre',p.prompt));
      }));
      // A different camera plan changes the revision key. Keep older handwritten
      // notes accessible without silently restoring old staging over the new one.
      try {
        const prefix=editPrefix(g);
        if (hasOldDraft(g)) {
          card.querySelector('.prompt-head').after(el('p','기존 버전의 편집본은 따로 보관합니다. 기존 탭에서 확인할 수 있습니다.','variant-note'));
        }
        const originals=new Set([g.text,area.value,g.previousVoiceText,g.previousTemplate?.text, g.sourceGroup?.text]);
        for (const id of drafts) {
          if (id===key || !id.startsWith(prefix)) continue;
          const text=localStorage.getItem(id);
          if (!text || originals.has(text)) continue;
          originals.add(text);
          const archive=el('details');
          archive.append(el('summary','이전 구도의 저장본 보기'),el('pre',text));
          details.append(archive);
        }
      } catch {}
    }
    currentPlan.sync=blocked=>{
      for(const row of rows)row.pick.disabled=blocked.has(row.g.scene_id)||!reviewed.has(row.g);
      update();
    };
    actions.append(back,choose,toggle,go);
    if (onPC && onMac) actions.append(button('Mac 생성 설정', configureMac));
    update();
  }

  const readable=id=>String(id||'').replace(/^E(.+)-S0?(\d+)-30s-G0?(\d+)$/, '$1화 · S#$2 · 영상 $3');
  let currentPlan,liveState;
  const heldFor=(state,ep)=>state.history.filter(i=>i.id.startsWith('E'+ep+'-S')&&i.id.includes('-30s-')&&/보류/.test(i.stage)&&!i.result&&i.job).sort((a,b)=>a.id.localeCompare(b.id));
  const decisionName={keep:'사용 후보 저장됨',fix:'수정 필요',later:'나중에 확인'};
  function watch(list,start){
    const box=modal('생성된 영상 확인'),d=dialog;
    d.style.width='min(1100px,96vw)';
    const nav=el('div',undefined,'prod-actions'),view=el('section');
    const report=button('검토표 저장',()=>{
      const lines=list.map(x=>[readable(x.id),decisionName[x.choice?.mode]||'미확인',x.choice?x.choice.at.toFixed(2)+'초':'',x.choice?.note||'',x.choice?.file||''].join(' | '));
      const a=el('a');
      a.href=URL.createObjectURL(new Blob(['\uFEFF영상 | 처리 상태 | 재생 위치 | 메모 | 저장 파일\n'+lines.join('\n')],{type:'text/plain;charset=utf-8'}));
      a.download=list[0].id.split('-S')[0]+'_영상검토표.txt';
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    });
    d.querySelector('.dialog-head').insertBefore(report,d.querySelector('.dialog-head button'));
    box.append(nav,view);
    let url,version=0,dirty=false;
    function release(){if(url)URL.revokeObjectURL(url);url=null;}
    d.addEventListener('close',()=>{version++;release();});
    async function open(item){
      if(dirty&&!confirm('저장하지 않은 메모를 닫을까요?'))return;
      dirty=false;
      const v=++version;
      release();
      nav.replaceChildren(...list.map(x=>button(readable(x.id).split(' · ').slice(1).join(' · ')+(x.choice?' · '+decisionName[x.choice.mode]:''),()=>open(x),item===x?'primary':'')));
      const video=el('video'),hint=el('p','원본을 불러오는 중…','prod-meta'),opts=el('div',undefined,'prod-actions');
      video.controls=true;
      video.playsInline=true;
      video.style.cssText='width:100%;max-height:43vh;background:#101619;border-radius:10px';
      const note=el('input');
      note.placeholder='수정할 내용 또는 메모 (선택)';
      note.maxLength=1000;
      note.style.cssText='width:100%;padding:10px;margin:10px 0;border:1px solid #ccd6dc;border-radius:7px';
      note.value=item.choice?.note||'';
      note.oninput=()=>dirty=true;
      const reason=el('details');
      reason.append(el('summary','자동 검수 기록 보기'),el('p',item.note));
      const seek=el('div',undefined,'prod-actions');
      function jump(t){video.currentTime=Math.max(0,t-.45);video.play().catch(()=>{});}
      const cues=item.cues||[];
      if(cues.length)for(const [time,name] of cues)seek.append(button(time+'초 · '+name,()=>jump(time)));
      else for(const time of [...new Set(Array.from((item.note||'').matchAll(/(\d+\.\d+)(?=초|~|–)/g),m=>Math.floor(Number(m[1]))))].slice(0,5))seek.append(button(time+'초 보기',()=>jump(time)));
      if(item.choice)seek.prepend(button('저장한 위치 보기',()=>jump(item.choice.at)));
      const msg=el('p',item.choice?decisionName[item.choice.mode]+' · '+item.choice.at.toFixed(1)+'초 '+item.choice.file:'','prod-meta');
      const key={id:item.id,job:item.job};
      view.replaceChildren(el('h3',readable(item.id)),video,hint,seek,reason,note,opts,msg,el('p','사용 후보는 이 PC에 원본을 복사합니다. 수정 표시는 현재 재생 위치와 메모를 저장합니다. 어느 쪽도 영상 생성이나 납품을 시작하지 않습니다.','prod-meta'));
      try{
        const blob=await post('reviewfilm',key);
        if(v!==version)return;
        video.src=url=URL.createObjectURL(blob);
        hint.textContent='아래 시각을 누르면 해당 부분부터 재생합니다.';
        video.onerror=()=>hint.textContent='재생할 수 없습니다. 원본을 내려받아 확인하세요.';
        const link=el('a','원본 다운로드');
        link.download=item.id+'.mp4';link.href=url;
        async function save(mode){
          video.pause();
          nav.inert=opts.inert=true;
          try{
            item.choice=await post('decision',{...key,mode,at:video.currentTime,note:note.value});
            dirty=false;
            const next=list.find(x=>!x.choice);
            const saved=decisionName[mode]+' · '+item.choice.at.toFixed(1)+'초 '+item.choice.file;
            msg.replaceChildren(el('strong',saved));
            if(next)msg.append(button('다음 영상 확인 →',()=>open(next)));
            nav.children[list.indexOf(item)].textContent=readable(item.id).split(' · ').slice(1).join(' · ')+' · '+decisionName[mode];
            void refreshProgress();
          }catch(e){msg.textContent=e.message;}
          finally{nav.inert=opts.inert=false;}
        }
        opts.append(button('사용 후보로 저장',()=>save('keep'),'primary'),button('이 부분 수정 표시',()=>save('fix')),button('나중에 확인',()=>save('later')),link);
      }catch(e){hint.textContent='원본을 열 수 없습니다. '+e.message;opts.append(button('다시 시도',()=>open(item)));}
    }
    open(start||list.find(x=>!x.choice)||list.find(x=>x.choice.mode==='later')||list[0]);
  }
  function markPlan(state){
    if(!currentPlan)return;
    const {groups,episode,panel}=currentPlan;
    const list=heldFor(state,episode);
    const blocked=new Set(list.map(x=>x.id.split('-30s-')[0]));
    for(const card of panel.querySelectorAll('.prompt-card')){
      const g=groups.find(g=>g.id===card.dataset.prompt);
      if(!g)continue;
      const seq=groups.filter(x=>x.scene_id===g.scene_id).indexOf(g)+1;
      const found=list.find(x=>x.id===g.scene_id+'-30s-G'+String(seq).padStart(2,'0'));
      card.querySelector('.review-tag')?.remove();
      if(blocked.has(g.scene_id)){
        const tag=found?button((decisionName[found.choice?.mode]||'검토 필요')+' · 영상 보기',()=>watch(list,found)):el('span','앞 영상 검수 후 제작','prod-meta');
        tag.classList.add('review-tag');
        card.querySelector('.prompt-actions')?.prepend(tag);
      }
    }
    currentPlan.sync?.(blocked);
  }
  function progress(state,main=false){
    const box=el('div',undefined,'production-bar');
    const label=el('div'),actions=el('div',undefined,'prod-actions');
    const ep=document.getElementById('episode-select').value;
    const held=heldFor(state,ep);
    const mode=state.control;
    let title='진행 중인 작업 없음',note='';
    if(state.busy){
      title=mode==='cancel'?'취소 처리 중':mode==='pause'?(state.paused?'일시정지됨':'일시정지 요청됨'):'작업 중';
      note=mode==='cancel'?'이미 제출한 작업만 처리합니다.':mode==='pause'?(state.paused?'이어하기를 누르면 같은 승인으로 계속합니다.':'제출한 작업을 처리한 뒤 다음 생성 전에 멈춥니다.'):[readable(state.current),state.message].filter(Boolean).join(' · ');
      if(state.runId&&mode!=='cancel'){
        const control=(name,value)=>button(name,async e=>{
          if(value==='cancel'&&!confirm('남은 작업을 취소할까요? 이미 제출한 작업과 비용은 유지됩니다.'))return;
          e.currentTarget.disabled=true;
          try{await post('stop',{mode:value,runId:state.runId});await refreshProgress();if(!main)void historyPanel();}
          catch(err){alert(err.message);await refreshProgress();}
        });
        actions.append(mode==='pause'?control('이어하기','continue'):control('일시정지','pause'),control('남은 작업 취소','cancel'));
      }
    }else if(state.cancelled){title='남은 작업 취소 완료';note='이미 제출한 작업은 유지됩니다.';}
    else if(state.referenceReview){title='레퍼런스 준비 완료';note='자료를 확인한 뒤 영상 제작을 승인하세요.';}
    else if(held.length){
      const pending=held.filter(x=>!x.choice||x.choice.mode==='later').length;
      const planned=currentPlan?.episode===ep?currentPlan.groups.length:0;
      const made=state.history.filter(i=>i.id.startsWith('E'+ep+'-S')&&i.id.includes('-30s-')&&i.job).length;
      title=ep+'화 · '+(planned>=made?planned+'개 중 ':'')+made+'개 생성됨 · '+(pending?pending+'개 확인 필요':'검토 기록 저장됨');
      note='다음 영상 제작이 멈췄습니다. '+(pending?'문제 구간을 보고 사용할 영상과 수정할 영상을 구분하세요.':'검수 결과는 자동으로 바뀌지 않습니다.')+' 추가 비용은 없습니다.';
      box.style.cssText='background:#fff9eb;border-color:#e6cd92';
    }
    else if(state.error){title='작업 중단 · 원인 확인 필요';note=state.error.slice(0,100);}
    else if(state.completed?.length){title='작업 완료';}
    label.append(el('strong',title));
    if(note)label.append(el('p',note,'prod-meta'));
    if(held.length)actions.append(button('영상 확인하기',()=>watch(held),'primary'));
    if(main)actions.append(button(state.referenceReview?'자료 확인':'진행 내역',historyPanel));
    box.append(label,actions);
    return box;
  }
  let refreshTimer,seq=0;
  async function refreshProgress(){
    const id=++seq,host=document.getElementById('studio-status');
    clearTimeout(refreshTimer);
    try{
      const state=await post('status');
      if(id!==seq)return;
      liveState=state;
      markPlan(state);
      host.replaceChildren(progress(state,true));
      refreshTimer=setTimeout(refreshProgress,state.busy?3000:12000);
    }catch{
      if(id!==seq)return;
      host.replaceChildren(el('span','제작실 연결 안 됨 · 작업 상태를 확인할 수 없습니다. '),button('다시 연결',refreshProgress));
      refreshTimer=setTimeout(refreshProgress,20000);
    }
  }
  async function init(intake, message) {
    if(connected){
      document.getElementById('studio-status').textContent='작업 상태 확인 중…';
      void refreshProgress();
      document.getElementById('episode-select').addEventListener('change',refreshProgress);
    }
    const menu=document.querySelector('.extras');
    document.addEventListener('click',e=>{if(menu&&!e.target.closest('.extras summary'))menu.open=false});
    if (windowsWeb) {
      const jobs=document.getElementById('jobs');
      jobs.hidden=false;
      jobs.onclick=historyPanel;
      jobs.textContent='Windows 연결 확인 · 진행 내역';
      await findPending(true);
      return;
    }
    if (!onPC) return;
    if (location.hash.startsWith('#draft=')) {
      const key = location.hash.slice(7);
      history.replaceState(null, '', location.pathname);
      try {
        const r = await post('import', {key});
        const bytes = Uint8Array.from(atob(r.content), ch => ch.charCodeAt(0));
        await intake.importDraft(r.episode, new File([bytes], r.name));
      } catch (err) { message(err.message); }
    } else if (location.hash === '#review' && window.opener) {
      const receive = async e => {
        if (e.origin !== pages || e.source !== window.opener || e.data?.kind !== 'review-studio') return;
        window.removeEventListener('message', receive);
        window.opener = null;
        history.replaceState(null, '', location.pathname + location.search);
        const plans = e.data.plans;
        if (!Array.isArray(plans) || !plans.length) return;
        if (await findPending(true,true)) return;
        for (const p of plans) for (const r of p.refs) delete r.attachment;
        review(plans);
      };
      window.addEventListener('message', receive);
      window.opener.postMessage('studio-ready-direction-v2', pages);
    } else await findPending(true);
  }
  function finalPlan(data,episode,groups,g) {
    if(!g)return null;
    const [p]=StudioVariants.plans(data,episode,groups,[g],edited);
    if(!p||!p.stageVersion&&!p.errors.length)throw Error('구도 연결에 실패했습니다. 제작실을 다시 열어 주세요.');
    return p;
  }
  globalThis.StudioProduction = {render, edited, init, finalPlan,
    castPhoto: connected ? (castKey,castSha256) => post('cast', {castKey,castSha256}) : null,
    locationPhoto: connected ? name => post('location', {name}) : null
  };
})();
