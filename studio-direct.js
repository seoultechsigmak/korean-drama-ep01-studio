// Only the browser on the worker's Mac can submit reviewed plans.
(() => {
  'use strict';
  const root='http://127.0.0.1:48320';
  const onMac=/Mac/.test(navigator.platform);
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

  let session;
  const mediaURL=name=>root+'/media/'+session.media+'/'+encodeURIComponent(name);
  async function post(action,data={},file) {
    if(window.top!==window.self)throw Error('제작실을 새 탭에서 열어 주세요.');
    if(!session && action!=='session')session=await post('session');
    const headers={'X-Studio-Client':'pages-v1'};
    if(action!=='session')headers['X-Studio-Token']=session.token;
    if(file)headers['X-Name']=encodeURIComponent(file.name);
    else headers['Content-Type']='application/json';
    let response;
    try{
      response=await fetch(root+'/api/'+action,{method:'POST',headers,body:file||JSON.stringify(data),
        referrer:new URL('.',location.href).href,referrerPolicy:'unsafe-url',credentials:'omit',redirect:'error',cache:'no-store'});
    }catch{
      throw Error('Mac 처리 서비스에 연결할 수 없습니다. 브라우저의 로컬 네트워크 접근 권한을 확인하세요.');
    }
    if(response.status===403){session=null;throw Error('연결을 다시 확인하세요. 승인 중이었다면 진행 내역을 먼저 확인하세요.')}
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'요청을 확인하세요.');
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

  async function historyPanel() {
    const box = modal('생성 내역');
    const d = dialog;
    const read = async () => {
      if (!d.open) return;
      try {
        const state = await post('status');
        state.history=state.history.filter(item=>!/-45s-/i.test(item.id));
        if (!d.open) return;
        box.replaceChildren(el('p', state.output, 'prod-meta'));
        if (state.message) box.append(el('strong', [state.current, state.message].filter(Boolean).join(' · ')));
        if (state.error) box.append(el('p', state.error, 'prod-warn'));
        if (state.busy) {
          box.append(el('p', '이번 제출 견적 ' + state.cost + ' 크레딧'));
          polling = setTimeout(read, 2500);
        } else if (!state.history.length) box.append(el('p', '아직 제출한 영상이 없습니다.'));
        for (const item of state.history) {
          const row = el('section', undefined, 'prod-entry');
          row.append(el('strong', item.id + ' · ' + item.cost + ' 크레딧'));
          if (item.job) row.append(el('p', item.job, 'prod-meta'));
          if (item.result) {
            row.append(el('p', '원본 1개 · 샷 ' + item.result.clips.length + '개 저장 완료'));
            const more = el('details');
            more.append(el('summary', '저장 파일 보기'), el('pre', [item.result.original, ...item.result.clips].join('\n')));
            row.append(more);
            for (const warning of item.result.warnings) row.append(el('p', warning, 'prod-warn'));
          } else if (!item.job) {
            row.append(el('p', '제출 확인 중 · 작업 번호가 없으면 중복 생성이 차단됩니다.', 'prod-warn'));
          } else if (!state.busy) {
            row.append(button('같은 작업 이어받기', async e => {
              e.currentTarget.disabled = true;
              try { await post('resume', {id:item.id}); await read(); }
              catch (err) { row.append(el('p', err.message, 'prod-warn')); }
            }));
          }
          box.append(row);
        }
      } catch (err) { box.replaceChildren(el('p', err.message, 'prod-warn')); }
    };
    box.append(el('p', '진행 상황 확인 중…'));
    await read();
  }

  function configureMac() {
    const box = modal('저장 설정');
    const note = el('p', '연결한 힉스필드 계정에서 크레딧을 사용할 프로젝트와 Mac에 영상을 저장할 폴더를 선택합니다. 힉스필드 폴더와 영상은 최종 승인 후 생성됩니다.');
    const select = button('프로젝트와 저장 폴더 선택', async () => {
      select.disabled = true;
      note.textContent = '힉스필드 연결을 확인 중입니다. Mac의 선택 창에서 프로젝트와 저장 폴더를 지정하세요.';
      try {
        const r = await post('configure');
        photos.clear();
        note.textContent = [r.workspace, r.project, r.output].join(' · ');
      } catch (err) { note.textContent = err.message; }
      finally { select.disabled = false; }
    }, 'primary');
    box.append(note, select);
  }

  function review(plans) {

    if(!plans.length||plans.some(p=>p.limit!==30))return modal('현재 30초 버전만 제작할 수 있습니다.');
    const single=plans[0].sourceCut, model='Muse Video 2.0';
    if(!single)for(const p of plans)p.packed=!['front','previous'].includes(new URLSearchParams(location.search).get('layout'));
    const box = modal(single?'선택한 컷 재생성':'이미지 · 영상 검토');
    const d = dialog, inputs = [], problems = [];
    const answer = el('section', undefined, 'prod-summary');
    answer.setAttribute('aria-live', 'polite');
    const check = button('비용 확인', prepare, 'primary');
    const shots = plans.reduce((a, p) => a + p.shots.length, 0);
    box.append(el('strong', plans[0].episode + '화 · 영상 ' + plans.length + '개 · 샷 ' + shots + '개'),
      el('p', model+' · 720p · 16:9 · 오디오 포함 · 생성 길이는 초 단위로 올립니다.', 'prod-meta'));
    if(single){
      const p=plans[0],video=el('video'),edit=el('textarea');
      video.controls=true;
      video.style.cssText='width:100%;max-height:32vh;background:#111';
      video.src=mediaURL(p.refs[0].label);
      edit.value=p.prompt;
      edit.rows=4;
      edit.style.cssText='width:100%;font:inherit;padding:12px;box-sizing:border-box';
      edit.setAttribute('aria-label','컷 재생성 프롬프트');
      edit.oninput=()=>{p.prompt=edit.value;answer.replaceChildren()};
      box.append(video,el('strong','컷 '+p.shots[0].num+' · '+p.shots[0].end+'초'),el('p','선택한 영상만 참조합니다. @VIDEO1을 유지하고 바꿀 내용을 적으세요.'),edit);
      inputs.push([edit,null]);
    }
    const all = new Set(plans.map(p => p.id));
    for (const p of plans) {
      const row = el('section', undefined, 'prod-entry');
      row.append(el('strong', p.episode + '화 › S#' + p.scene + '　묶음 ' + p.sequence),
        el('p', p.duration + '초 → ' + Math.max(4,Math.ceil(p.duration)) + '초 생성 · ' + p.shots.length + '샷'));
      const more = el('details');
      more.append(el('summary', '최종 프롬프트와 분할 시간'),
        el('pre', p.shots.map(s => 'SH' + String(s.num).padStart(2,'0') + '　' + s.start + '–' + s.end + '초').join('\n') + '\n\n' + p.prompt));
      if(!single) row.append(more);
      const details = el('details');
      details.append(el('summary', '참조 자료 ' + p.refs.length + '개'));
      for (const r of p.refs) {
        const label = el('label', r.tag + ' · ' + (r.previous ? p.previousId + ' 생성 영상' : r.label));
        label.className = 'prod-file';
        if(r.previsSheet){row.append(StudioStaging.preview(r));continue;}
        if (!r.attachment && !r.url && !(r.previous && all.has(p.previousId))) {
          if(r.role==='image'||r.role==='start_image'){
            label.append(el('small','비용 확인 시 힉스필드 원본 조회'));
            row.append(label);
            continue;
          }
          const file = el('input');
          file.type = 'file';
          file.accept = r.role === 'video' ? '.mp4,.mov,.webm' : r.role === 'audio' ? '.wav,.mp3,.m4a' : '.png,.jpg,.jpeg,.webp';
          file.required = !r.previous;
          file.onchange = () => answer.replaceChildren();
          label.append(el('small', r.previous ? '저장한 이전 작업이 없으면 직접 첨부하세요.' : '필수 첨부'), file);
          inputs.push([file, r]);
          row.append(label);
        } else details.append(label);
      }
      if (details.children.length > 1) row.append(details);
      for (const warning of p.warnings) row.append(el('p', warning, 'prod-warn'));
      problems.push(...p.errors.map(err => p.id + ' · ' + err));
      box.append(row);
    }

    box.append(el('p', '조회 단계에서는 폴더를 만들거나 힉스필드에 자료를 보내지 않습니다.', 'prod-meta'));
    if (problems.length) {
      for (const msg of problems) box.append(el('p', msg, 'prod-warn'));
      return;
    }
    box.append(check, answer);
    async function prepare() {
      for (const [f] of inputs) if (!f.reportValidity()) return;
      check.disabled = true;
      for (const [f] of inputs) f.disabled = true;
      answer.replaceChildren(el('p', '힉스필드 원본과 생성 비용을 확인하고 있습니다…'));
      try {
        const cache = new Map();
        for (const [file, r] of inputs) {
          if(!r) continue;
          delete r.attachment;
          const f = file.files[0];
          if (f) {
            if (!cache.has(f)) cache.set(f, (await post('attachment', {}, f)).attachment);
            r.attachment = cache.get(f);
          }
        }
        for(const plan of plans) for(const r of plan.refs) if(r.previsSheet) r.attachment=(await post('attachment',{},await StudioStaging.fileFor(r))).attachment;
        const q = await post('prepare', {reviewed:true, plans:plans.map(p=>({...p,refs:p.refs.map(({board,...r})=>r)})), resolution:'720p', aspect_ratio:'16:9'});
        if (q.resolution !== '720p' || q.aspect_ratio !== '16:9') {
          throw Error('영상 설정을 다시 확인하세요.');
        }
        if (!d.open) return;
        answer.replaceChildren(el('strong', [q.workspace, q.project].filter(Boolean).join(' · ')), el('p', q.output, 'prod-meta'));
        if(!['images','video'].includes(q.phase))throw Error('Mac 처리 서비스를 업데이트하세요.');
        const imagesOnly=q.phase==='images', checks=[], choices=[];
        if(q.reused?.length){
          const list=el('details');
          list.append(el('summary','힉스필드 원본 재사용 · '+q.reused.length+'개 · 생성 비용 0'));
          list.open=q.reused.length<=8;
          for(const x of q.reused)list.append(el('p',x.name,'prod-meta'));
          answer.append(list);
        }
        if(q.images.length){
          answer.append(el('h3',imagesOnly?'1. 없는 이미지만 선택':'1. 이미지 검수'),
            el('p','Seedream 5.5 · 1K','prod-meta'));
          for(const item of q.images){
            const card=el('section',undefined,'prod-entry');
            card.append(el('strong',item.name),el('p',item.layout+' · '+(item.reuse?'재사용':item.cost+' 크레딧'),'prod-meta'));
            if(!item.reuse){
              const cb=el('input'),label=el('label',undefined,'prod-agree');
              cb.type='checkbox';
              label.append(cb,'이 이미지 생성');card.append(label);
              choices.push({cb,key:item.key,cost:item.cost});
            }
            if(item.preview){
              const link=el('a'), img=el('img');
              link.href=item.preview;link.target='_blank';link.rel='noopener noreferrer';
              img.alt=item.name;img.referrerPolicy='no-referrer';
              img.style.cssText='display:block;width:100%;max-height:420px;object-fit:contain;background:#f5f6f7;margin:10px 0';
              const cb=el('input'), label=el('label',undefined,'prod-agree');
              cb.type='checkbox';cb.disabled=true;
              img.onload=()=>{cb.disabled=false};
              img.onerror=()=>card.append(el('p','이미지를 불러오지 못했습니다. 비용 확인을 다시 눌러 주세요.','prod-warn'));
              link.append(img);card.append(link);
              if(!imagesOnly){
                label.append(cb,'이미지 확인 완료');card.append(label);
                checks.push({cb,key:item.key});
              }
              img.src=item.preview;
            }
            answer.append(card);
          }
        }
        if(imagesOnly)answer.append(el('p','선택한 이미지만 생성합니다. 나머지도 준비되면 검수 후 영상을 승인하세요.'));
        else answer.append(el('h3',(checks.length?'2. ':'')+'영상 생성 · '+model));
        const linesBox=el(imagesOnly?'details':'div');
        if(imagesOnly)linesBox.append(el('summary','영상 예상 비용 '+q.lines.reduce((n,x)=>n+x.cost,0)+' 크레딧 · 별도 승인'));
        answer.append(linesBox);
        for (const [i,line] of q.lines.entries()) {
          linesBox.append(el('p', (line.newFolder ? '폴더 생성' : '기존 폴더') + ' · ' + line.original + ' · ' + line.cost + ' 크레딧'));
          const p = plans.find(p => p.id === line.id.replace('-F-G','-G').replace(/-V[0-9]+$/,'')) || plans[i];
          for (const warning of line.warnings) if (!p.warnings.includes(warning)) answer.append(el('p', warning, 'prod-warn'));
        }
        const kind=imagesOnly?'이미지':'영상';
        const sum=el('strong',kind+' 예상 합계 '+q.total+' 크레딧');
        answer.append(sum,
          el('p','견적 유효 시간 15분 · 상한 초과 시 중단','prod-meta'));
        const budget=el('label',kind+' 최대 크레딧　'),limit=el('input');
        Object.assign(limit,{type:'number',min:String(q.total),value:String(q.total),required:true,step:'any'});
        budget.append(limit);
        const confirm=el('label',undefined,'prod-agree'), agree=el('input');
        agree.type='checkbox';confirm.append(agree,kind+' 생성 비용을 확인했습니다.');
        const approve=button(kind+' 생성 승인',async event=>{
          if(!event.isTrusted||!agree.checked||checks.some(x=>!x.cb.checked)||!limit.reportValidity()||!d.open||!answer.contains(approve))return;
          approve.disabled=check.disabled=agree.disabled=limit.disabled=true;
          for(const {cb} of [...checks,...choices])cb.disabled=true;
          for(const [f] of inputs)f.disabled=true;
          try{
            await post('approve',{ticket:q.ticket,phase:q.phase,createKeys:choices.filter(x=>x.cb.checked).map(x=>x.key),checkedImages:checks.map(x=>x.key),reviewed:true,approved:true,limit:Number(limit.value)});
            if(!d.open)return;
            if(!imagesOnly){historyPanel();return}
            answer.replaceChildren(el('strong','이미지 생성 중…'));
            while(d.open){
              const state=await post('status');
              if(state.error)throw Error(state.error);
              if(!state.busy)break;
              answer.replaceChildren(el('strong','이미지 생성 중'),el('p',state.message));
              await new Promise(resolve=>setTimeout(resolve,2500));
            }
            photos.clear();
            if(d.open)await prepare();
          }catch(err){
            answer.replaceChildren(el('p',err.message,'prod-warn'),button('진행 내역',historyPanel));
            check.disabled=false;
            for(const [f] of inputs)f.disabled=false;
          }
        },'primary');
        function update(){approve.disabled=!agree.checked||checks.some(x=>!x.cb.checked||x.cb.disabled)||(imagesOnly&&!choices.some(x=>x.cb.checked))}
        function selectImages(){
          const selected=choices.filter(x=>x.cb.checked);
          const value=Number(selected.reduce((n,x)=>n+x.cost,0).toFixed(6));
          sum.textContent='선택 '+selected.length+'개 · 이미지 예상 합계 '+value+' 크레딧';
          limit.min=limit.value=String(value);agree.checked=false;update();
        }
        for(const {cb} of choices)cb.onchange=selectImages;
        if(imagesOnly)selectImages();
        agree.onchange=update;
        for(const {cb} of checks)cb.onchange=update;
        limit.oninput=()=>{agree.checked=false;update()};
        update();
        answer.append(budget,confirm,approve);
        if(imagesOnly){
          const locked=button('영상 생성 승인',()=>{});
          locked.style.margin='6px 0 6px 8px';locked.disabled=true;locked.title='이미지 검수 후 승인할 수 있습니다.';
          answer.append(locked);
        }
        answer.scrollIntoView({block:'start'});
      } catch (err) { answer.replaceChildren(el('p', err.message, 'prod-warn')); }
      finally {
        check.disabled = false;
        for (const [f] of inputs) f.disabled = false;
      }
    }
  }


  async function retake(id,cut){
    try{review([await post('cut',{id,cut})])}
    catch(e){modal('컷 확인').append(el('p',e.message))}
  }
  async function gallery(){
    const box=modal('컷 보관함');
    box.append(el('p','영상 확인 중…'));
    try{
      const rows=(await post('gallery')).filter(x=>!x.base.includes('-45s-'));
      box.replaceChildren();
      if(!rows.length){box.append(el('p','저장된 컷이 없습니다. 영상이 완성되면 여기에 표시됩니다.'));return}
      const filters=el('div',undefined,'prod-actions'),grid=el('div',undefined,'cut-grid');
      const fields=['episode','scene','group','cut'],titles=['회차','씬','묶음','컷'];
      const selectors=titles.map(t=>{const f=el('select');f.setAttribute('aria-label',t);filters.append(f);return f});
      box.append(filters,grid);
      function draw(changed){
        let list=rows;
        selectors.forEach((f,i)=>{
          if(i>changed){
            f.replaceChildren(new Option(titles[i]+' 전체',''));
            for(const v of [...new Set(list.map(x=>x[fields[i]]))].sort((a,b)=>String(a).localeCompare(String(b),'ko',{numeric:true})))
              f.add(new Option(titles[i]+' '+v,v));
          }
          f.onchange=()=>draw(i);
          if(f.value)list=list.filter(x=>String(x[fields[i]])===f.value);
        });
        grid.replaceChildren();
        const key=x=>x.base+'-'+x.cut;
        list.sort((a,b)=>key(a).localeCompare(key(b),'ko',{numeric:true}));
        let last;
        for(const x of list){
          if(key(x)!==last){
            last=key(x);
            grid.append(el('h3',x.episode+'화 · 씬 '+x.scene+' · '+'30초'+(x.base.includes('-F-G')?' · 최대 길이':' · 기존 분할')+' · 묶음 '+x.group+' · 컷 '+x.cut));
          }
          const card=el('article'),v=el('video'),actions=el('div',undefined,'prod-actions');
          v.controls=true;v.preload='metadata';v.playsInline=true;v.src=mediaURL(x.clip);
          for(const [file,label] of [[x.original,'원본'],[x.clip,'컷 저장']]){
            const a=el('a',label);a.target='_blank';a.rel='noreferrer';a.href=mediaURL(file)+(file===x.clip?'?download=1':'');actions.append(a);
          }
          actions.append(button('이 컷 재생성',()=>retake(x.id,x.cut),'primary'));
          card.append(el('strong',(x.single?'컷 재생성':'묶음')+' V'+x.version+' · '+x.seconds+'초'),el('p',x.date,'prod-meta'),v,actions);
          grid.append(card);
        }
      }
      draw(-1);
    }catch(e){box.replaceChildren(el('p',e.message),button('다시 연결',gallery))}
  }
  for(const [sel,fn] of [['.cuts-link',gallery],['#jobs',historyPanel],['#setup',configureMac]]){
    const b=document.querySelector(sel);b.hidden=!onMac;b.onclick=fn;
  }
  const url=new URL(location.href);
  if(onMac && url.searchParams.has('take')){
    const id=url.searchParams.get('take'),cut=Number(url.searchParams.get('cut'));
    url.searchParams.delete('take');url.searchParams.delete('cut');history.replaceState(null,'',url);
    window.addEventListener('DOMContentLoaded',()=>retake(id,cut),{once:true});
  }
  const photos=new Map();
  function photo(r,scene,g){
    if(!onMac)return '';
    const category=r.locationPhoto?'location':r.category;
    if(!['location','character','prop'].includes(category))return '';
    const sceneTitle=category==='location'?(g.scene_title||scene?.title||''):'';
    const place=r.locationPhoto||sceneTitle.replace(/^S#\d+[. ·]+/i,'').replace(/\s*\/\s*(낮|밤|오전|오후|저녁|아침|해질녘|새벽|D|N)\s*$/i,'').trim();
    const label=category==='location'?'장소 사진 · '+(place||r.label):r.label;
    return JSON.stringify({category,label,sceneTitle,castKey:r.castKey,character:r.character,
      filename:r.filename,locationPhoto:r.locationPhoto,lookupTitle:category==='location'?place:''});
  }
  function displayPhoto(slot,result){
    if(!slot.isConnected)return;
    const retry=msg=>{
      const b=button('다시 조회',()=>{photos.delete(slot.dataset.photo);loadPhotos(slot.closest('details'),true)});
      slot.replaceChildren(el('span',msg),b);
    };
    slot.style.cssText='min-height:90px;height:auto;flex-wrap:wrap;gap:6px;color:#51606c';
    if(!result?.url){retry(result?.error||'연결 확인 필요');return}
    const img=el('img'),link=el('a',undefined,'ref-image');
    link.style.cssText='width:100%;height:120px;cursor:zoom-in';
    link.href=result.url;link.target='_blank';link.rel='noopener noreferrer';
    img.alt=JSON.parse(slot.dataset.photo).label;img.referrerPolicy='no-referrer';
    img.onerror=()=>retry('사진을 불러오지 못했습니다');
    link.append(img);slot.replaceChildren(link);img.src=result.url;
  }
  async function loadPhotos(details,refresh=false){
    if(!details?.open)return;
    const slots=[...details.querySelectorAll('[data-photo]')];
    if(!slots.length)return;
    const keys=[...new Set(slots.map(s=>s.dataset.photo))];
    const needed=keys.filter(k=>!(photos.get(k)?.expiry>Date.now()));
    if(needed.length){
      const request=post('photos',{items:needed.map(k=>JSON.parse(k)),refresh});
      needed.forEach((key,i)=>{
        const value=request.then(rows=>rows[i]).catch(()=>{photos.delete(key);return {error:'Mac 연결 확인'}});
        photos.set(key,{expiry:Date.now()+240000,value});
      });
    }
    for(const slot of slots){
      const key=slot.dataset.photo, entry=photos.get(key);
      slot.textContent='사진 불러오는 중…';
      entry.value.then(result=>{if(!photos.has(key)||photos.get(key)===entry)displayPhoto(slot,result)});
    }
  }
  document.addEventListener('toggle',e=>{
    if(e.target.matches('details[open]'))loadPhotos(e.target);
  },true);
  document.addEventListener('click',e=>{
    const link=e.target.closest('.reference-grid .ref-image');
    if(!link||e.metaKey||e.ctrlKey)return;
    e.preventDefault();
    const img=link.querySelector('img').cloneNode();
    img.loading='eager';img.style.cssText='width:100%;max-height:72vh;object-fit:contain';
    const box=modal(img.alt||'참조 사진');
    dialog.style.width='min(1180px,96vw)';
    const original=el('a','원본 열기 ↗');
    original.href=link.href;original.target='_blank';original.rel='noopener noreferrer';
    box.append(img,original);
  });
  globalThis.StudioDirect={review,photo,loadPhotos};
})();
