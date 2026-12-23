/* Shots and their takes. All identifiers come from the local ledger. */
(() => {
  'use strict';

  const $ = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = 'sf-' + cls;
    if (value != null) n.textContent = value;
    return n;
  };
  function button(label, action, cls) {
    const b = $('button', cls, label);
    b.type = 'button';
    b.onclick = action;
    return b;
  }
  function check(label, action) {
    const c = $('input');
    c.type = 'checkbox';
    c.setAttribute('aria-label', label);
    c.onchange = () => action(c.checked);
    return c;
  }
  const clock = seconds => Number(seconds || 0).toFixed(2);
  const credits = n => Number(n).toLocaleString('ko-KR', {maximumFractionDigits:6}) + ' 크레딧';
  const shotKey = (v, num) => v.id + '/' + v.job + '/' + num;
  const sceneId = (episode, scene) => 'E' + episode + '-S' + String(scene).padStart(2,'0');
  const active = p => ['working','waiting'].includes(p.status);
  const statuses = {waiting:'준비 중', working:'제작 중', done:'완료', failed:'제작 실패', rejected:'생성 거절'};
  const roleNames = {previous:'앞 샷 끝', next:'뒤 샷 시작', first:'이 샷 시작', last:'이 샷 끝'};
  const ms = t => Math.round(t * 1000) / 1000;

  // Boundary overrides belong to one exact source job, never just a scene number.
  const boundaryKey = v => 'studio-shot-boundaries:2:' + v.id + ':' + v.job;
  const valid = cuts => cuts.every(({start,end},i) =>
    Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end-start >= .05 &&
    (!i || cuts[i-1].end <= start + .00001));
  function hydrate(v,limit) {
    if(v.legacy)return {...v,raw:[],shots:[]};
    const raw = v.shots.map(s => ({num:s.num,planNum:s.planNum,start:ms(s.start),end:ms(s.end)}));
    let cuts = raw;
    try {
      const saved = JSON.parse(localStorage.getItem(boundaryKey(v)) ??
        (limit===30 ? localStorage.getItem('studio-shot-boundaries:1:' + v.job) : null));
      if (saved?.source === JSON.stringify(raw) && saved.cuts.length === raw.length &&
          saved.cuts.every((s,i)=>s.num===raw[i].num) && valid(saved.cuts)) cuts=saved.cuts;
    } catch { /* Local storage may be disabled. */ }
    return {...v,raw,shots:cuts};
  }

  let current;
  const sessions = new Map();
  const pending = new Set();
  function hide() {
    current?.dispose();
    current=null;
  }
  function render({panel,episode,scope,data,post,state,limit=30}) {
    const model = limit===45 ? 'happy_wan' : limit===30 ? 'muse_video_2_0' : null;
    const key = episode + '/' + limit;
    if (current?.same(panel,key,scope)) {
      current.refresh(state);
      return;
    }
    hide();
    if(!model){panel.textContent='영상 모델을 다시 선택하세요.';return;}
    const belongs = id => id?.startsWith('E'+episode+'-S') && id.includes('-'+limit+'s-G');
    function verify(response) {
      if(response?.limit!==limit || response.model!==model)
        throw Error('선택한 모델과 연결 정보가 다릅니다. 제작 서버를 업데이트해 주세요.');
    }
    const names = new Map((data?.items||[]).map(o=>[o.id,o]));
    const byNumber = new Map((data?.items||[]).filter(o=>o.leaf).map(o=>[o.parent+'/'+o.number,o]));
    const session = sessions.get(key) || {selection:new Map(),boundaries:new Map(),stills:new Map()};
    sessions.set(key,session);
    const selected = session.selection;
    let videos=[],pickups=[],picks=[],films=[],old=[],entries=new Map(),drawn='';
    let on=null, closed=false, busy=!!state?.busy, loading=false, listReady=false, sending=pending.has(key);
    let playSerial=0, quoteSerial=0, timer, quoteTimer, expiry, quote, lastHistory;
    let waitingUntil=0, queuedRefresh=false, retryQuote, exporting=false;
    const files=new Map(), wanted=[], itemNames=new Map();
    let drawing=0;
    const root=$('div','studio'), status=$('div','alert'), toolbar=$('div','toolbar'), summary=$('span','counter');
    const body=$('div','body'), left=$('div','player'), list=$('div','list');
    const player=$('video','video'), mediaState=$('div','media-state'), stage=$('div','stage');
    const caption=$('strong','caption'), transport=$('div','transport'), time=$('span','clock'), download=$('a','download','파일 저장');
    const editor=$('div','editor'), detail=$('div','selection'), basket=$('div','basket'), cost=$('strong','cost');
    const prompts=$('div','drafts'), ask=$('div','quote-status'), outcome=$('div','outcome');
    const originals=$('details','originals'), empty=$('div','empty');
    const submit=button('새로 뽑기',start,'submit');
    const quantity=$('strong','quantity'), wipe=button('선택 해제',()=>{selected.clear();selectionChanged();},'link');
    const adjust=button('길이 조정',()=>edit(on),'adjust');
    const locate=button('다시 불러오기',()=>load(),'retry');
    const joined=button('고른 샷 이어 보기',()=>play(inCut([...entries.values()])),'join');
    const save=button('고른 샷 내보내기',exportShots,'export');
    const whole=check('지금 쓰는 샷 모두 새로 뽑기 선택',checked=>{
      for (const e of entries.values())for(const c of e.checks)if(c.take.src===e.pick?.src)toggle(c.take,checked);
      selectionChanged();
    });
    player.controls=true;
    player.playsInline=true;
    player.preload='auto';
    for(const n of [mediaState,status,ask,outcome])n.setAttribute('role','status');
    const allLabel=$('label','all');
    allLabel.append(whole,'모두 새로 뽑기');
    stage.append(player,mediaState);
    transport.append(button('−1 프레임',()=>nudge(-1),'nudge'),time,button('+1 프레임',()=>nudge(1),'nudge'),adjust,download);
    basket.append(quantity,wipe,cost,submit);
    detail.append(basket,ask,prompts);
    left.append(stage,caption,transport,editor,detail,outcome);
    body.append(left,list);
    toolbar.append(allLabel,summary,joined,save);
    root.append(status,empty,toolbar,body,originals);
    panel.replaceChildren(root);
    editor.hidden=true;
    showMessage('영상의 샷 구간을 확인하고 있습니다…');
    current={
      afterSubmit(submittedKey){
        if(submittedKey===key){sending=false;load();}
        else enable();
      },
      same:(p,k,s)=>p===panel&&k===key&&s===scope,
      dispose(){
        closed=true;
        playSerial++;
        clearTimeout(timer); clearTimeout(quoteTimer); clearTimeout(expiry);
        player.pause(); player.removeAttribute('src'); player.load();
        for(const f of files.values())f.then(url=>URL.revokeObjectURL(url),()=>{});
      },
      refresh(s){
        if (!s || closed) return;
        const before=busy;
        busy=!!s.busy;
        if(before&&!busy&&!quote&&selected.size&&!sending)retryQuote?.();
        const history=JSON.stringify((s.history||[]).filter(v=>belongs(v.id)).map(v=>[v.job,v.stage]));
        if ((!busy && before) || (lastHistory!==undefined && lastHistory!==history) || (!listReady && !loading)) load();
        lastHistory=history;
        enable();
      }
    };
    load();
    current.refresh(state);

    function showMessage(msg,retry=false){
      empty.hidden=false;
      toolbar.hidden=body.hidden=originals.hidden=true;
      empty.replaceChildren($('strong',null,msg));
      if(retry) empty.append(locate);
    }
    function sceneTitle(scene){
      const info=names.get(sceneId(episode,scene));
      const name=(info?.short_title||info?.title||'').replace(/^S#\d+\s*[.·]?\s*/,'');
      return ['S#'+scene,name].filter(Boolean).join(' · ');
    }
    function schedule() {
      clearTimeout(timer);
      if(!closed && (pickups.some(active) || Date.now()<waitingUntil || busy)) timer=setTimeout(load,5000);
    }
    async function load(){
      if(closed)return;
      if(loading){queuedRefresh=true;return;}
      clearTimeout(timer);
      loading=true;
      try {
        const result=await post('pickupList',{episode,limit});
        if(closed)return;
        verify(result);
        if(!Array.isArray(result.videos)||!Array.isArray(result.pickups))throw Error('영상 목록을 읽을 수 없습니다.');
        if(result.videos.some(v=>!belongs(v.id)) || result.pickups.some(p=>!belongs(p.source)||!belongs(p.id)))
          throw Error('다른 회차 또는 모델의 영상이 포함되어 목록을 다시 확인해야 합니다.');
        pickups=result.pickups;
        picks=result.picks||[];
        videos=result.videos.map(v=>{
          const legacy=limit===45 && (v.legacy || !v.id.includes('-V2-45s-G'));
          const film=hydrate({film:v.id,version:1,...v,legacy},limit);
          if(!legacy&&session.boundaries.has(boundaryKey(v))) film.shots=session.boundaries.get(boundaryKey(v));
          return film;
        }).sort((a,b)=>a.scene-b.scene||a.group-b.group);
        status.replaceChildren();
        listReady=true;
        const oldSelection=selected.size;
        for(const [k,s] of selected){
          const v=videos.find(x=>x.job===s.job && x.id===s.id);
          if(!v || s.num&&!v.shots.some(c=>c.num===s.num) || taken(v,s.num))selected.delete(k);
        }
        const inScope=videos.filter(v=>!scope||scope===sceneId(episode,v.scene));
        films=inScope.filter(v=>!v.legacy);
        old=inScope.filter(v=>v.legacy);
        if(!inScope.length){
          playSerial++; player.pause(); on=null; drawn='';
          showMessage(scope?'이 씬은 아직 생성된 영상이 없습니다.':'아직 생성된 영상이 없습니다.',true);
          return;
        }
        empty.hidden=true;
        toolbar.hidden=!films.length;
        body.hidden=originals.hidden=false;
        const shape=JSON.stringify([films.map(v=>[v.job,v.shots]),old.map(v=>v.job),pickups,picks]);
        if(shape!==drawn){drawn=shape;draw();}
        if(!on)cue();
        if(oldSelection!==selected.size||selected.size&&!prompts.childElementCount)selectionChanged();
        else syncSelection();
      }catch(e){
        if(closed)return;
        listReady=false;
        if(!videos.length)showMessage(e.message||'제작실 연결을 확인해 주세요.',true);
        else status.replaceChildren($('span',null,e.message),locate);
      }finally{
        loading=false;
        enable();
        if(queuedRefresh){queuedRefresh=false;load();}
        else schedule();
      }
    }

    // One entry per scripted shot, holding that shot from every version of the scene and its later takes.
    function draw(){
      entries=new Map();
      itemNames.clear();
      list.replaceChildren();
      for(const scene of new Set(films.map(v=>v.scene))){
        const mine=films.filter(v=>v.scene===scene), groups=[...new Set(mine.map(v=>v.film))];
        const slots=[];
        for(const film of groups){
          const versions=mine.filter(v=>v.film===film).sort((a,b)=>a.version-b.version);
          for(const n of [...new Set(versions.flatMap(v=>v.shots.map(s=>s.planNum)))].sort((a,b)=>a-b)){
            const e={key:film+'/'+n,film,n,versions,scene};
            e.name='S#'+scene+(groups.length>1?' · 영상 '+versions[0].group:'')+' · 샷 '+n;
            e.takes=versions.flatMap(v=>{
              const shot=v.shots.find(s=>s.planNum===n), title=v.version+'차';
              if(!shot)return [];
              itemNames.set(shotKey(v,shot.num),e.name+' · '+title);
              return [{id:v.id,job:v.job,label:title,src:v,shot,from:shot.start,to:shot.end,ready:true},
                ...pickups.filter(p=>p.source===v.id&&p.num===shot.num).map((p,i)=>({id:p.id,job:p.job,label:title+' · 테이크 '+(i+2),
                  p,src:v,shot,ready:p.status==='done',from:0,to:Math.max(.05,(p.end-p.start)||0)}))];
            });
            const saved=e.saved=picks.find(p=>p.film===film&&p.shot===n);
            const chosen=saved&&e.takes.find(t=>t.ready&&t.id===(saved.take||saved.source));
            if(chosen?.p){chosen.from=saved.start;chosen.to=saved.end;}
            // An empty source means the chosen version has no separate shot here.
            e.pick=saved&&!saved.source?null:chosen||e.takes.find(t=>t.src.version===1&&!t.p)||null;
            entries.set(e.key,e);
            slots.push(e);
          }
        }
        list.append(sceneHead(scene,mine,slots),...slots.map(row));
      }
      if(!entries.size)list.append($('p','notice','나눌 수 있는 샷이 없습니다. 아래 원본 전체 영상에서 확인하세요.'));
      originals.hidden=!films.length&&!old.length;
      originals.replaceChildren($('summary',null,'자르지 않은 전체 영상'),...[...films,...old].map(v=>
        button((v.legacy?'이전 방식 · ':'')+sceneTitle(v.scene)+' · 영상 '+v.group+(v.legacy?'':' · '+v.version+'차'),()=>{
          playWhole(v);stage.scrollIntoView({block:'nearest'});
        },'tiny')));
      if(on?.entry){                      // Keep the player on the same take after a refresh.
        const e=entries.get(on.entry.key), t=e?.takes.find(t=>t.id===on.take.id);
        on=t?{entry:e,take:t}:null;
      }
      const changed=[...entries.values()].filter(e=>e.pick&&(e.pick.p||e.pick.src.version>1)).length;
      summary.textContent='샷 '+entries.size+'개'+(changed?' · 바꾼 샷 '+changed+'개':'');
      mark();
    }
    function sceneHead(scene,mine,slots){
      const box=$('div','scene-head'), line=$('div','shot-head'), firsts=mine.filter(v=>v.version===1);
      const again=button('씬 다시 뽑기',()=>{
        for(const v of firsts)if(!taken(v,0))selected.set(shotKey(v,0),{id:v.id,job:v.job,num:0});
        selectionChanged();
        detail.scrollIntoView({block:'nearest'});
      },'tiny');
      again.setAttribute('aria-label','S#'+scene+' 씬 다시 뽑기');
      again.disabled=!firsts.some(v=>!taken(v,0));
      line.append($('h3','scene',sceneTitle(scene)),again);
      box.append(line);
      for(const v of firsts)itemNames.set(shotKey(v,0),'S#'+scene+(firsts.length>1?' · 영상 '+v.group:'')+' · 전체');
      const waiting=pickups.filter(p=>p.num===0&&p.status!=='done'&&firsts.some(v=>v.id===p.source));
      const numbers=[...new Set(mine.map(v=>v.version))].sort((a,b)=>a-b);
      if(numbers.length<2&&!waiting.length)return box;
      const strip=$('div','takes');
      for(const n of numbers){
        const chain=slots.flatMap(e=>e.takes.filter(t=>!t.p&&t.src.version===n).map(take=>({entry:e,take})));
        if(!chain.length)continue;
        const card=$('div','take'), view=button('',()=>play(chain),'still');
        view.setAttribute('aria-label','S#'+scene+' · '+n+'차 전체 재생');
        still(view,chain[0].take);
        const films=new Set(chain.map(c=>c.entry.film)), own=slots.filter(e=>films.has(e.film));
        const all=own.every(e=>chain.some(c=>c.entry===e&&c.take===e.pick)||!e.pick&&!chain.some(c=>c.entry===e));
        const use=button(all?n+'차 사용 중':n+'차로 모두 쓰기',()=>choose(own.map(e=>{
          const t=chain.find(c=>c.entry===e)?.take;
          return t?piece(e,t):{film:e.film,shot:e.n,id:''};
        })),'tiny');
        use.setAttribute('aria-label','S#'+scene+' · '+use.textContent);
        use.disabled=all;
        card.classList.toggle('sf-used',all);
        card.append(view,use);
        strip.append(card);
      }
      for(const p of waiting)strip.append(waitingCard(p,p.id.split('-ALT').at(-1)+'차 전체'));
      box.append(strip);
      return box;
    }
    function waitingCard(p,label){
      const card=$('div','take');
      card.append($('span','badge',statuses[p.status]||'상태 확인 중'),$('span',null,label));
      if(p.status==='failed'){
        card.append($('span','error',p.error||'제작 결과를 확인해 주세요.'));
        if(p.job)card.append(button('다시 가져오기',async b=>{
          b.currentTarget.disabled=true;
          try{await file(p);}catch(x){status.textContent=x.message;}
          load();
        },'tiny'));
      }
      return card;
    }
    function row(e){
      const box=$('div','row'), headline=$('div','shot-head'), strip=$('div','takes');
      const info=byNumber.get(sceneId(episode,e.scene)+'/'+e.n);
      e.row=box;
      e.checks=[];
      const label=$('div','shot-name');
      label.append($('strong',null,'샷 '+e.n),$('span','range',e.pick?(e.pick.to-e.pick.from).toFixed(1)+'초':'쓰지 않음'));
      const near=button('앞뒤와 이어 보기',()=>{
        const all=[...entries.values()].filter(x=>x.scene===e.scene&&(x.pick||x===e)), i=all.indexOf(e);
        play(inCut(all.slice(Math.max(0,i-1),i+2)));
      },'tiny');
      near.setAttribute('aria-label',e.name+' 앞뒤와 이어 보기');
      headline.append(label,near);
      if(info?.framing||info?.title)headline.append($('p','framing',info.framing||info.title));
      e.cards=[];
      for(const v of e.versions){
        const mine=e.takes.filter(t=>t.src===v);
        if(!mine.length){
          const card=$('div','take');
          card.append($('span','range',v.version+'차에는 이 샷이 따로 나뉘지 않았습니다.'));
          strip.append(card);
        }
        for(const t of mine){
          const name=e.name+' · '+t.label;
          const card=t.ready?$('div','take'):waitingCard(t.p,t.label);
          if(t.ready){
            const view=button('',()=>play([{entry:e,take:t}]),'still');
            view.setAttribute('aria-label',name+' 재생');
            still(view,t);
            const use=$('label','use'), radio=$('input');
            Object.assign(radio,{type:'radio',name:'sf-'+e.key,checked:t===e.pick});
            radio.setAttribute('aria-label',name+' 사용');
            radio.onchange=()=>choose([piece(e,t)]);
            use.append(radio,t.label);
            card.append(view,use);
            card.classList.toggle('sf-used',t===e.pick);
          }
          if(!t.p){                       // New takes are made from a version, so each version has its own box.
            const again=$('label','use'), box=check(name+' 새로 뽑기 선택',checked=>{toggle(t,checked);selectionChanged();});
            again.append(box,'새로 뽑기');
            card.append(again);
            e.checks.push({box,take:t,card});
          }
          strip.append(card);
          e.cards.push({card,take:t});
        }
      }
      box.append(headline,strip);
      return box;
    }
    function piece(e,t){
      return {film:e.film,shot:e.n,id:t.src.id,job:t.src.job,num:t.shot.num,take:t.p?t.id:'',start:t.from,end:t.to};
    }
    function inCut(list){return list.filter(e=>e.pick).map(e=>({entry:e,take:e.pick}));}
    async function choose(items){
      try{
        const result=await post('pickupPick',{episode,limit,items});
        if(closed)return;
        picks=result.picks;
        status.replaceChildren();
        // A neighbour waiting for a quote must start from the newly chosen take.
        if(selected.size)selectionChanged();
      }catch(x){
        if(closed)return;
        status.replaceChildren($('span','error',x.message));
      }
      drawn='';
      await load();
    }

    // Pictures are asked for a few at a time, so a long list does not hold up playback.
    function still(view,t){
      const at=ms((t.from+t.to)/2), id=t.id+'/'+t.job+'/'+at.toFixed(2);
      const put=src=>{const img=$('img');img.src=src;img.alt='';view.prepend(img);};
      if(session.stills.has(id)){put(session.stills.get(id));return;}
      wanted.push(async()=>{
        if(!view.isConnected)return;
        const {image}=await post('pickupStill',{id:t.id,job:t.job,limit,at});
        if(typeof image!=='string'||!image.startsWith('data:image/jpeg;base64,'))return;
        session.stills.set(id,image);
        put(image);
      });
      setTimeout(pump);
    }
    function pump(){
      while(!closed&&drawing<3&&wanted.length){
        drawing++;
        wanted.shift()().catch(()=>{}).finally(()=>{drawing--;pump();});
      }
    }

    function file(t){
      const id=t.id+'/'+t.job;
      let f=files.get(id);
      if(!f){
        f=post('pickupVideo',{id:t.id,job:t.job,limit}).then(blob=>URL.createObjectURL(blob));
        f.catch(()=>files.delete(id));
      }
      files.delete(id);files.set(id,f);
      if(files.size>12){                  // Originals are about 30 MB each.
        const [oldest,url]=files.entries().next().value;
        files.delete(oldest);
        url.then(u=>{if(player.src!==u)URL.revokeObjectURL(u);},()=>{});
      }
      return f;
    }
    async function open(t,serial){
      mediaState.hidden=false;
      mediaState.textContent='영상 불러오는 중…';
      const url=await file(t);
      if(serial!==playSerial||closed)return false;
      if(player.src!==url){
        await new Promise((ok,bad)=>{
          player.onloadeddata=ok;
          player.onerror=()=>bad(Error('브라우저 재생이 어렵습니다. 파일을 저장해 확인하세요.'));
          player.src=url;
        });
        if(serial!==playSerial||closed)return false;
      }
      mediaState.hidden=true;
      download.href=url;
      download.download=t.id+'.mp4';
      return true;
    }
    function seek(at,serial){
      return new Promise(ok=>{
        const done=()=>{player.removeEventListener('seeked',done);ok(serial===playSerial&&!closed);};
        if(Math.abs(player.currentTime-at)<.001&&!player.seeking){ok(serial===playSerial&&!closed);return;}
        player.addEventListener('seeked',done);
        player.currentTime=at;
      });
    }
    function reach(to,serial){
      return new Promise(ok=>{
        (function look(){
          if(serial!==playSerial||closed)return ok(false);
          if(player.currentTime>=to-.02||player.ended)return ok(true);
          requestAnimationFrame(look);
        })();
      });
    }
    async function play(chain,still=false){
      const serial=++playSerial;
      editor.hidden=true;
      if(!still){player.pause();stage.scrollIntoView({block:'nearest'});}
      try{
        for(let i=0;i<chain.length;i++){
          const {entry:e,take:t}=chain[i], before=chain[i-1]?.take;
          const flowing=before&&before.job===t.job&&Math.abs(before.to-t.from)<.01;
          if(!flowing)player.pause();
          if(chain[i+1]&&!still)file(chain[i+1].take).catch(()=>{});
          if(!await open(t,serial))return;
          on={entry:e,take:t};
          mark();
          if(!flowing&&!await seek(t.from,serial))return;
          if(still)return;
          if(player.paused)await player.play().catch(()=>{});
          if(!await reach(t.to,serial))return;
        }
        player.pause();
      }catch(x){
        if(serial!==playSerial||closed)return;
        mediaState.hidden=false;
        mediaState.replaceChildren($('span',null,x.message),button('다시 시도',()=>play(chain,still)));
      }
    }
    function cue(){
      const first=inCut([...entries.values()])[0];
      if(first)play([first],true);
      else if(old.length)playWhole(old[0],true);
    }
    async function playWhole(v,still=false){
      const serial=++playSerial;
      player.pause();
      editor.hidden=true;
      on={film:v};
      mark();
      try{
        if(!await open(v,serial)||!await seek(0,serial)||still)return;
        await player.play().catch(()=>{});
      }catch(x){
        if(serial!==playSerial||closed)return;
        mediaState.hidden=false;
        mediaState.replaceChildren($('span',null,x.message),button('다시 시도',()=>playWhole(v)));
      }
    }
    function mark(){
      for(const e of entries.values()){
        e.row.classList.toggle('sf-on',on?.entry===e);
        for(const c of e.cards)c.card.classList.toggle('sf-playing',on?.take===c.take);
      }
      caption.textContent=on?.entry?on.entry.name+' · '+on.take.label:on?.film?sceneTitle(on.film.scene)+' · 영상 '+on.film.group+' 전체':'';
      const box=on?.entry?.row;
      if(box&&!player.paused&&!list.matches(':hover')&&!list.contains(document.activeElement)){
        const a=box.getBoundingClientRect(), b=list.getBoundingClientRect();
        if(a.bottom>b.bottom||a.top<b.top)list.scrollTop+=a.top-b.top-8;
      }
      syncPlayback();
      enable();
    }
    function syncPlayback(){
      if(closed)return;
      const from=on?.take?.from||0, end=on?.take?.to??player.duration;
      time.textContent=clock(Math.max(0,player.currentTime-from))+' / '+clock(Math.max(0,(end||0)-from))+'초';
    }
    player.ontimeupdate=player.onseeked=syncPlayback;
    function nudge(step){
      if(!Number.isFinite(player.duration))return;
      playSerial++;
      player.pause();
      const fps=on?.take?.src.fps||on?.film?.fps||24;
      player.currentTime=Math.min(player.duration,Math.max(0,player.currentTime+step/fps));
    }
    function edit(now){
      if(!now?.entry||sending)return;
      const {entry:e,take:t}=now, v=t.src, i=v.shots.indexOf(t.shot);
      playSerial++;
      player.pause();
      editor.hidden=false;
      editor.replaceChildren($('strong',null,e.name+' · '+t.label+' · 초'));
      function point(name,val){
        const wrap=$('label','point'),input=$('input');
        Object.assign(input,{type:'number',step:'.001',min:0,max:player.duration,value:val});
        input.setAttribute('aria-label',name+' 시간(초)');
        wrap.append(name,input,button('현재 위치',()=>{input.value=ms(player.currentTime);},'tiny'));
        editor.append(wrap);
        return input;
      }
      const from=point('시작',t.from), to=point('끝',t.to);
      const error=$('span','error');
      function commit(a,b){
        if(sending)return;
        if(t.p){                          // A later take has no neighbours inside its own file.
          if(!(a>=0&&b-a>=.05&&b<=player.duration+.001)){error.textContent='테이크 안에서 0.05초 이상 남겨 주세요.';return;}
          editor.hidden=true;
          choose([{...piece(e,t),start:ms(a),end:ms(Math.min(b,player.duration))}]);
          return;
        }
        const cuts=v.shots.map(s=>({...s}));
        cuts[i].start=ms(a);cuts[i].end=ms(b);
        if(cuts[i-1])cuts[i-1].end=ms(a);
        if(cuts[i+1])cuts[i+1].start=ms(b);
        if(!valid(cuts)||b>player.duration+.001){
          error.textContent='영상 안에서 이웃 샷과 각각 0.05초 이상 남겨 주세요.';
          return;
        }
        const changed=cuts.filter((s,j)=>s.start!==v.shots[j].start||s.end!==v.shots[j].end);
        if(changed.some(s=>taken(v,s.num))){
          error.textContent='제작 중인 샷의 경계는 유지해야 합니다.';
          return;
        }
        v.shots=cuts;
        session.boundaries.set(boundaryKey(v),cuts);
        try{localStorage.setItem(boundaryKey(v),JSON.stringify({source:v.raw,cuts}));}
        catch{status.textContent='조정한 구간은 이 창에서만 유지됩니다.';}
        for(const s of changed){
          const item=selected.get(shotKey(v,s.num));
          if(item){item.start=s.start;item.end=s.end;}
        }
        editor.hidden=true;
        draw();
        selectionChanged();
        player.currentTime=ms(a);
        // The saved choice carries its range, which decides the frame a neighbour starts from.
        if(e.saved&&!e.saved.take&&e.saved.source===v.id)choose([{...piece(e,t),start:ms(a),end:ms(b)}]);
      }
      editor.append(button('적용',()=>commit(from.valueAsNumber,to.valueAsNumber),'apply'),
        button('처음 구간',()=>t.p?commit(0,Math.max(.05,t.p.end-t.p.start)):commit(v.raw[i].start,v.raw[i].end),'tiny'),
        button('닫기',()=>{editor.hidden=true;},'tiny'),error);
    }
    async function exportShots(){
      if(exporting)return;
      exporting=true;
      enable();
      outcome.textContent='고른 샷을 파일로 만들고 있습니다…';
      try{
        const items=inCut([...entries.values()]).map(c=>piece(c.entry,c.take));
        const result=await post('pickupExport',{episode,limit,items});
        outcome.textContent='샷 '+result.count+'개를 저장했습니다. '+result.folder;
      }catch(x){
        outcome.textContent=x.message;
      }finally{
        exporting=false;
        if(!closed)enable();
      }
    }

    function taken(v,num){const last=pickups.filter(p=>p.source===v.id&&p.num===num).at(-1);return !!last&&!['done','rejected'].includes(last.status);}
    function toggle(t,checked){
      const {src,shot}=t, key=shotKey(src,shot.num);
      if(sending||taken(src,shot.num))return;
      if(!checked)selected.delete(key);
      else if(!selected.has(key))selected.set(key,{id:src.id,job:src.job,num:shot.num,start:shot.start,end:shot.end});
    }
    function syncSelection(){
      const now=[];
      for(const e of entries.values())for(const c of e.checks){
        const {src,shot}=c.take;
        c.box.checked=selected.has(shotKey(src,shot.num));
        c.box.disabled=sending||taken(src,shot.num);
        c.card.classList.toggle('sf-picked',c.box.checked);
        if(!c.box.disabled&&src===e.pick?.src)now.push(c.box);
      }
      const count=now.filter(b=>b.checked).length;
      whole.checked=!!count&&count===now.length;
      whole.indeterminate=!!count&&!whole.checked;
      whole.disabled=!now.length||sending;
      detail.hidden=!selected.size;
      quantity.textContent=selected.size+'개 선택';
    }
    function enable(){
      submit.disabled=sending||pending.size>0||busy||!listReady||!quote;
      submit.textContent=sending?'제출 중…':'새로 뽑기';
      wipe.disabled=sending;
      prompts.inert=list.inert=editor.inert=sending;
      adjust.disabled=!on?.entry||sending;
      joined.disabled=!entries.size;
      save.disabled=!entries.size||exporting;
      if((busy||pending.size) && !sending && selected.size && quote)ask.textContent='진행 중인 작업이 끝나면 제작할 수 있습니다.';
      else if(!busy && !pending.size && quote)ask.replaceChildren();
    }
    function invalidate(){
      quoteSerial++;quote=null;
      clearTimeout(quoteTimer);clearTimeout(expiry);
      cost.textContent='';
      ask.replaceChildren();
      enable();
    }
    function selectionChanged(){
      invalidate();
      syncSelection();
      const fields=[];
      prompts.replaceChildren();
      if(!selected.size)return;
      for(const [key,item] of selected){
        const card=$('div','draft'), fold=$('details'), summary=$('summary');
        const name=itemNames.get(key)||'샷 '+item.num, hint=$('span','draft-info','');
        const input=$('textarea','prompt'), note=$('input','note');
        note.placeholder='바꾸고 싶은 동작이나 구도 (선택)';
        note.maxLength=1000;
        note.setAttribute('aria-label',name+' 연출 요청');
        note.value=item.note||'';
        note.disabled=!!item.prompt;
        note.oninput=()=>{item.note=note.value;request();};
        input.readOnly=true;
        input.rows=6;input.maxLength=16000;
        input.value=item.prompt||'';
        input.setAttribute('aria-label',name+' 프롬프트');
        input.placeholder='프롬프트 작성 중…';
        input.oninput=()=>{
          item.prompt=input.value;
          note.disabled=true;
          request();
        };
        const remove=button('제외',()=>{selected.delete(key);selectionChanged();},'link');
        remove.setAttribute('aria-label',name+' 제외');
        const reset=button('자동 작성본으로 복원',()=>{
          delete item.prompt;
          note.disabled=false;
          input.readOnly=true;
          request();
        },'link');
        summary.append($('strong',null,name),hint,$('span','edit-label','프롬프트 수정'));
        fold.append(summary,note,input,reset);
        card.append(fold,remove);
        prompts.append(card);
        fields.push({item,hint,input});
      }
      function request(){
        invalidate();
        if(busy){ask.textContent='진행 중인 작업이 끝나면 비용을 확인합니다.';return;}
        if(fields.length>100){ask.textContent='한 번에 최대 100개까지 제작할 수 있습니다.';return;}
        if(fields.some(f=>f.item.prompt!=null&&!f.item.prompt.trim())){
          ask.textContent='빈 프롬프트를 채우거나 자동 작성본으로 복원하세요.';return;
        }
        const serial=quoteSerial;
        ask.textContent='프롬프트와 비용 확인 중…';
        quoteTimer=setTimeout(async()=>{
          try{
            const q=await post('pickupQuote',{episode,limit,items:fields.map(({item})=>({...item}))});
            if(closed||serial!==quoteSerial)return;
            verify(q);
            if(!q.ticket||!Number.isFinite(q.total)||q.total<0||q.lines?.length!==fields.length)throw Error('비용과 샷 목록을 확인하지 못했습니다.');
            for(const {item,hint,input} of fields){
              const line=q.lines.find(l=>l.id===item.id&&l.num===item.num);
              if(!line?.prompt||!Number.isInteger(line.seconds)||line.seconds<1||line.seconds>limit)throw Error('프롬프트를 확인할 수 없습니다.');
              const anchors=(line.frameRoles||[]).map(role=>roleNames[role]).filter(Boolean).join(' + ');
              hint.textContent=[anchors||('참조 '+line.frames+'장'),line.seconds+'초',credits(line.cost)].join(' · ');
              if(input.value!==line.prompt)input.value=line.prompt;
              input.readOnly=false;
            }
            quote=q;
            cost.textContent=credits(q.total);
            enable();
            expiry=setTimeout(()=>{
              if(!closed&&serial===quoteSerial&&!sending){
                invalidate();
                ask.append(button('비용 다시 확인',request));
              }
            },9*60*1000);
          }catch(e){
            if(closed||serial!==quoteSerial)return;
            ask.replaceChildren($('span','error',e.message),button('다시 확인',request,'tiny'));
          }
        },500);
      }
      retryQuote=request;
      request();
    }
    async function start(event){
      if(!event.isTrusted || !quote || submit.disabled || pending.size || !selected.size || closed)return;
      const {ticket,total}=quote;
      pending.add(key);
      sending=true;
      invalidate();
      outcome.replaceChildren();
      try{
        const result=await post('pickupStart',{ticket,episode,approved:true,limit,creditLimit:total});
        if(!result?.started)throw Error('작업 접수 여부를 확인해야 합니다.');
        selected.clear();
        waitingUntil=Date.now()+45000;
        outcome.textContent='새 테이크 제작을 시작했습니다. 끝나면 목록에 나타납니다.';
      }catch(e){
        outcome.textContent=e.message;
      }finally{
        pending.delete(key);
        sending=false;
        if(!closed){
          enable();
          await load();
        }else current?.afterSubmit(key);
      }
    }
  }
  window.StudioFilms={render,hide,refresh:state=>current?.refresh(state)};
})();
