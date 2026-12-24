// Review in the studio. Only the loopback application can ask for a paid submission.
(() => {
  'use strict';
  const local = 'http://127.0.0.1:48317';
  const pages = 'https://seoultechsigmak.github.io';
  const onPC = location.origin === local;
  const onMac = /Mac/.test(navigator.platform);
  const windowsWeb = location.origin===pages && (/^Win/.test(navigator.platform)||onMac)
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
  if(library)library.hidden=true;
  const start = onMac ? '제작실_시작.command' : '제작실_시작.cmd';
  const edits = new Map();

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
      const current = StudioVariants.applyVoices(all,base=>{
        const value=savedText(base),note=notesByGroup.get(base);
        if(!note)return value;
        if(base.limit===45){
          if(base.wanAuthored||edits.has(revision(base)))return value;
          return value.replace(/^SCENE TASK \/ .*$/m,()=> 'SCENE TASK / '+note);
        }
        if(value.includes('SCENE TASK / '))return value;
        return value.replace(/^DIRECTION V2$/m,()=> 'DIRECTION V2\nSCENE TASK / '+note);
      });
      all.forEach((base,i)=>resolved.set(base,current[i]));
    }
    return resolved.get(g);
  }
  let session;
  let supportsWan=false,supportsRescue=false,supportsRefs=false;
  async function post(action, data = {}, file) {
    if (!connected) throw Error('이 컴퓨터에서 ' + start + '를 열어 주세요.');
    if (!session) {
      const res = await request('session',{cache:'no-store'}).catch(()=>null);
      if(!res?.ok)throw Error(windowsWeb?connectionHelp:'실행기 연결을 확인하세요.');
      const info = await res.json();
      if (info.workflow!=='studio-7')throw Error('이 컴퓨터의 제작 서버를 업데이트하세요.');
      if (info.voicePolicy !== 'episode-v1' || info.staging !== 'previs-v1' || info.castPolicy !== 'cast-v1' || info.propPolicy !== 'single-nb3-v1' || info.directionPolicy !== 'direction-v2' || info.preflightPolicy !== 'preflight-v1' || info.videoPolicy !== 'physical-action-v1' || !StudioAssets.reviewFiles) throw Error('프롬프트 버전 2를 지원하는 최신 제작실 실행기로 다시 열어 주세요.');
      supportsWan=Array.isArray(info.productionLimits)&&info.productionLimits.includes(45);
      supportsRescue=info.rescuePolicy==='rescue-v1';
      supportsRefs=info.referencePolicy==='refs-v1';
      session = info.token;
    }
    if(!supportsWan&&(data.seconds===45||action.startsWith('pickup')&&data.limit===45))
      throw Error('이 컴퓨터에서 최신 제작실 실행기를 열면 Happy Wan을 사용할 수 있어요.');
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
      resetRescue();
      throw Error('연결이 갱신되었습니다. 진행 내역을 확인하세요.');
    }

    if(action==='pickupVideo'&&response.ok)return response.blob();
    const result = await response.json();
    if (!response.ok) throw Error(result.error || '요청을 확인하세요.');
    return result;
  }

  // Changed wording lives on the server. This browser keeps a copy for when the server is closed.
  const unsentKey='production-edits-unsent';
  const unsent=new Set((()=>{try{return JSON.parse(localStorage.getItem(unsentKey))||[]}catch{return []}})());
  let editTimer,editsLoaded=false;
  function keepEdit(key){
    unsent.add(key);
    try{localStorage.setItem(unsentKey,JSON.stringify([...unsent]))}catch{}
    clearTimeout(editTimer);
    editTimer=setTimeout(()=>void syncEdits(),1200);
  }
  async function syncEdits(){
    // Send what changed here first, then take the server's wording for everything else.
    const keys=[...unsent],changes={};
    if(!editsLoaded)try{
      for(const k of Object.keys(localStorage))if(/^production-edit(-v2)?:E/.test(k)&&!keys.includes(k))changes[k]=null;
    }catch{}
    const local=Object.keys(changes);
    for(const k of local)delete changes[k];
    for(const k of keys)changes[k]=edits.get(k)??(()=>{try{return localStorage.getItem(k)}catch{return null}})();
    const known=(await post('edits',{changes})).edits||{};
    for(const k of keys)if((edits.get(k)??null)===changes[k]||!edits.has(k))unsent.delete(k);
    try{localStorage.setItem(unsentKey,JSON.stringify([...unsent]))}catch{}
    if(editsLoaded)return;
    editsLoaded=true;
    // Wording saved before the server kept it.
    const older=local.filter(k=>!Object.hasOwn(known,k));
    for(const [k,text] of Object.entries(known)){
      if(unsent.has(k))continue;
      if(text===null){edits.delete(k);try{localStorage.removeItem(k)}catch{}}
      else{edits.set(k,text);try{localStorage.setItem(k,text)}catch{}}
    }
    resolved=new WeakMap();
    if(older.length){older.forEach(k=>unsent.add(k));await syncEdits();}
    return Object.keys(known).length>0;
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

  function configureMac() {
    const box = modal('Mac 생성 설정');
    const note = el('p', '힉스필드 프로젝트와 Mac의 영상 저장 폴더를 선택합니다.');
    const select = button('프로젝트와 저장 폴더 선택', async () => {
      select.disabled = true;
      note.textContent = '힉스필드 연결을 확인 중입니다. Mac의 선택 창에서 프로젝트와 저장 폴더를 지정하세요.';
      try {
        const r = await post('configure');
        resetRescue();invalidate();void loadRescue();
        note.textContent = [r.workspace, r.project, r.output].join(' · ');
      } catch (err) { note.textContent = err.message; }
      finally { select.disabled = false; }
    }, 'primary');
    box.append(note, select);
  }

  const $=id=>document.getElementById(id);
  const choices=new WeakMap(),notesByGroup=new WeakMap(),writing=new WeakMap();
  let view=null,state=null,seq=0,estimate=null,scheduled,poll,submitting=false,service=false;
  const money=v=>Number(v).toLocaleString('ko-KR',{maximumFractionDigits:4})+' 크레딧';
  const hero=()=> $('make-film');
  const online=()=>connected&&service;
  const storedId=(id,limit)=>limit===45?id.replace(/-45s-G(\d+)$/,'-V2-45s-G$1'):id;
  const jobsFor=(v,legacy=false)=>{
    const ids=new Set(v.groups.map(g=>legacy?g.id:storedId(g.id,v.limit)));
    return (state?.history||[]).filter(x=>x.job&&(x.generated||x.result||x.stage==='씬 검수 보류')&&(legacy?
      x.id.startsWith('E'+v.episode+'-S')&&/-S\d+-45s-G\d+$/.test(x.id):ids.has(x.id)));
  };
  function openFilms(){if(view){$('search').value='';if(view.scope)$('navigation').querySelector('[data-scope=""]')?.click();view.setTab('films');}}
  // Recovery belongs to one episode and one model. Never replay a paid request after an error.
  const rescue=el('section');
  rescue.id='studio-rescue';
  rescue.setAttribute('aria-label','확인할 영상');
  rescue.setAttribute('aria-live','polite');
  rescue.hidden=true;
  $('studio-status').after(rescue);
  let rescueKey='',rescueVersion=0,rescueSignature='',rescuing=false,rescueChanging=false;
  function resetRescue(){
    ++rescueVersion;
    rescue.hidden=true;
    rescue.replaceChildren();
    rescueKey=rescueSignature='';
  }
  async function loadRescue(force=false){
    if(!supportsRescue||!view||!online()||submitting){resetRescue();return;}
    const {episode,limit}=view,key=episode+'/'+limit;
    if(key!==rescueKey){resetRescue();rescueKey=key;}
    else if(!force)return;
    if(rescuing)return;
    const version=++rescueVersion;
    try{
      const {items}=await post('rescueList',{episode,limit});
      if(version!==rescueVersion)return;
      if(!Array.isArray(items))throw Error('제작 기록을 확인할 수 없습니다.');
      // Keep failed scenes visible while other scenes render. Do not present
      // a newly claimed job or an ordinary in-flight render as a failure.
      const busy=!!state.busy;
      const stages=new Map((state.history||[]).map(r=>[r.id,r.stage]));
      const visible=busy?items.filter(item=>item.state==='rejected'||
        stages.get(item.id)==='회수 대기'||stages.get(item.id)==='제출 확인 필요'||
        (item.state==='unknown'&&item.id!==state.current)):items;
      const signature=JSON.stringify([busy,visible]);
      // Polling should not replace the candidate selection or a quote the user is reviewing.
      if(signature===rescueSignature)return;
      const rows=visible.map(item=>rescueRow(item,{episode,limit},key));
      if(busy)for(const row of rows){
        for(const control of row.querySelectorAll('button')){
          control.disabled=true;
          control.title='진행 중인 작업이 끝나면 사용할 수 있습니다.';
        }
      }
      rescue.replaceChildren(...rows);
      rescue.hidden=!rows.length;
      rescueSignature=signature;
    }catch(err){
      if(version!==rescueVersion)return;
      rescueSignature='';
      rescue.replaceChildren(el('span',err.message),button('제작 기록 다시 확인',()=>loadRescue(true)));
      rescue.hidden=false;
    }
  }
  function rescueRow(item,scope,key){
    const {id,scene,sequence,state:reason}=item;
    const prefix='E'+scope.episode+'-S'+String(scene).padStart(2,'0')+(scope.limit===45?'-V2-45s':'-30s');
    const labels={pending:'아직 받지 못한 영상',rejected:'생성 거절',unknown:'제출 결과 확인 필요'};
    if(!labels[reason]||id!==prefix+'-G'+String(sequence).padStart(2,'0'))
      throw Error('회차와 영상 모델을 다시 확인하세요.');
    const row=el('div',undefined,'rescue-row'),actions=el('div',undefined,'rescue-actions');
    const title='S#'+scene+' 영상 '+sequence;
    row.setAttribute('role','group');
    row.setAttribute('aria-label',title);
    row.append(el('strong',title+' · '+labels[reason]));
    if(item.message)row.append(el('span',item.message,'rescue-reason'));
    row.append(actions);
    const live=()=>rescueKey===key&&row.isConnected&&!state.busy&&!submitting;
    function initial(message){
      actions.replaceChildren();
      if(message)actions.append(el('span',message));
      const title={pending:'결제된 영상 가져오기',unknown:'후보 영상 찾기',rejected:'비용 확인'}[reason];
      actions.append(button(title,()=>run(reason==='rejected'?'rescueQuote':'rescueCollect')));
    }
    function choose(candidates){
      if(!candidates?.length){
        initial('씬 폴더에 일치하는 영상이 없습니다.');
        const check=el('input'),label=el('label'),again=button('비용 확인',()=>run('rescueQuote',{confirmedAbsent:true}));
        check.type='checkbox';
        label.append(check,' 힉스필드에서 이 영상이 없음을 직접 확인했습니다');
        again.disabled=true;
        check.onchange=()=>again.disabled=!check.checked;
        actions.append(label,again);
        return;
      }
      const select=el('select'),link=button('영상 연결',()=>run('rescueLink',{job:select.value}));
      select.setAttribute('aria-label',title+' 후보 영상');
      select.add(new Option('영상 선택',''));
      for(const c of candidates)select.add(new Option(c.label||c.job,c.job));
      link.disabled=true;
      select.onchange=()=>link.disabled=!select.value;
      actions.replaceChildren(select,link,button('다시 찾기',()=>run('rescueCollect')));
    }
    async function run(action,extra={}){
      if(rescuing||!live())return;
      const changes=action!=='rescueQuote'&&!(reason==='unknown'&&action==='rescueCollect');
      rescuing=true;rescueChanging=changes;
      ++rescueVersion;
      rescue.inert=true;
      actions.replaceChildren(el('span',action==='rescueStart'?'새 작업을 등록 중…':'확인 중…'));
      if(changes)invalidate();
      try{
        const result=await post(action,{...scope,id,...extra});
        if(!live())return;
        if(action==='rescueQuote'){
          const {ticket,total}=result;
          if(!ticket||!Number.isFinite(total)||total<0)throw Error('예상 비용을 확인하지 못했습니다.');
          const start=button('새로 제작',event=>{
            if(event.isTrusted&&start.isConnected)
              run('rescueStart',{ticket,approved:true,creditLimit:total});
          },'primary');
          actions.replaceChildren(el('strong',money(total)),start);
          setTimeout(()=>{if(start.isConnected)initial('견적 만료');},13*60000);
        }else if(!changes)choose(result.candidates);
        else initial(result.message||'제작 기록 확인 중…');
      }catch(err){
        if(live())initial(err.message);
      }finally{
        rescuing=false;rescueChanging=false;
        rescue.inert=false;
        if(changes){
          invalidate();
          if(reading)void loadRescue(true);
          else await refresh();
        }else if(key!==rescueKey)void loadRescue(true);
      }
    }
    initial();
    return row;
  }
  function progress(){
    const host=$('studio-status');
    host.replaceChildren();
    if(!view)return;
    if(!online()){
      host.hidden=false;
      host.append(el('span',connected?'제작 서버 연결 확인 필요':/Mac/.test(navigator.platform)?'제작실 폴더의 ‘제작실_시작.command’를 열어 주세요.':'바탕화면의 ‘제작실 열기’를 눌러 주세요.'),button('다시 연결',refresh));
      return;
    }
    const ep=view.episode,items=jobsFor(view),busy=state.busy;
    if(view.tab==='prompts')for(const card of document.querySelectorAll('#prompt-list [data-planned]')){
      if(items.some(x=>x.id===card.dataset.planned)&&!card.querySelector('.existing-film')){
        const open=button('기존 영상 보기',openFilms,'existing-film');
        card.querySelector('.prompt-actions').prepend(open);
      }
    }
    if(view.selected&&view.tab!=='films')counts();
    const status=el('div',undefined,'work-state');
    const tools=el('div',undefined,'work-tools');
    const mode=state.control;
    const current=String(state.current||'').replace(/^E(.+)-S0?(\d+)(?:-V2)?-(30|45)s-G0?(\d+)(?:-(?:ALT|R)\d+)?(?:-SH0?(\d+)-ADD\d*)?$/,(_,e,s,l,g,sh)=>e+'화 · '+l+'초 · S#'+s+' 영상 '+g+(sh?' · 샷 '+sh:''));
    const text=busy ? (mode==='cancel'?'남은 작업 취소 중':mode==='pause'?(state.paused?'일시정지됨':'다음 생성 전 일시정지'):'제작 중')
      :state.cancelled?'남은 작업 취소됨':state.error?'작업 확인 필요':'';
    // Only a running job or a problem belongs here. Finished films are in their own tab.
    if(!text){host.hidden=true;return;}
    if(text)status.append(el('strong',text));
    if(busy) status.append(el('span',[current,state.message].filter(Boolean).join('  ')));
    else if(state.error&&!state.cancelled)status.append(el('span',state.error));
    if(state.total)status.append(el('span',(state.completed||[]).length+' / '+state.total+'개 완성'));
    if(busy&&state.runId&&mode!=='cancel'){
      const id=state.runId;
      function control(name,action){
        return button(name,async e=>{
          if(action==='cancel'&&!confirm('남은 작업을 취소할까요? 이미 제출한 작업과 비용은 유지됩니다.'))return;
          e.currentTarget.disabled=true;
          try{await post('stop',{mode:action,runId:id});}catch(e){alert(e.message);}
          await refresh();
        });
      }
      tools.append(mode==='pause'?control('이어하기','continue'):control('일시정지','pause'),control('남은 작업 취소','cancel'));
    }
    if(view.tab!=='films'&&items.length)tools.append(button('영상 보기',openFilms));
    host.append(status,tools);
    host.hidden=false;
  }
  let reading=false, quoteStage=0;
  async function refresh(){
    if(reading)return;
    reading=true;clearTimeout(poll);
    const was=state?.busy,old=service;
    try{
      if(!connected)throw Error();
      state=await post('status');
      service=true;
      if(!editsLoaded&&await syncEdits().catch(()=>false)&&view){
        for(const g of view.groups){
          const area=[...document.querySelectorAll('#prompt-list .prompt-card')].find(c=>c.dataset.prompt===g.id)?.querySelector('.prompt-text');
          if(area&&document.activeElement!==area)area.value=edited(g).text;
        }
      }
      if(supportsRefs&&(!old||was!==state.busy))await StudioRefs.load().catch(()=>{});
      if(!old||was!==state.busy)invalidate();
      if(view?.tab==='films')window.StudioFilms.refresh(state);
    }catch(err){
      service=false;session=null;
      if(old)invalidate();
    }finally{
      reading=false;
      progress();
      void loadRescue(true);
      poll=setTimeout(refresh,state?.busy?3500:15000);
    }
  }
  // Films the user left out of a chosen scene. A new split makes new groups and starts over.
  const skipped=new WeakSet();
  const inScene=scene=>view.groups.filter(g=>g.scene_id===scene);
  function selected(){return view.groups.filter(g=>view.selected.has(g.scene_id)&&!skipped.has(g));}
  function pickScene(scene,on){
    for(const g of inScene(scene))skipped.delete(g);
    if(on)view.selected.add(scene);else view.selected.delete(scene);
  }
  function pickFilm(g,on){
    const scene=g.scene_id;
    // Ticking one film of an unticked scene chooses that film alone.
    if(on&&!view.selected.has(scene)){for(const x of inScene(scene))skipped.add(x);view.selected.add(scene);}
    if(on)skipped.delete(g);else skipped.add(g);
    if(inScene(scene).every(x=>skipped.has(x)))pickScene(scene,false);
  }
  function filmPicks(){
    for(const old of document.querySelectorAll('.film-picks'))old.remove();
    for(const scene of view.scenes){
      const films=inScene(scene),entry=$('navigation').querySelector('.scene-check[data-scene="'+CSS.escape(scene)+'"]')?.closest('.scene-entry');
      if(films.length<2||!entry)continue;
      const box=el('div',undefined,'film-picks');
      for(const g of films){
        const pick=el('input'),row=el('label'),id=storedId(g.id,view.limit),number=+/G(\d+)$/.exec(id)[1];
        pick.type='checkbox';pick.dataset.film=id;
        pick.setAttribute('aria-label',entry.querySelector('.nav-index').textContent+' 영상 '+number+' 제작');
        pick.onchange=()=>{pickFilm(g,pick.checked);counts();invalidate();};
        row.append(pick,el('span','영상 '+number),el('small'));
        box.append(row);
      }
      entry.after(box);
    }
  }
  function counts(){
    const made=new Set(jobsFor(view).map(x=>x.id)),refused=new Set((state?.history||[]).filter(x=>x.stage==='생성 거절').map(x=>x.id));
    const now=selected(),chosen=new Set(now.map(g=>storedId(g.id,view.limit)));
    const whole=scene=>view.selected.has(scene)&&!inScene(scene).some(g=>skipped.has(g));
    for(const b of document.querySelectorAll('.scene-check')){
      const scene=b.dataset.scene;
      b.checked=scene?whole(scene):view.scenes.length>0&&view.scenes.every(whole);
      b.indeterminate=!b.checked&&(scene?view.selected.has(scene):view.selected.size>0);
    }
    for(const b of document.querySelectorAll('.film-picks input')){
      const id=b.dataset.film;
      b.checked=chosen.has(id);
      b.parentElement.lastChild.textContent=made.has(id)?'만듦':refused.has(id)?'반려':'';
    }
    const old=[...chosen].filter(id=>made.has(id)).length;
    $('desk-selection').replaceChildren(el('span',view.selected.size+'개 씬 · 영상 '+now.length+'개'),el('small',StudioAssets.title(view.limit)),
      ...(old?[el('small','다시 만드는 영상 '+old+'개')]:[]));
  }
  function clear(){
    ++seq;clearInterval(quoteStage);clearTimeout(scheduled);estimate=null;view=null;
    resetRescue();
    hero().disabled=true;$('desk-refs').replaceChildren();$('desk-assets').replaceChildren();$('desk-estimate').replaceChildren();
    $('desk-checks')?.replaceChildren();for(const x of document.querySelectorAll('.film-picks'))x.remove();
    $('desk-options').hidden=true;$('studio-status').replaceChildren();
  }
  function invalidate(delay=550,reuse=null){
    clearInterval(quoteStage);clearTimeout(scheduled);estimate=null;hero().disabled=true;
    const id=++seq;
    if(!view||view.tab==='films')return;
    if(rescueChanging){$('desk-estimate').textContent='제작 기록 확인 중…';return;}
    if(submitting){$('desk-estimate').textContent='승인한 작업을 등록 중입니다…';return;}
    const out=$('desk-estimate');
    hero().textContent='제작';
    if(!reuse){$('desk-refs').replaceChildren();$('desk-assets').replaceChildren();$('desk-checks')?.replaceChildren();$('desk-options').hidden=true;$('desk-options').open=false;}
    const label=!view.selected.size?'제작할 씬을 선택하세요':!selected().length?'제작할 영상을 선택하세요':!online()?'제작 서버 연결 대기':state.busy?'작업이 끝나면 제작할 수 있어요':'예상 비용 확인 중…';
    out.textContent=label;
    if(!selected().length||!online()||state.busy)return;
    scheduled=setTimeout(()=>prepare(id,reuse),delay);
  }
  const wanWriting = new WeakMap();
  // Every image and voice of the chosen films, with what is still missing.
  function checklist(plans,rows){
    const refs=new Map();
    for(const p of plans)for(const r of p.refs)if(r.role!=='video'&&!r.previsSheet)refs.set(StudioRefs.id(p.episode,p.scene,r),r);
    const cards=rows.filter(a=>!a.previs&&a.ids?.length).map(a=>{
      const key=a.ids.find(id=>refs.has(id));
      if(!key)return null;
      const text=a.state==='missing'?'없음 · '+money(a.cost):a.state==='check'?'만든 결과 확인 필요':'있음';
      const card=StudioRefs.card(key,refs.get(key),a.label.split(' · ')[0],text);
      card.dataset.state=a.state;
      if(a.state!=='ready')card.dataset.still='';
      return card;
    }).filter(Boolean);
    const grid=list=>{const box=el('div');box.className='reference-grid';box.append(...list);return box};
    const lost=cards.filter(c=>c.dataset.state!=='ready'),have=cards.filter(c=>c.dataset.state==='ready');
    const ready=el('details');
    ready.append(el('summary','준비된 자료 '+have.length+'개'),grid(have));
    $('desk-refs').replaceChildren(...(lost.length?[grid(lost)]:[]),...(have.length?[ready]:[]));
    StudioRefs.paint($('desk-refs'));
  }
  function displayWan(v) {
    const status=$('wan-mode'),save=$('wan-download');
    save.onclick=()=>{
      if(view?.groups!==v.groups||v.limit!==45)return;
      try{
        const chosen=v.groups.filter(g=>!v.scope||g.scene_id===v.scope);
        const plans=StudioAssets.directions(v.data,StudioVariants.plans(v.data,v.episode,v.groups,chosen,edited));
        if(!plans.length||plans.some(p=>p.model!=='happy_wan'||p.limit!==45))throw Error('Happy Wan 프롬프트를 확인하세요.');
        const invalid=plans.find(p=>p.errors.length);
        if(invalid)throw Error(invalid.id+' · '+invalid.errors.join(' '));
        const name=v.episode+'화'+(v.scope?'_S'+plans[0].scene:'')+'_HappyWan_45초';
        const body=plans.map(p=>[
          '## '+p.id+' · 설정 '+Math.ceil(p.duration)+'초',
          p.refs.map(r=>'- '+r.tag+' · '+(r.previous?p.previousId:r.label)).join('\n'),
          '```text\n'+p.finalPrompt.trimEnd()+'\n```'
        ].join('\n\n')).join('\n\n');
        v.download(name+'.md','# '+name+' · 720p · 16:9 · 오디오 켬\n\n'+body+'\n','text/markdown;charset=utf-8');
      }catch(err){status.textContent=err.message;}
    };
  }
  async function acting(v){
    const cache=v.limit===45?wanWriting:writing;
    if(v.limit===45&&v.groups.every(g=>g.wanAuthored))return;
    if(!cache.has(v.data)){
      const scenes=v.data.script.scenes.map(s=>[s.title,...s.rows.map(r=>[r.speaker,r.text].filter(Boolean).join(' '))].join('\n'));
      const task=post('direction',{scenes,limit:v.limit}).then(r=>{
        if(v.limit===45 && r.model!=='happy_wan')throw Error('45초 연출을 지원하는 서버가 필요합니다.');
        if(!r.notes?.length||r.notes.length!==scenes.length)throw Error('대본에 맞는 연출 문장이 필요합니다.');
        return new Map(v.data.script.scenes.map((s,i)=>[s.id,r.notes[i]]));
      }).catch(err=>{cache.delete(v.data);throw err});
      cache.set(v.data,task);
    }
    const map=await cache.get(v.data);
    if(view?.groups!==v.groups)return;
    for(const g of v.groups)notesByGroup.set(g,map.get(g.scene_id));
    resolved=new WeakMap();
    if(view.tab==='prompts')for(const card of document.querySelectorAll('#prompt-list .prompt-card')){
      const g=v.groups.find(x=>x.id===card.dataset.prompt);
      const field=card.querySelector('.prompt-text');
      if(g&&field&&document.activeElement!==field)field.value=edited(g).text;
      const final=card.querySelector('[aria-label="최종 프롬프트"]')?.closest('details');
      if(final?.open)final.ontoggle();
    }
  }
  function checkedScenes(plans){
    const omitted=new Set(), issues=new Map(),warnings=new Map();
    const add=(map,n,text)=>{
      if(!map.has(n))map.set(n,new Set());
      map.get(n).add(text);
    };
    for(const p of plans){
      const a=p.previsAudit;
      if(a?.passed===false||a?.errors?.length){
        omitted.add(p.scene);
        for(const e of a.errors?.length?a.errors:['프리비즈 검사를 통과하지 못했습니다.'])add(issues,p.scene,e);
      }
      for(const msg of a?.ownerWarnings||[])add(warnings,p.scene,msg);
    }
    let box=$('desk-checks');
    if(!box){
      box=el('div');box.id='desk-checks';box.setAttribute('aria-live','polite');
      $('desk-estimate').before(box);
    }
    box.replaceChildren();
    for(const [n,rows] of [...issues,...warnings]){
      const blocked=rows===issues.get(n);
      const details=el('details');
      details.append(el('summary','S#'+n+(blocked?' 제작 제외':' 소품 위치 확인')+' · '+rows.size+'건'));
      for(const row of rows)details.append(el('p',row));
      details.open=blocked;
      box.append(details);
    }
    return plans.filter(p=>!omitted.has(p.scene));
  }
  // Whether a clip that failed review may guide the next one. Off until the user turns it on.
  let heldChoice=false;
  async function prepare(id,reuse){
    if(id!==seq||!view||![30,45].includes(view.limit))return;
    const v=view,out=$('desk-estimate'),config=$('desk-assets'),opts=$('desk-options');
    const valid=()=>id===seq&&view?.groups===v.groups&&view.limit===v.limit&&view.tab!=='films';
    try{
      let plans,assets;
      if(reuse){({plans,assets}=reuse);}
      else{
        out.textContent='프롬프트 준비 중…';
        if(!supportsRefs)throw Error('제작 서버를 다시 켜면 이미지 점검을 사용할 수 있어요.');
        if(v.limit===45&&!supportsWan)throw Error('이 컴퓨터의 제작 서버를 업데이트하면 Happy Wan을 사용할 수 있어요.');
        await acting(v);
        if(!valid())return;
        plans=StudioAssets.directions(v.data,StudioVariants.plans(v.data,v.episode,v.groups,selected(),edited));
        if(!plans.length)throw Error('선택한 씬에 제작할 영상이 없습니다.');
        plans=checkedScenes(plans);
        if(!plans.length){out.textContent='누락된 구도를 확인해 주세요.';return;}
        const problem=plans.find(p=>p.errors?.length);
        if(problem)throw Error('S#'+problem.scene+' '+problem.errors[0]);
        config.replaceChildren();
        assets=StudioAssets.panel({box:config,plans,post,el,button,answer:out});
        opts.hidden=false;
        config.oninput=config.onchange=()=>{if(view?.groups===v.groups)invalidate(850,{plans,assets});};
      }
      out.textContent='에셋 확인 중…';
      await assets.apply(valid);
      if(!valid())return;
      out.textContent='힉스필드 비용 조회 중…';
      const since=Date.now();
      clearInterval(quoteStage);
      quoteStage=setInterval(()=>{
        if(valid())out.textContent='힉스필드 비용 조회 중 · '+Math.floor((Date.now()-since)/1000)+'초';
      },1000);
      const submitted=plans.map(p=>({...p,refs:p.refs.map(({board,...r})=>r)}));
      const q=await post('prepare',{phase:'production',directionPolicy:'direction-v2',preflightPolicy:'preflight-v1',motionPolicy:'physical-action-v1',
        layout:v.previousLayout||'adaptive',workflow:'delivery-2',staging:'previs-v1',castPolicy:'cast-v1',propPolicy:'single-nb3-v1',
        reviewed:true,useHeld:heldChoice,plans:submitted,seconds:v.limit,model:StudioVariants.model(v.limit),resolution:'720p',aspect_ratio:'16:9',generate_audio:true});
      if(!valid())return;
      if(!Array.isArray(q.reused)||!Array.isArray(q.lines)||q.limit!==v.limit||q.model!==StudioVariants.model(v.limit)||!Number.isFinite(q.total)||q.total<0||q.resolution!=='720p'||q.aspect_ratio!=='16:9'||q.model!==plans[0].model)throw Error('제작 서버를 최신 버전으로 업데이트하세요.');
      const blocked=q.blocked??[];
      if(!Array.isArray(blocked))throw Error('견적에 포함된 씬을 확인하세요.');
      if(v.limit===45||blocked.length){
        const expected=new Map(plans.map(p=>[storedId(p.id,v.limit),p.scene]));
        for(const item of blocked)if(expected.get(item.id)!==item.scene||!expected.delete(item.id))throw Error('제외된 씬과 선택한 영상이 다릅니다.');
        for(const id of [...q.reused,...q.lines.map(l=>l.id)])if(!expected.delete(id))throw Error('견적의 영상 목록이 변경되었습니다.');
        if(expected.size)throw Error('견적에 선택한 영상이 빠져 있습니다.');
      }
      const omitted=[];
      if(blocked.length){
        const scenes=[...new Set(blocked.map(x=>'S#'+x.scene))];
        const details=el('details');
        details.append(el('summary',scenes.join(', ')+' 견적·제작 제외','prod-warn'));
        for(const reason of new Set(blocked.map(x=>x.reason).filter(Boolean)))details.append(el('p',reason));
        if(blocked.some(x=>x.held)){
          const box=el('input'),label=el('label');
          box.type='checkbox';box.checked=heldChoice;
          box.onchange=()=>{heldChoice=box.checked;invalidate(1,{plans,assets});};
          label.append(box,' 검수에서 보류된 앞 영상도 참조로 사용');
          details.append(label);details.open=true;
        }
        omitted.push(details);
        if(!q.lines.length){
          out.replaceChildren(...omitted,el('span','새로 제작할 영상이 없습니다.'));
          if(q.reused.length)out.append(button('영상 보기',openFilms));
          return;
        }
      }
      // An older local server still swaps in earlier films instead of making the chosen ones.
      if(q.reused.length)throw Error('제작 서버를 최신 버전으로 업데이트하세요.');
      if(!q.ticket||!q.lines.length)throw Error('비용을 다시 확인하세요.');
      checklist(plans,q.assets);
      const need=q.assets.filter(a=>a.state!=='ready');
      if(need.length){
        const kinds=[...new Set(need.map(a=>a.kind==='audio'?'음성':'이미지'))].join('·');
        out.replaceChildren(...omitted,el('strong','먼저 준비할 '+kinds+' '+need.length+'개 · '+money(q.referenceCost)),
          ...need.map(a=>el('p',a.label.split(' · ')[0]+' · '+(a.state==='check'?'결과 확인':money(a.cost)))),
          el('p','모두 준비되면 영상 '+q.lines.length+'개를 제작할 수 있어요. 영상 예상 '+money(q.videoCost)));
        estimate={id,q,assets,phase:'assets'};
        hero().textContent=kinds+' '+need.length+'개 '+(q.referenceCost?'제작':'확인');
        hero().disabled=false;
        scheduled=setTimeout(()=>{if(valid())invalidate(10,{plans,assets})},13*60000);
        return;
      }
      const subtotal=el('details');
      subtotal.append(el('summary','예상 비용  '+money(q.total)),el('p','이미지·음성은 모두 있습니다.'),el('p','영상  '+money(q.videoCost)));
      for(const note of q.notices??[])omitted.push(el('p',note,'prod-warn'));
      out.replaceChildren(...omitted,el('span','새 영상 '+q.lines.length+'개'),subtotal);
      estimate={id,q,assets,phase:'production'};
      hero().textContent='영상 '+q.lines.length+'개 제작';
      hero().disabled=false;
      scheduled=setTimeout(()=>{if(valid())invalidate(10,{plans,assets})},13*60000);
    }catch(err){
      if(!valid())return;
      const reason=err.message||'비용 확인 실패';
      out.replaceChildren(el('span',reason,'prod-warn'),button('다시 확인',()=>invalidate(1)));
      if(/목소리|음성 파일|첨부하세요/.test(reason))opts.open=true;
    }finally{if(id===seq)clearInterval(quoteStage);}
  }
  async function startProduction(event){
    if(!event.isTrusted||submitting||rescueChanging||!estimate||estimate.id!==seq||!online()||state.busy||!view||view.tab==='films'||
       estimate.q.limit!==view.limit||estimate.q.model!==StudioVariants.model(view.limit))return;
    const {q,assets,id,phase}=estimate;
    submitting=true;resetRescue();hero().disabled=true;estimate=null;clearTimeout(scheduled);
    assets.lock(true);
    $('desk-estimate').textContent='제작을 시작합니다…';
    try{
      await post('approve',{phase,ticket:q.ticket,limit:phase==='assets'?q.referenceCost:q.total,approved:true,reviewed:true,
        ...(q.limit===45?{seconds:45,model:q.model}:{})});
      if(id===seq)$('desk-estimate').textContent='제작 중';
    }catch(e){
      if(id===seq)$('desk-estimate').replaceChildren(el('span',e.message,'prod-warn'),button('비용 다시 확인',()=>invalidate(1)));
    }finally{
      submitting=false;assets.lock(false);
      if(id!==seq)invalidate();
      await refresh();
    }
  }
  function renderPrompts(v){
    for(const card of document.querySelectorAll('#prompt-list .prompt-card')){
      const g=v.groups.find(x=>x.id===card.dataset.prompt);
      if(!g)continue;
      const area=card.querySelector('.prompt-text'),section=area.closest('details'),tools=card.querySelector('.prompt-actions');
      const more=el('details'),key=revision(g);
      const info=el('small',edits.has(key)?'저장됨':'');
      const reset=button('수정 취소',()=>{
        if(!confirm('직접 수정한 내용을 지우고 처음 문장으로 돌아갈까요?'))return;
        edits.delete(key);try{localStorage.removeItem(key)}catch{}
        keepEdit(key);
        resolved=new WeakMap();area.value=edited(g).text;
        info.textContent='';invalidate();
      });
      const copy=tools.querySelector('[data-copy-prompt]');
      const download=tools.querySelector('[data-save-prompt]');
      more.append(el('summary','더보기'),download,reset);
      tools.replaceChildren(button('프롬프트 수정',()=>{section.open=true;area.focus();}),more);
      {
        copy.textContent='최종본 복사';
        tools.prepend(copy);
        const final=el('details'),preview=el('textarea',undefined,'prompt-text');
        preview.readOnly=true;preview.setAttribute('aria-label','최종 프롬프트');
        final.append(el('summary','최종본 보기'),preview);
        final.ontoggle=()=>{
          if(!final.open)return;
          const plan=finalPlan(v.data,v.episode,v.groups,g);
          preview.value=plan.errors.length?plan.errors.join('\n'):plan.finalPrompt;
        };
        section.after(final);
        area.addEventListener('input',()=>{final.open=false});
        reset.addEventListener('click',()=>{final.open=false});
        section.ontoggle=()=>{if(section.open)final.open=false};
      }
      section.querySelector('summary').textContent='편집용 원문';
      area.readOnly=false;
      area.oninput=()=>{
        edits.set(key,area.value);
        resolved=new WeakMap();
        try{localStorage.setItem(key,area.value);info.textContent='저장됨';}
        catch{info.textContent='저장 공간이 부족합니다. 이 창을 닫지 마세요.';}
        keepEdit(key);
        invalidate(1600);
      };
      section.append(info);
      const scene=v.data.script.scenes.find(s=>s.id===g.scene_id);
      const seq=v.groups.filter(t=>t.scene_id===g.scene_id).indexOf(g)+1;
      const sceneIndex=v.data.script.scenes.indexOf(scene)+1;
      StudioRefs.name(card,v.episode,sceneIndex);
      const gid='E'+v.episode+'-S'+String(sceneIndex).padStart(2,'0')+'-'+v.limit+'s-G'+String(seq).padStart(2,'0');
      card.dataset.planned=storedId(gid,v.limit);
      const desc=el('p',scene?.title||'','scene-name');
      card.querySelector('.prompt-head').after(desc);
      if(seq>1){
        const label=el('label',undefined,'keep-previous'),box=el('input');
        box.type='checkbox';box.checked=StudioStaging.keepPrevious(g);
        box.onchange=()=>{
          try{localStorage.setItem(StudioStaging.keepKey(g),box.checked?'1':'')}
          catch{box.checked=false;info.textContent='저장 공간이 부족해 바꾸지 못했습니다.';return;}
          const film=card.querySelector('[data-previous]');if(film)film.hidden=!box.checked;
          resolved=new WeakMap();invalidate();
        };
        label.append(box,' 앞 영상 첨부 (동작을 꼭 이어야 할 때만)');
        desc.after(label);
      }
    }
  }
  function render(v){
    const changed=v.data!==view?.data||v.groups!==view?.groups||(view?.tab==='films')!==(v.tab==='films');
    view=v;
    v.scenes=[...new Set(v.groups.map(g=>g.scene_id))];
    if(!choices.has(v.data))choices.set(v.data,new Set());
    v.selected=choices.get(v.data);
    for(const b of document.querySelectorAll('.scene-check')){
      const id=b.dataset.scene;
      b.disabled=!!id&&!v.scenes.includes(id);
      b.onchange=()=>{
        for(const scene of (id?[id]:v.scenes))pickScene(scene,b.checked);
        counts();invalidate();
      };
    }
    filmPicks();counts();
    if(v.tab==='prompts')renderPrompts(v);
    if(v.tab==='films')$('studio-status').hidden=false;
    if(v.tab==='films')window.StudioFilms.render({...v,panel:$('films-panel'),state,post});
    if(v.limit===45&&v.tab==='prompts')displayWan(v);
    if(changed)invalidate();
    if(state)progress();
    void loadRescue();
  }
  async function init(intake,message){
    hero().onclick=startProduction;
    StudioRefs.configure({post,online:()=>online()&&!state.busy&&supportsRefs,changed:()=>invalidate(1)});
    $('jobs').hidden=false;
    $('jobs').textContent='생성 영상';
    $('jobs').onclick=openFilms;
    $('setup').hidden=!onMac;
    if(onMac)$('setup').onclick=configureMac;
    document.addEventListener('click',e=>{if(!e.target.closest('.extras summary'))document.querySelector('.extras').open=false;});
    void refresh();
    if(onPC&&location.hash.startsWith('#draft=')){
      const key=location.hash.slice(7);
      window.history.replaceState(null,'',location.pathname+location.search);
      try{
        const r=await post('import',{key});
        const bytes=Uint8Array.from(atob(r.content),c=>c.charCodeAt(0));
        await intake.importDraft(r.episode,new File([bytes],r.name));
      }catch(e){message(e.message);}
    }
  }
  function finalPlan(data,episode,groups,g) {
    if(!g)return null;
    const [p]=StudioVariants.plans(data,episode,groups,[g],edited);
    if(!p||!p.stageVersion&&!p.errors.length)throw Error('구도 연결에 실패했습니다. 제작실을 다시 열어 주세요.');
    return p;
  }
  globalThis.StudioProduction = {clear,render, edited, init, finalPlan,
    castPhoto: connected ? (castKey,castSha256) => post('cast', {castKey,castSha256}) : null,
    locationPhoto: connected ? name => post('location', {name}) : null
  };
})();
