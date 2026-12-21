// Local-only review. A project's Higgsfield ids, voices and files never go to Pages.
(() => {
  'use strict';
  const title = n => n === 30 ? 'Muse Video 2.0' : 'Happy Wan';
  const labels = {character:'인물·의상',location:'장소',voice:'음성',prop:'소품',etc:'기타'};
  const files = new Map();
  const auto = r => !r.previsSheet && !r.realLocation && !r.castKey && !r.url;
  function directions(data,plans) {
    // Bind clothing to the screenplay, independent of whether a single group or the whole episode is selected.
    const scenes=data.script?.scenes||[];
    for(const p of plans) for(const r of p.refs) {
      if(r.category!=='character'||!r.character) continue;
      const context=scenes.filter(s=>s.rows?.some(x=>x.text?.includes(r.character))).map(s=>s.title).join(', ');
      r.wardrobe=globalThis.StudioCast?.wardrobe(scenes[p.scene-1],r.character)||'';
      r.background=context.slice(0,480);
    }
    return plans;
  }
  const id = (p,r) => [p.episode,r.category,r.castKey || r.character || r.assetKey || r.label,r.wardrobe||'',
    r.castSha256 || (r.character || r.category==='prop' ? r.url : (!r.url ? p.scene : r.url))].join('|');

  function panel({box, plans, post, el, button, answer}) {
    const entries = new Map(), summaries = new Map();
    for (const p of plans) for (const r of p.refs) {
      if (r.role==='video') continue;
      const key = id(p,r);
      if (!entries.has(key)) entries.set(key,{r,refs:[],scenes:new Map(),key,episode:p.episode});
      const entry = entries.get(key);
      entry.refs.push(r);
      entry.scenes.set(p.scene, p.sceneTitle || 'S#'+p.scene);
    }
    const assets = el('section', undefined, 'prod-assets');
    const items = [...entries.values()];
    const boards=items.filter(e=>e.r.previsSheet);
    const rows=items.filter(e=>!e.r.previsSheet);
    const needVoice = rows.some(({r})=>r.role==='audio' && auto(r));
    assets.append(el('h3','01　이미지·음성 레퍼런스'),el('p','등록된 인물 시트, 장소 사진, 프리비즈 구도표와 v3 음성을 먼저 사용합니다. 새 의상이 필요할 때만 의상 변경을 선택하세요. 필요한 음성이 없으면 목소리를 고르거나 파일을 첨부해 주세요.','prod-meta'));
    const native = [...new Set(plans.flatMap(p=>p.nativeSpeakers||[]))];
    assets.append(el('p','프리비즈 구도표 '+boards.length+'장 · 변경된 동선과 물건의 시작·끝 상태 포함 · 각 묶음에서 미리보기 가능','prod-meta'));
    if (native.length) assets.append(el('p','모델 기본 음성 · '+native.join(', ')+' — 한 묶음에서만 말해 별도 음성 파일이나 목소리 선택이 필요 없습니다.','prod-meta'));
    const picks=[];
    let list;
    if (needVoice) {
      const note=el('p','음성 참조가 필요한 인물의 목소리를 선택하거나 파일을 첨부하세요.','prod-warn');
      list=button('힉스필드 목소리 불러오기',async()=>{
        list.disabled=true;
        try{
          const {voices} = await post('voices');
          if (!voices.length) throw Error('사용 가능한 음성이 없습니다. 직접 음성 파일을 첨부하세요.');
          for (const {select,key} of picks) {
            const current = select.value;
            select.replaceChildren(new Option('목소리 선택',''));
            for (const v of voices) select.append(new Option(v.name+' · '+(v.voice_type==='element'?'내 음성':'기본'), JSON.stringify(v)));
            select.value = current;
            if (select.selectedIndex<0) select.selectedIndex=0;
          }
          note.textContent='선택한 음색으로 Seed Audio가 한국어 참조 음성을 만듭니다.';
          note.className='prod-meta';
          answer.replaceChildren();
        } catch(err){ note.textContent=err.message; }
        finally{ list.disabled=false; }
      });
      assets.append(note,list);
    }
    for (const type of ['character','location','prop','etc','voice']) {
      const group=rows.filter(e=>e.r.category===type);
      if (!group.length) continue;
      const details=el('details');
      const summary=el('summary');
      summaries.set(type,summary);
      details.append(summary);
      if(type==='prop')details.append(el('p','Nano Banana 3 · 1K · 1:1 · 물건 하나의 전체 형태와 재질을 보여 주세요. 인물, 손, 로고, 장소 배경은 제외합니다. 대본에 필요한 글씨와 사진 속 인물만 허용합니다.','prod-meta'));
      function updateCount(){
        const count=group.filter(e=>!files.has(e.key) && (auto(e.r)||e.change?.checked||
          (!e.change && e.text?.value.trim()))).length;
        summary.textContent=labels[type]+' '+group.length+'개 · '+(count?'견적에서 생성 여부 확인 '+count+'개':'기존 자료 사용');
      }
      if((type==='voice'&&needVoice)||type==='location'||group.some(e=>e.r.wardrobe)) details.open=true;
      for (const entry of group) {
        const {r,key,scenes}=entry;
        const row=el('div',undefined,'asset-row');
        const caption=r.castKey||r.character||r.label;
        const name = el('strong', caption);
        const tag = el('small', '', 'asset-mode');
        row.append(name,tag,el('p',[...scenes.keys()].map(n=>'S#'+n).join(' · '),'prod-meta'));
        if(type==='character' && r.castKey){
          const view=el('button','캐릭터시트 보기');
          view.type='button';
          view.dataset.castPreview=r.castKey;
          row.append(view);
          if(r.wardrobe)row.append(el('p','이 씬의 대본 · '+r.wardrobe,'prod-meta'));
          const label=el('label',undefined,'cast-change');
          const change=el('input');
          change.type='checkbox';
          entry.change=change;
          label.append(change,document.createTextNode('이 인물의 의상 변경 시트 생성'));
          row.append(label);
        }
        if(type==='voice' && r.url){
          const player=el('audio');
          player.preload='none';
          player.controls=true;
          player.src=r.url;
          player.setAttribute('aria-label',caption+' v3 미리 듣기');
          row.append(player);
          entry.player=player;
        }
        if (r.realLocation) {
          if(r.lookupTitle)row.append(el('p','Assets › 2. Locations에서 ‘'+r.lookupTitle+'’와 이름이 같은 사진을 찾습니다. 다른 이름이라면 직접 첨부해 주세요.','prod-meta'));
          if(r.url||r.locationPhoto)row.append(button('장소 사진 보기', async()=>{
            if(row.querySelector('img')){row.querySelector('img').remove();return;}
            try {
              const img=new Image();img.alt=caption;img.referrerPolicy='no-referrer';
              img.style.cssText='width:100%;max-height:300px;object-fit:contain';
              img.src=r.url||(await post('location',{name:r.locationPhoto})).url;
              row.append(img);
            } catch(e){answer.replaceChildren(el('p',e.message,'prod-warn'));}
          }));
        } else if (type!=='voice') {
          const text=el('textarea');
          text.rows=2;
          text.maxLength=1500;
          text.placeholder=type==='character'?'회차 의상과 외형 지시':'추가 지시를 입력하면 새 이미지 생성';
          text.setAttribute('aria-label',caption+' 연출 지시');
          entry.text=text;
          if (type==='character') {
            text.value = r.castKey ? r.wardrobe : ('이번 회차의 배경은 '+(r.background||[...scenes.values()].join(', '))+
              '. 대본의 의상을 따르세요. 명시가 없으면 계절과 장소에 맞는 자연스러운 일상복 한 벌을 유지하세요. '+r.wardrobe).slice(0,1400);
          } else if (type==='prop') {
            text.value=r.url?'':r.label;
            text.placeholder='소품 한 개의 모양, 색, 재질, 필수 표기';
          } else if (!r.url) {
            const first=plans.find(p=>entry.refs.some(x=>p.refs.includes(x)));
            text.value=(r.label+' · '+[...scenes.values()][0]+
              (/스타트|첫 화면/.test(r.label)?'\n'+(first?.prompt.match(/(?:FIRST FRAME[^\n]*|첫 화면 인물|공간 배치)[\s\S]{1,550}/)?.[0]||''):'')).slice(0,1400);
          }
          try { text.value=localStorage.getItem('asset-brief:'+key)??text.value; } catch {}
          row.append(text);
        } else if (auto(r)) {
          const select=el('select');
          select.setAttribute('aria-label',caption+' 목소리');
          select.append(new Option('먼저 목소리 불러오기',''));
          picks.push({select,key});
          entry.select=select;
          row.append(select);
        }
        const file=el('input');
        file.type='file';
        file.setAttribute('aria-label',caption+' 자료 직접 첨부');
        file.accept=type==='voice'?'.wav,.mp3,.m4a':'.png,.jpg,.jpeg,.webp';
        entry.file=file;
        const sync=()=>{
          const f=files.get(key);
          clear.hidden=!f;
          tag.textContent=f?'첨부 · '+f.name:r.realLocation?(r.url?'등록 사진':r.locationPhoto?'힉스필드 사진':'파일명 자동 조회'):
            entry.select?'Seed Audio':r.castKey && !entry.change?.checked?'공통 원본 · '+r.filename:
            auto(r)||entry.change?.checked||entry.text?.value.trim()?(type==='prop'?'Nano Banana 3 · 1K · 1:1':'Seedream 5.5 · 1K'):'기존 파일';
          if(entry.player){
            entry.player.hidden=!!f;
            if(f)entry.player.pause();
          }
          if(entry.change){
            entry.change.disabled=!!f;
            entry.text.hidden=!!f||!entry.change.checked;
            entry.text.required=!entry.text.hidden;
          }
          if(entry.text)entry.text.disabled=!!f;
          if(entry.select)entry.select.disabled=!!f;
          updateCount();
          answer.replaceChildren();
        };
        if(entry.change)entry.change.onchange=sync;
        if(entry.text)entry.text.oninput=()=>{
          try { localStorage.setItem('asset-brief:'+key,entry.text.value); } catch {}
          sync();
        };
        if(entry.select)entry.select.onchange=sync;
        file.onchange=()=>{
          if (file.files[0]) files.set(key,file.files[0]); else files.delete(key);
          sync();
        };
        row.append(file);
        const clear = button('첨부 해제',()=>{file.value='';files.delete(key);sync();});
        row.append(clear);
        sync();
        details.append(row);
      }
      assets.append(details);
    }
    box.append(assets,el('h3','02　영상 제작 계획'),el('p','같은 씬의 직전 검수본과 누적 이미지, 이번 묶음에서 말하는 주요 인물과 반복 단역의 음성만 연결합니다. 레퍼런스를 검토하고 영상을 별도로 승인해야 영상 생성을 시작합니다.','prod-meta'));
    return {
      quoted(assets) {
        for(const [type,summary] of summaries) {
          const rows=assets.filter(a=>a.category===type);
          if(!rows.length)continue;
          const made=rows.filter(a=>a.action==='생성').length;
          summary.textContent=labels[type]+' '+rows.length+'개 · 기존 자료 '+(rows.length-made)+'개 · 생성 '+made+'개';
        }
      },
      lock(locked) { for (const input of assets.querySelectorAll('input,textarea,select,button')) {
        if (locked) {input.dataset.before=String(input.disabled);input.disabled=true;}
        else input.disabled=input.dataset.before==='true';
      }},
      async apply(stillOpen=()=>true){
        for (const {key,change,text,r} of rows) if(change?.checked&&!files.has(key)&&!text.value.trim())
          throw Error(r.castKey+' 의상 변경 내용을 입력하거나 변경 선택을 해제하세요.');
        let completed=0;
        for(const {r,refs} of boards) {
          if(!stillOpen())throw Error('검토가 종료되었습니다.');
          answer.replaceChildren(el('p','프리비즈 구도표를 준비하고 있습니다. '+(++completed)+' / '+boards.length));
          const file=await StudioStaging.fileFor(r);
          if(!stillOpen())throw Error('검토가 종료되었습니다.');
          const {attachment}=await post('attachment',{},file);
          if(!attachment)throw Error('구도표 첨부가 완료되지 않았습니다.');
          for(const ref of refs)ref.attachment=attachment;
        }
        answer.replaceChildren(el('p','장소 사진과 자료, 폴더, 비용을 확인하고 있습니다…'));
        for (const {r,key,select} of rows) if(select&&!files.has(key)&&!select.value)
          throw Error((r.character||r.label)+' 목소리를 선택하거나 음성을 첨부하세요.');
        for(const {refs,key,select,text,change} of rows){
          const f=files.get(key);
          const token=f?(await post('attachment',{},f)).attachment:null;
          for (const ref of refs){
            delete ref.voice;delete ref.attachment;delete ref.brief;delete ref.regenerate;
            if (token) ref.attachment=token;
            else if (select) ref.voice=JSON.parse(select.value);
            else if (text && (!change||change.checked)){
              ref.brief=text.value.trim();
              if(change?.checked)ref.regenerate=true;
            }
          }
        }
      }
    };
  }
  // Use the file bound to this review, including any corrected or newly
  // created image. A catalog thumbnail cannot stand in for this file.
  function reviewFiles({box, review, post, el, button, onReady}) {
    const owner = box.closest('dialog');
    const active = () => owner.open && box.isConnected;
    const urls = new Set();
    const assets = review.assets;
    const queue = [];
    let viewer;
    owner.addEventListener('close', () => {
      viewer?.close();
      box.querySelectorAll('audio').forEach(a=>a.pause());
      for (const url of urls) URL.revokeObjectURL(url);
    }, {once:true});

    function enlarge(src, label) {
      const d = el('dialog',undefined,'reference-viewer');
      viewer = d;
      const bar = el('div', undefined, 'dialog-head');
      const photo = el('img');
      photo.alt = label;
      photo.src = src;
      const frame = el('div',undefined,'reference-frame');
      frame.append(photo);
      const zoom = button('원본 크기', () => {
        const full = frame.classList.toggle('original-size');
        zoom.textContent = full ? '화면에 맞추기' : '원본 크기';
      });
      bar.append(el('strong',label),zoom,button('닫기',()=>d.close()));
      d.setAttribute('aria-label',label+' 확대');
      d.append(bar,frame);
      document.body.append(d);
      d.onclose=()=>d.remove();
      d.showModal();
    }

    const types = {...labels,previs:'프리비즈 구도표',video:'연결 영상'};
    const byType = new Map();
    for (const file of assets) {
      const type = file.kind==='video' ? 'video' : file.kind==='audio' ? 'voice'
        : ['board','previs','previsSheet'].includes(file.category) ? 'previs'
        : ['character','prop','location'].includes(file.category) ? file.category : 'etc';
      if (!byType.has(type)) byType.set(type,[]);
      byType.get(type).push(file);
    }
    const groupName = id => {
      const match=/-S(\d+)-(?:30|45)s-G(\d+)$/.exec(id);
      return match ? 'S#'+Number(match[1])+' 묶음 '+Number(match[2]) : id;
    };
    const count=el('p',undefined,'prod-meta');
    count.setAttribute('role','status');
    box.append(count);
    let ready=0, failed=0;
    const update=()=>{
      count.textContent='이미지·음성 '+ready+' / '+queue.length+'개 확인 가능'+
        (failed?' · '+failed+'개 불러오기 실패. 해당 자료를 다시 불러와 주세요.':'');
      count.className=failed?'prod-warn':'prod-meta';
      onReady(ready === queue.length);
    };
    for (const type of ['character','location','prop','previs','etc','voice','video']) {
      const items=byType.get(type);
      if (!items) continue;
      const grid=el('div',undefined,'reference-grid-review');
      box.append(el('h3',types[type]+' · '+items.length+'개'),grid);
      for(const file of items){
        const card=el('article',undefined,'reference-card');
        card.dataset.kind=file.kind;
        const preview=el('div',undefined,'reference-media');
        const label=file.label || types[type];
        const text=el('div',undefined,'reference-caption');
        text.append(el('strong',label),el('p',(file.groups||[]).map(groupName).join(' · '),'prod-meta'));
        card.append(preview,text);
        grid.append(card);
        if(file.kind==='video'){
          preview.append(el('span','직전 검수본 연결','prod-meta'));
          continue;
        }
        preview.textContent='불러오는 중…';
        async function load(){
          if (!active()) return;
          preview.textContent='불러오는 중…';
          let url;
          try {
            const {content,mime}=await post('reference',{id:review.id,key:file.key});
            if(!active())return;
            const image=file.kind==='image';
            if(!content || !(image ? /^image\/(png|jpeg|webp|avif|gif)$/i : /^audio\/[\w.+-]+$/i).test(mime)) {
              throw Error('미리 볼 수 없는 파일입니다.');
            }
            const bytes=Uint8Array.from(atob(content),s=>s.charCodeAt(0));
            url=URL.createObjectURL(new Blob([bytes],{type:mime}));
            urls.add(url);
            const media=el(image?'img':'audio');
            if (image) media.alt=label;
            else {
              media.controls=true;
              media.preload='metadata';
              media.setAttribute('aria-label',label+' 듣기');
              media.onplay=()=>box.querySelectorAll('audio').forEach(a=>{if(a!==media)a.pause();});
            }
            await new Promise((resolve,reject)=>{
              const timer=setTimeout(()=>reject(Error('불러오기 시간이 초과되었습니다.')),30000);
              media[image?'onload':'onloadedmetadata']=()=>{clearTimeout(timer);resolve();};
              media.onerror=()=>{clearTimeout(timer);reject(Error('파일을 열 수 없습니다.'));};
              media.src=url;
            });
            if(!active())return;
            if(image){
              const open=button('',()=>enlarge(url,label),'reference-expand');
              open.setAttribute('aria-label',label+' 확대');
              open.append(media,el('span','확대'));
              preview.replaceChildren(open);
            }else preview.replaceChildren(media);
            ready++;
          }catch(err){
            if(url){URL.revokeObjectURL(url);urls.delete(url);}
            if(!active())return;
            failed++;
            preview.replaceChildren(el('span',err.message,'prod-warn'),button('다시 불러오기',()=>{
              failed--;update();void load();
            },'reference-retry'));
          }
          update();
        }
        queue.push(load);
      }
    }
    update();
    let next=0;
    async function worker(){
      while(active() && next<queue.length)await queue[next++]();
    }
    for(let n=0;n<Math.min(3,queue.length);n++)void worker();
  }
  globalThis.StudioAssets = {title,panel,directions,reviewFiles};
})();
