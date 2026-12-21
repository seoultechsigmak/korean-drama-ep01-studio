// Text and composition sheets read the exact same reviewed cuts.
// Entry times are local to this generation. from/to crop a split camera move.
(() => {
  'use strict';
  const degrees = n => n * 180 / Math.PI;
  function number(n) {
    if (!Number.isFinite(n)) throw Error('프리비즈의 위치와 시간을 확인하세요.');
    return String(+n.toFixed(3));
  }
  const tuple = (...values) => '(' + values.map(number).join(',') + ')';
  const xyz = p => tuple(p.x, p.y, p.z);
  const join = (a,b) => a === b ? a : a + '→' + b;
  const active = (item,t) => ((item.fromVisible ?? item.visible) !== false && t < 1) ||
    (item.visible !== false && t > 0);
  const angle = a => number((degrees(a) + 540) % 360 - 180) + '°';
  const time = (entry,t) => {
    const {from=0,to=1,start,end} = entry;
    return number(start + (end-start)*(t-from)/(to-from)) + 's';
  };

  // Same eased lens keyframes as cameraView, including a fractional first/last key.
  function pathAt(path,t) {
    const i=path.findIndex(row=>row[0]>=t);
    if(i<=0) return (i===0 ? path[0] : path.at(-1)).slice(1);
    const a=path[i-1], b=path[i], f=(t-a[0])/(b[0]-a[0]);
    return a.slice(1).map((v,k)=>v+(b[k+1]-v)*f*f*(3-2*f));
  }

  function snapshot(scene,cut,t) {
    const {actorPose,propPose,cameraView}=globalThis.StudioPrevisPlayer;
    const cast=new Map(cut.cast.map(a=>[a.id,actorPose(a,cut,t)]));
    const props=new Map(cut.props.map(p=>[p.id,propPose(p,cast,t,true)]));
    const cam=cut.camera;
    const insert=cam.mode==='insert' && cut.props.find(p=>cam.subjectIds.includes(p.id));
    const focus=insert && cam.track!==false ? props.get(insert.id) : null;
    const camera=focus ? {...cam,targetX:focus.x,targetY:focus.y,
      targetZ:cam.targetZ??(focus.z+(insert.kind==='board'?.65:.12))} : cam;
    const aim=['X','Y','Z'].map(axis=>{
      const b=camera['target'+axis], a=camera['fromTarget'+axis]??b;
      return a+(b-a)*t;
    });
    const view=cameraView(camera,scene.stage,t,{width:1600,height:900});
    const positions=new Map(), screen=[];
    for(const a of cut.cast) {
      const p=cast.get(a.id);
      const pose=p.ground>=.5?'ground':p.seat>=.5?'seated':'standing';
      positions.set(a.id, {xy:tuple(p.x,p.y),pose,face:angle(p.facing)});
      if(!active(a,t) || insert) continue;
      const head=view.project(p.x,p.y,1.54-.35*p.seat-.42*p.ground+p.bob);
      if(head.depth>=.24 && head.x>=0 && head.x<=1600 && head.y>=0 && head.y<=900)
        screen.push({x:head.x,name:a.name});
    }
    const order=screen.sort((a,b)=>a.x-b.x)
      .map(p=>p.name+(p.x<664?' L':p.x>936?' R':' C')).join(', ');
    // Shopping bags in directedFrame move above the head independently
    // of the normal hand pose. Capture that visible mark, not the rest mark.
    for(const p of cut.props)if(p.kind==='shopping' && cast.has(p.holderId)){
      const h=cast.get(p.holderId), mark=props.get(p.id);
      const up=Number(p.state==='overhead'), before=Number(p.fromState==='overhead');
      const t2=Math.min(1,2*t), lift=before+(up-before)*t2*t2*(3-2*t2);
      mark.x+=(h.x-mark.x)*lift;
      mark.y+=(h.y-mark.y)*lift;
      mark.z=(.35+h.gait*.25)*(1-lift)+(1.82-.35*h.seat)*lift;
    }
    return {t,positions,props,aim:tuple(...aim),order,tracking:!!focus};
  }

  const nameOf = (cut,id) => cut.cast.find(a=>a.id===id)?.name || cut.props.find(p=>p.id===id)?.label;
  function optics(entry,first,last) {
    const {cut,from=0,to=1}=entry, cam=cut.camera;
    const targets=cam.subjectIds.map(id=>nameOf(cut,id)).join('+');
    if(cam.path?.length){
      const keys=[from,...cam.path.map(k=>k[0]).filter(t=>t>from && t<to),to];
      return 'Continuous '+(cam.device||'camera')+' pan, aim xyz/yaw/pitch/range/FOV '+
        keys.map(t=>{
          const [x,y,z,yaw,pitch,distance,fov]=pathAt(cam.path,t);
          return time(entry,t)+' '+tuple(x,y,z)+'/'+[yaw,pitch,distance,fov].map(number).join('/');
        }).join(' → ');
    }
    const move=cam.motion && cam.motion!=='static' ? cam.motion : first.aim!==last.aim?'pan':'';
    const fields=[cam.mode,targets,first.tracking?'track prop':'',move,
      'yaw '+number(cam.yaw)+'° pitch '+number(cam.pitch)+'° FOV '+number(cam.fov)+'°',
      'aim'+join(first.aim,last.aim),cam.distance!=null?'range '+number(cam.distance):'span '+number(cam.span),
      cam.zoom && cam.zoom!==1?'zoom '+number(cam.zoom):''];
    return fields.filter(Boolean).join(' ');
  }

  // A hand is the character's own hand, never a screen-side abbreviation.
  function objectState(cut,p,snap,start) {
    const prior=start && Object.hasOwn(p,'fromHolderId');
    const owner=prior?p.fromHolderId:p.holderId;
    const hand=(prior?p.fromHand:null)||p.hand||'right';
    const holder=owner?nameOf(cut,owner)+' '+(p.attachPoint||hand+' hand'):'';
    const before=snap.t<(p.stateAt??.5);
    const state=before && Object.hasOwn(p,'fromState')?p.fromState:p.state;
    const screen=before?p.fromScreen??p.screen:p.screen;
    const place=snap.props.get(p.id);
    const orient=place.facing && !holder?' at '+angle(place.facing):'';
    return [holder,xyz(place)+orient,state,screen && screen!==state?String(screen):''].filter(Boolean).join(' ');
  }

  function timing(e,obj){
    const {from=0,to=1}=e;
    const a=Math.max(from,obj.startDelay??0), b=Math.min(to,obj.endAt??1);
    return a<b && (a>from || b<to)?' '+time(e,a)+'–'+time(e,b):'';
  }

  function fixedSet(scene,cut) {
    const fixtures=new Map();
    for(const p of cut.props) {
      // Panels are wall/trim primitives already depicted on the board.
      if(p.type!=='fixture'||p.kind==='panel'||p.visible===false)continue;
      const name=p.label||p.kind;
      const mark=(p.z?xyz(p):tuple(p.x,p.y))+(p.facing?'/'+number(p.facing)+'°':'');
      if(!fixtures.has(name))fixtures.set(name,[]);
      fixtures.get(name).push(mark);
    }
    const site=globalThis.StudioLocations?.site(scene)||scene.stage.setting;
    return 'Fixed '+site+' set '+[...fixtures].map(([name,marks])=>name+marks.join('')).join(', ');
  }

  function describe(scene,entries) {
    if(!entries.length)throw Error('연결할 프리비즈 구간이 없습니다.');
    const lines=[
      'Follow these panel times. Keep all marks until changed. Never mirror. Metres (x right in yaw 0,y toward camera at yaw 0,z up), yaw/face from +Y toward +X, pitch down, horizontal FOV. L/C/R are screen sides.',
      fixedSet(scene,entries[0].cut)
    ];
    const actors=new Map(), objects=new Map();
    let previousCamera,previousOrder;
    for(const e of entries){
      const {cut,start,end,index,from=0,to=1}=e;
      if(cut.sceneId!==scene.id || !(0<=from && from<to && to<=1 && end>start))
        throw Error('프리비즈 장면과 분할 시간을 확인하세요.');
      const a=snapshot(scene,cut,from),b=snapshot(scene,cut,to);
      const lens=optics(e,a,b);
      const header='#'+index+' '+number(start)+'–'+number(end)+'s ';
      const held=cut.camera.held && previousCamera===lens;
      const order=join(a.order||'off',b.order||'off');
      const showOrder=cut.camera.mode!=='insert' && (!held || order!==previousOrder) && order!=='off';
      const changes=[header+(held?'hold camera':lens)+(showOrder?' ['+order+']':'')];
      previousCamera=lens;
      previousOrder=b.order;
      for(const actor of cut.cast){
        const id=actor.id, first=a.positions.get(id),last=b.positions.get(id),before=actors.get(id);
        const entering=!active(actor,from), leaving=!active(actor,to);
        if(leaving && entering)continue;
        const details=[];
        if(entering)details.push('enter');
        for(const key of ['xy','pose','face']){
          if(!before || before[key]!==first[key] || first[key]!==last[key])
            details.push((key==='face'?'face ':'')+join(first[key],last[key]));
        }
        if(actor.activity && !['idle','listen','speaking','speak'].includes(actor.activity))
          details.push(actor.activity);
        if(actor.armTarget)details.push('toward '+nameOf(cut,actor.armTarget));
        if(leaving)details.push('exit');
        if(details.length)changes.push(actor.name+' '+details.join(' ')+timing(e,actor));
        if(leaving)actors.delete(id);
        else actors.set(id,last);
      }
      for(const prop of cut.props){
        if(prop.type==='fixture')continue;
        const enter=!active(prop,from), leave=!active(prop,to);
        if(enter && leave)continue;
        const start=objectState(cut,prop,a,true), end=objectState(cut,prop,b,false);
        if(enter || leave || objects.get(prop.id)!==start || start!==end){
          const reveal=enter?(prop.container?'from '+prop.container+' ':'reveal '):'';
          const hide=leave?(prop.container?' into '+prop.container:' out of sight'):'';
          const path=join(reveal+start,end+hide);
          const arc=prop.arcHeight?' arc +'+number(prop.arcHeight)+'m':'';
          changes.push(prop.label+' '+path+arc+timing(e,prop));
        }
        if(leave)objects.delete(prop.id);
        else objects.set(prop.id,end);
      }
      lines.push(changes.join(' · '));
    }
    return lines.join('\n');
  }
  // Each cue is accounted for, including every CONTINUE within one delivered file.
  function actionBeat({cut:c, index, from, to}) {
    const clean = text => String(text||'').replace(/^Action from the script \(silent\):\s*/i,'')
      .replace(/@(IMAGE|AUDIO|VIDEO)\d+/gi,'').replace(/[\r\n|]+/g,' ').trim();
    const action = clean(c.action || c.cue).replace(/^“(.+)”\.$/,'$1');
    const beat = [action || 'Preserve the directed pose and timing.'];
    if (from>0 || to<1) beat.push('only the marked interval of this continuing action, no restart');
    const support = (p,owner,hand) => owner
      ? (nameOf(c,owner)||owner)+' '+(p.attachPoint||((hand||'right')+' hand')) : 'support';
    for (const p of c.props) {
      if (p.type==='fixture' || (!active(p,from) && !active(p,to))) continue;
      const prior = Object.hasOwn(p,'fromHolderId') ? p.fromHolderId : p.holderId;
      const a = support(p,prior,p.fromHand||p.hand), b = support(p,p.holderId,p.hand);
      // A curved interpolation is also used when setting a cup down.
      const fall = !p.holderId && p.fromZ>p.z && /slips? (?:off|out)|falls?\b|drops?\b|떨어|낙하/i.test(beat[0])
        && (p.z<.15 || (!prior && p.fromZ-p.z>.3));
      const changes = [];
      if (a!==b && from===0 && to===1) {
        changes.push(a+' → '+b);
        if (prior && p.holderId) changes.push('handoff, receiving grip before release');
        else if (p.holderId && active(p,from)) changes.push('contact before lift');
        else if (!p.holderId && !fall && active(p,to)) changes.push('surface contact before letting go');
      }
      if (fall) changes.push('gravity, continuous path through the visible fall');
      if (p.fromState && p.state && p.fromState!==p.state && from<(p.stateAt??.5) && to>=(p.stateAt??.5))
        changes.push(p.fromState+' → '+p.state);
      if (changes.length) beat.push(clean(p.label||p.kind)+' '+changes.join(', '));
    }
    return '#'+index+' '+clean(beat.join(' · '));
  }

  function motionChecks(entries,shots) {
    const byShot = new Map(shots.map(s=>[s.num,[]]));
    for (const entry of entries) byShot.get(entry.num).push(entry);
    const rows = [];
    for (const [num,panels] of byShot) {
      if (!panels.length) throw Error('샷별 동작을 프리비즈와 대조하세요.');
      rows.push('SH'+String(num).padStart(2,'0')+' | panels '+panels.map(e=>e.index).join(',')+' | '+panels.map(actionBeat).join(' / '));
    }
    return [
      'Action constraints for the same timed shots, never extra shots, dialogue or captions. Perform every marked beat once in order. Continue the preceding pose, momentum, gaze, handedness, object count and ownership. Plant feet and shift weight with each step. Keep natural joints and distinct fingers. No sliding, intersections, duplication, teleporting or reset.',
      'For each scripted interaction show the initial state, approach, actual contact, continuous path and stable result at real speed. A free receiving hand grips before release. Keep weight supported except during scripted flight. Preserve directed exits and offscreen beats. Never hide, skip or replace visible action with a crop, obstruction, cutaway, freeze, speed change, blackout or jump.',
      'MOTION CHECKS v1', ...rows, 'END MOTION CHECKS'
    ].join('\n');
  }
  globalThis.StudioStageText={describe,motionChecks};
})();
