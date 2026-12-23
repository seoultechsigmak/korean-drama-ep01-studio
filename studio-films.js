/* Generated footage and opt-in pickup shots. All identifiers come from the local ledger. */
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
  const label = v => 'S#' + v.scene + ' · 영상 ' + v.group;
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
    const session = sessions.get(key) || {selection:new Map(),boundaries:new Map()};
    sessions.set(key,session);
    const selected = session.selection;
    let videos=[],pickups=[],source,scopeList=[],rows=[],playing,focus=-1;
    let closed=false, busy=!!state?.busy, loading=false, listReady=false, sending=pending.has(key);
    let fetchSerial=0, quoteSerial=0, videoURL, timer, quoteTimer, expiry, quote, lastHistory;
    let waitingUntil=0, queuedRefresh=false, retryQuote;
    const root=$('div','studio'), status=$('div','alert'), toolbar=$('div','toolbar');
    const selector=$('select','source'), step=$('span','counter'), download=$('a','download','원본 저장');
    const body=$('div','body'), left=$('div','player'), right=$('div','tray');
    const player=$('video','video'), mediaState=$('div','media-state'), stage=$('div','stage');
    const seekbar=$('div','timeline'), transport=$('div','transport'), time=$('span','clock');
    const editor=$('div','editor'), list=$('div','list'), top=$('div','tray-head');
    const detail=$('div','selection'), basket=$('div','basket'), cost=$('strong','cost');
    const prompts=$('div','drafts'), ask=$('div','quote-status'), outcome=$('div','outcome');
    const jobs=$('div','jobs'), empty=$('div','empty');
    const submit=button('추가 샷 제작',start,'submit');
    const quantity=$('strong','quantity'), wipe=button('선택 해제',()=>{selected.clear();selectionChanged();},'link');
    const prev=button('‹',()=>show(scopeList[scopeList.indexOf(source)-1]),'step');
    const next=button('›',()=>show(scopeList[scopeList.indexOf(source)+1]),'step');
    const adjust=button('구간 조정',()=>edit(focus),'adjust');
    const back=button('원본 보기',()=>show(source),'back');
    const locate=button('다시 불러오기',()=>load(true),'retry');
    const whole=check('이 영상의 모든 샷 선택',checked=>{
      for (const r of rows) if(!r.pick.disabled) toggle(r,checked);
      selectionChanged();
    });
    selector.setAttribute('aria-label','생성 영상 선택');
    selector.onchange=()=>show(scopeList.find(v=>v.job===selector.value));
    prev.setAttribute('aria-label','이전 영상');
    next.setAttribute('aria-label','다음 영상');
    step.setAttribute('aria-live','polite');
    player.controls=true;
    player.playsInline=true;
    player.preload='auto';
    mediaState.setAttribute('role','status');
    status.setAttribute('role','status');
    ask.setAttribute('role','status');
    outcome.setAttribute('role','status');
    seekbar.setAttribute('aria-label','샷별 시작 위치');
    const allLabel=$('label','all');
    allLabel.append(whole,'전체 선택');
    top.append($('strong',null,'추가 제작할 샷'),allLabel);
    right.append(top,list);
    stage.append(player,mediaState);
    transport.append(button('−1 프레임',()=>nudge(-1),'nudge'),time,button('+1 프레임',()=>nudge(1),'nudge'),adjust);
    left.append(stage,seekbar,transport,editor);
    body.append(left,right);
    toolbar.append(selector,prev,step,next,back,download);
    basket.append(quantity,wipe,cost,submit);
    detail.append(basket,ask,prompts);
    root.append(status,empty,toolbar,body,detail,outcome,jobs);
    panel.replaceChildren(root);
    showMessage('영상의 샷 구간을 확인하고 있습니다…');
    current={
      afterSubmit(submittedKey){
        if(submittedKey===key){sending=false;load(true);}
        else enable();
      },
      same:(p,k,s)=>p===panel&&k===key&&s===scope,
      dispose(){
        closed=true;
        clearTimeout(timer); clearTimeout(quoteTimer); clearTimeout(expiry);
        release();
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
      toolbar.hidden=body.hidden=detail.hidden=jobs.hidden=true;
      empty.replaceChildren($('strong',null,msg));
      if(retry) empty.append(locate);
    }
    function title(v){
      const info=names.get(sceneId(episode,v.scene));
      const name=(info?.short_title||info?.title||'').replace(/^S#\d+\s*[.·]?\s*/,'');
      return [v.legacy?'이전 영상':null,'S#'+v.scene,name,'영상 '+v.group].filter(Boolean).join(' · ');
    }
    function schedule() {
      clearTimeout(timer);
      if(!closed && (pickups.some(active) || Date.now()<waitingUntil || busy)) timer=setTimeout(load,5000);
    }
    async function load(force=false){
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
        const old=JSON.stringify(pickups);
        const oldSelection=selected.size;
        pickups=result.pickups;
        videos=result.videos.map(v=>{
          const legacy=limit===45 && (v.legacy || !v.id.includes('-V2-45s-G'));
          const film=hydrate({...v,legacy},limit);
          if(!legacy&&session.boundaries.has(boundaryKey(v))) film.shots=session.boundaries.get(boundaryKey(v));
          return film;
        }).sort((a,b)=>Number(a.legacy)-Number(b.legacy)||a.scene-b.scene||a.group-b.group);
        const previous=source;
        scopeList=videos.filter(v=>!scope||scope===sceneId(episode,v.scene));
        status.replaceChildren();
        listReady=true;
        for(const [k,s] of selected){
          const v=videos.find(x=>x.job===s.job && x.id===s.id);
          if(!v || !v.shots.some(c=>c.num===s.num) || taken(v,s.num))selected.delete(k);
        }
        if(!scopeList.length){
          release();
          source=null;
          showMessage(scope?'이 씬은 아직 생성된 영상이 없습니다.':'아직 생성된 영상이 없습니다.',true);
          return;
        }
        empty.hidden=true;
        toolbar.hidden=body.hidden=false;
        selector.replaceChildren(...scopeList.map(v=>new Option(title(v),v.job)));
        const v=scopeList.find(x=>x.job===source?.job) || scopeList.find(x=>x.job===session.last) || scopeList[0];
        if(force||v.job!==previous?.job){
          show(v);
        }else{
          source=v;
          updateNav();
          if(old!==JSON.stringify(pickups)){
            if(!playing)buildShots();
            displayResults();
          }
        }
        if(!previous||oldSelection!==selected.size||force)selectionChanged();
        else syncSelection();
      }catch(e){
        if(closed)return;
        listReady=false;
        if(!source)showMessage(e.message||'제작실 연결을 확인해 주세요.',true);
        else status.replaceChildren($('span',null,e.message),locate);
      }finally{
        loading=false;
        enable();
        if(queuedRefresh){queuedRefresh=false;load(true);}
        else schedule();
      }
    }
    function updateNav(){
      const i=scopeList.indexOf(source);
      step.textContent=(i+1)+' / '+scopeList.length+(source.legacy?' · 보기 전용':'');
      selector.value=source.job;
      prev.disabled=i<=0;
      next.disabled=i===scopeList.length-1;
    }
    function release(){
      fetchSerial++;
      player.pause();
      player.onloadedmetadata=player.onerror=null;
      player.removeAttribute('src');
      player.load();
      if(videoURL) URL.revokeObjectURL(videoURL);
      videoURL=null;
      download.removeAttribute('href');
      download.hidden=true;
    }
    async function show(v,pickup) {
      if(!v || closed)return;
      release();
      source=v;playing=pickup;
      session.last=v.job;
      focus=-1;
      updateNav();
      editor.hidden=true;
      const standalone=!!pickup||v.legacy;
      right.hidden=seekbar.hidden=transport.hidden=standalone;
      body.classList.toggle('sf-standalone',standalone);
      back.hidden=!pickup;
      if(!standalone)buildShots();
      else if(v.legacy){
        rows=[];list.replaceChildren();seekbar.replaceChildren();detail.hidden=true;
      }
      enable();
      displayResults();
      player.setAttribute('aria-label',label(v)+(pickup?' · 추가 샷 '+pickup.num:''));
      mediaState.hidden=false;
      mediaState.textContent='영상 불러오는 중…';
      const serial=fetchSerial, target=pickup||v;
      try{
        const blob=await post('pickupVideo',{id:target.id,job:target.job,limit});
        if(serial!==fetchSerial || closed)return;
        videoURL=URL.createObjectURL(blob);
        player.onerror=()=>{
          mediaState.hidden=false;
          mediaState.textContent='브라우저 재생이 어렵습니다. 파일을 저장해 확인하세요.';
        };
        player.onloadedmetadata=()=>{mediaState.hidden=true;syncPlayback();};
        player.src=videoURL;
        download.href=videoURL;
        download.hidden=false;
        download.textContent=pickup?'추가 샷 저장':'원본 저장';
        download.download=(pickup?v.id+'_SH'+pickup.num+'_추가':v.id)+'.mp4';
      }catch(e){
        if(serial!==fetchSerial || closed)return;
        mediaState.replaceChildren($('span',null,e.message),button('다시 시도',()=>show(v,pickup)));
      }
    }
    function taken(v,num){const last=pickups.filter(p=>p.source===v.id&&p.num===num).at(-1);return !!last&&!['done','rejected'].includes(last.status);}
    function buildShots(){
      list.replaceChildren();
      seekbar.replaceChildren();
      focus=-1;
      editor.hidden=true;
      rows=source.shots.map((shot,i)=>{
        const row=$('div','row'), key=shotKey(source,shot.num);
        const info=byNumber.get(sceneId(episode,source.scene)+'/'+shot.planNum);
        const pick=check(label(source)+' · 샷 '+shot.num+' 선택',on=>{toggle(rows[i],on);selectionChanged();});
        pick.disabled=sending||taken(source,shot.num);
        const jump=()=>{player.pause();player.currentTime=shot.start;syncPlayback();};
        const cue=button('',jump,'cue');
        const name='샷 '+shot.num;
        cue.append($('strong',null,name),$('span','range',clock(shot.start)+' – '+clock(shot.end)+'초'));
        const linked=pickups.filter(p=>p.source===source.id&&p.num===shot.num).at(-1);
        if(linked)cue.append($('span','badge',statuses[linked.status]||'확인 중'));
        else if(info?.framing)cue.title=info.framing;
        const bar=button(String(shot.num),jump,'segment');
        bar.style.flexGrow=String(shot.end-shot.start);
        bar.setAttribute('aria-label',name+' 시작 '+clock(shot.start)+'초');
        bar.title=name+' · '+clock(shot.start)+'초';
        seekbar.append(bar);
        row.append(pick,cue);
        list.append(row);
        return {row,bar,pick,key,shot};
      });
      if(!rows.length)list.append($('p','notice','확인할 수 있는 샷이 없습니다.'));
      syncSelection();
      syncPlayback();
    }
    function syncPlayback(){
      if(playing||!source||source.legacy||closed)return;
      const pos=player.currentTime;
      time.textContent=clock(pos)+' / '+clock(player.duration||source.duration)+'초';
      const at=rows.findIndex(({shot})=>shot.start<=pos+.0001&&shot.end>pos+.0001);
      const idx=at<0?(pos>0?rows.length-1:0):at;
      adjust.disabled=!rows.length || !Number.isFinite(player.duration) || sending;
      if(focus===idx)return;
      focus=idx;
      adjust.textContent=rows[idx]?'샷 '+rows[idx].shot.num+' 구간 조정':'구간 조정';
      rows.forEach(({row,bar},i)=>{
        row.classList.toggle('sf-on',idx===i);
        bar.classList.toggle('sf-on',idx===i);
      });
      const row=rows[idx]?.row;
      if(row&&!list.matches(':hover')&&!list.contains(document.activeElement)){
        const box=row.getBoundingClientRect(), tray=list.getBoundingClientRect();
        if(box.bottom>tray.bottom||box.top<tray.top)list.scrollTop+=box.top-tray.top-8;
      }
    }
    player.ontimeupdate=player.onseeked=syncPlayback;
    function nudge(step){
      if(!Number.isFinite(player.duration))return;
      player.pause();
      player.currentTime=Math.min(player.duration,Math.max(0,player.currentTime+step/(source.fps||24)));
      syncPlayback();
    }
    function edit(i){
      if(!rows[i]||sending)return;
      player.pause();
      editor.hidden=false;
      const original=source.shots[i], v=source;
      editor.replaceChildren($('strong',null,'샷 '+original.num+' · 초'));
      function point(name,val){
        const wrap=$('label','point'),input=$('input');
        Object.assign(input,{type:'number',step:'.001',min:0,max:player.duration,value:val});
        input.setAttribute('aria-label',name+' 시간(초)');
        wrap.append(name,input,button('현재 위치',()=>{input.value=ms(player.currentTime);},'tiny'));
        editor.append(wrap);
        return input;
      }
      const from=point('시작',original.start), to=point('끝',original.end);
      const error=$('span','error');
      function commit(a,b){
        if(sending||v.job!==source.job)return;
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
          error.textContent='이미 추가 제작한 샷의 경계는 유지해야 합니다.';
          return;
        }
        source.shots=cuts;
        session.boundaries.set(boundaryKey(source),cuts);
        try{localStorage.setItem(boundaryKey(v),JSON.stringify({source:v.raw,cuts}));}
        catch{status.textContent='조정한 구간은 이 창에서만 유지됩니다.';}
        for(const s of changed){
          const item=selected.get(shotKey(v,s.num));
          if(item){item.start=s.start;item.end=s.end;}
        }
        player.currentTime=ms(a);
        buildShots();
        selectionChanged();
      }
      editor.append(button('적용',()=>commit(from.valueAsNumber,to.valueAsNumber),'apply'),
        button('처음 구간',()=>commit(v.raw[i].start,v.raw[i].end),'tiny'),
        button('닫기',()=>{editor.hidden=true;},'tiny'),error);
    }

    function toggle(r,on){
      if(sending||r.pick.disabled)return;
      if(!on)selected.delete(r.key);
      else if(!selected.has(r.key))selected.set(r.key,{id:source.id,job:source.job,num:r.shot.num,start:r.shot.start,end:r.shot.end});
    }
    function syncSelection(){
      for(const r of rows){
        r.pick.checked=selected.has(r.key);
        r.row.classList.toggle('sf-picked',r.pick.checked);
        r.bar.classList.toggle('sf-picked',r.pick.checked);
      }
      const enabled=rows.filter(r=>!r.pick.disabled);
      const count=enabled.filter(r=>r.pick.checked).length;
      whole.checked=!!count&&count===enabled.length;
      whole.indeterminate=!!count&&!whole.checked;
      whole.disabled=!enabled.length||sending;
      detail.hidden=!selected.size||!!source?.legacy;
      quantity.textContent=selected.size+'개 샷 선택';
    }
    function enable(){
      const disabled=sending||pending.size>0||busy||!listReady||source?.legacy;
      submit.disabled=disabled||!quote;
      submit.textContent=sending?'제출 중…':'추가 샷 제작';
      wipe.disabled=sending;
      prompts.inert=sending;
      right.inert=sending;
      editor.inert=sending;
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
        const film=videos.find(v=>v.job===item.job);
        const card=$('div','draft'), fold=$('details'), summary=$('summary');
        const name=label(film)+' · 샷 '+item.num, hint=$('span','draft-info','');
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
              if(!line?.prompt||!Number.isInteger(line.seconds)||line.seconds<1||line.seconds>limit)throw Error('추가 샷 프롬프트를 확인할 수 없습니다.');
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
      if(!event.isTrusted || !quote || submit.disabled || pending.size || !selected.size || source?.legacy || closed)return;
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
        outcome.textContent='추가 샷 제작을 시작했습니다.';
      }catch(e){
        outcome.textContent=e.message;
      }finally{
        pending.delete(key);
        sending=false;
        if(!closed){
          enable();
          await load(true);
        }else current?.afterSubmit(key);
      }
    }
    function displayResults(){
      const items=source?.legacy?[]:pickups.filter(p=>scopeList.some(v=>v.id===p.source));
      jobs.hidden=!items.length;
      jobs.replaceChildren();
      if(!items.length)return;
      jobs.append($('h3',null,'추가 샷'));
      for(const p of items){
        const v=scopeList.find(x=>x.id===p.source);
        const row=$('div','result');
        row.append($('strong',null,label(v)+' · 샷 '+p.num+(p.id.match(/-ADD(\d+)$/)?.[1]?' · '+p.id.match(/-ADD(\d+)$/)[1]+'번째':'')),$('span','badge',statuses[p.status]||'상태 확인 중'));
        if(p.status==='failed')row.append($('span','error',p.error||'제작 결과를 확인해 주세요.'));
        if(p.status==='done'||(p.status==='failed'&&p.job)){
          const retry=p.status==='failed';
          row.append(button(retry?'다시 가져오기':'영상 보기',async e=>{
            const b=e.currentTarget;
            b.disabled=true;
            await show(v,p);
            if(!closed)stage.scrollIntoView({block:'nearest'});
            if(retry&&!closed)load();
          },'result-play'));
        }
        jobs.append(row);
      }
    }
  }
  window.StudioFilms={render,hide,refresh:state=>current?.refresh(state)};
})();
