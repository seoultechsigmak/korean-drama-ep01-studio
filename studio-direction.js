// One row per reviewed panel, including CONTINUE. Time, dialogue and the
// precise physical beats have one owner each: the existing timecoded score.
(function(root){
  'use strict';
  const title='DIRECTION V2', endTitle='END DIRECTION V2';
  const pad=n=>String(n).padStart(2,'0');
  const cameraModes={insert:'insert',wide:'wide',close:'close',medium:'medium',ots:'over shoulder',two:'two-shot',group:'group'};
  const people= (c,id)=>c.cast.find(a=>a.id===id)?.name;
  const list=values=>[...new Set(values.filter(Boolean))].join(' / ');
  const changes=p=>p.type!=='fixture' && Object.hasOwn(p,'fromHolderId') && (p.fromHolderId||null)!==(p.holderId||null);
  const text=s=>String(s||'').replace(/[\r\n]+/g,' ').trim();

  function framing(c,range,part){
    const cam=c.camera;
    const ids=cam.subjectIds||[];
    const focus=list(ids.map(id=>people(c,id)||c.props.find(p=>p.id===id)?.label));
    const approach=part===2?'Resume pan on its matched frame':cam.path?.length?'Follow the marked pan':
      range.keep?'Same take':cam.held?'Match prior framing':cameraModes[cam.mode]||cam.en||cam.framing;
    return [approach,focus].filter(Boolean).join(' · ');
  }
  // Some closeups locate a prop by coordinates instead of the hand holding
  // it. This need not imply setting it down or lifting it a second time.
  function supportCue(c,p){
    if(c.id==='E03-S05-C06' && p.label==='축구공' && /공을 잡/.test(c.action))
      return 'incoming flight → 시우 catches it, absorb momentum before holding steady';
    if(c.id==='E03-S01-C03' && p.label==='나디아 가방' && /가방을 메/.test(c.action))
      return 'carried on the shoulder through the turn';
    if(!c.authored)return null;
    if(/^E02_S06_C3[12]$/.test(c.id) && /컵$/.test(p.label))
      return 'retain the same right-hand grip through rim contact and separation';
    if(c.id==='E2-2-S01-C44' && p.label==='아델연필')
      return '루카스 keeps his writing grip as the tip breaks and the stroke stops';
    // A change of attention alone does not add a foreground put-down.
    if(!p.holderId && p.fromHolderId && /^(?:E02_S06_C08|E02_S07_C11|E2-2-S01-C(?:06|10|15|33)|E2-2-S02-C(?:13|31)|E2-2-S03-C(?:12|18))$/.test(c.id))
      return '';
    return null;
  }
  function interaction(c){
    const events=c.events||[];
    const fragments=[];
    for(const p of c.props.filter(changes)){
      if(events.some(e=>e.prop===p.id)||supportCue(c,p)!=null)continue;
      const before=people(c,p.fromHolderId), after=people(c,p.holderId);
      if(before&&after){
        fragments.push(p.label+' · '+before+' supports the weight until '+after+' has a secure grip. Separate the hands last.');
      }else if(after&&p.fromVisible!==false){
        fragments.push(p.label+' · '+after+' closes the grip before lifting clear of the support.');
      }else if(before&&p.visible!==false && !(p.freeFallAt!=null || p.fromZ>p.z+.3 && /drop|fall|slip|떨어|낙하/i.test(c.action))){
        fragments.push(p.label+' · '+before+' releases only once the weight settles.');
      }
    }
    // Preserve the authored order. Multiple simultaneous owners are not
    // collapsed into a single gesture. A pointing target is not a contact.
    const props=list(events.map(e=>c.props.find(p=>p.id===e.prop)?.label));
    if(events.some(e=>e.kind==='handoff'))fragments.push('At transfer, show both grips on the same object before the giver lets go.');
    if(events.some(e=>e.kind==='point')&&!events.some(e=>e.kind==='handoff'))
      fragments.push('The fingertip and eyeline identify the same target. Pointing leaves it in place.');
    if(!fragments.length&&props&&events.length>1)fragments.push(props+' · Read each change of support in sequence, with its result visible before the next move.');
    return fragments.join(' ');
  }
  function performance(c,lines,detail,range){
    const activities=c.cast.filter(a=>a.visible!==false||a.fromVisible===true);
    const onStage=pattern=>list(activities.filter(a=>pattern.test(a.activity||'')).map(a=>a.name));
    const reach=onStage(/bend|reach|pinch/), moving=onStage(/walk|run/);
    if(c.camera.mode==='insert'){
      const prop=c.props.find(p=>c.camera.subjectIds?.includes(p.id));
      if(prop?.screen)return 'Keep the existing mark sharp and fixed to its surface through the insert.';
      return 'Hold detail on the marked subject. Keep its orientation and scale across the cut.';
    }
    if(moving)return moving+' · Let weight settle over the planted foot. Keep the stride phase through the boundary.';
    if(reach)return reach+' · Lead with the reaching arm, keeping wrist and elbow connected through the follow-through.';
    const rise=onStage(/^rise$/),seat=onStage(/^sit$/);
    if(rise)return rise+' · Load the feet before the hips leave the seat.';
    if(seat)return seat+' · Let the seat take the weight before the shoulders settle.';
    if(detail?.transition && !detail.previs_blocking && !range.keep)return text(detail.transition);
    if(c.camera.mode==='ots')return 'Keep the near shoulder soft and tied to its owner. Read the far eyes past it.';
    if(c.camera.mode==='close')return 'Hold focus on the near eye. Let only the scripted gaze shift change the expression.';
    if(range.keep)return 'Carry the last breath, posture and eyeline forward in the same frame.';
    if(c.camera.mode==='wide')return 'Keep the floor line and spacing between marks legible, even where silhouettes overlap.';
    if(c.camera.mode==='two')return 'Keep both eyelines aimed at their marked targets. Register a response only on its cue.';
    if(lines.length)return 'Keep the speaking mouth and the listening eyes distinct, on the established axis.';
    return 'Let the last shift of weight settle on the established mark without a second gesture.';
  }
  function voice(lines,c,part){
    if(part)return 'Keep the original audio span across the join. Never restart a syllable.';
    if(!lines.length)return '';
    // In the dorm's video call, "off" describes the physical room. The caller
    // is visible on the phone inside these authored inserts.
    if(c.authored && /^S03-BC0(?:02|05|07|09|11)$/.test(c.id) && c.camera.mode==='insert'
       && lines.every(l=>l.speaker==='엄마' && l.offScreen))
      return 'Sync only the caller on the phone display. Keep her voice on the phone speaker.';
    if(lines.every(l=>l.offScreen))return 'Voice stays outside the frame. Keep visible mouths at rest.';
    if(lines.some(l=>l.offScreen))return 'Keep each off-camera phrase on its own voice. Only on-camera words move visible lips.';
    if(lines.length>1)return new Set(lines.map(l=>l.speaker)).size===1 ?
      'Keep one voice across the phrases and respect the pauses between them.' :
      'Change voices only on the marked cues. Overlap only where scripted.';
    if(c.camera.mode==='insert')return 'Carry the assigned voice over the detail without adding a face.';
    const phrase=String(lines[0].text||'').trim();
    if(/[?？]$/.test(phrase))return 'Let the question finish cleanly. Leave the response to its own cue.';
    if(/(?:주세요|보세요|하세요|십시오)[.!…]*$/.test(phrase))return 'Aim the request at the existing eyeline. Give the last verb its full vowel.';
    if(/[!！]$/.test(phrase))return 'Let the first consonant carry the emphasis without stretching the tail.';
    return 'Follow the marked onset and release. Let the last syllable finish on the same breath.';
  }
  function panel(c,range,i,part,detail,extra){
    const lines=c.dialogue||[], link=extra ? '' : interaction(c);
    const task=extra || (!link ? performance(c,lines,detail,range) : '');
    const speech=voice(lines,c,part);
    return 'P'+pad(i+1)+' · SH'+pad(range.num)+' · '+framing(c,range,part)+' — '+
      [task,link,speech].filter(Boolean).join(' ');
  }
  function develop(data,episode,groups,limit){
    const plan=data.previs_plan||data.review_plan;
    const cuts=new Map((plan?.cuts||[]).map(c=>[c.id,c]));
    const items=new Map(data.items.filter(x=>x.leaf).map(x=>[x.id,x.conti]));
    if(!root.StudioPerformance && typeof require==='function')require('./studio-performance.js');
    const director=root.StudioPerformance;
    if(!director)throw Error('버전 2 연출 자료를 다시 불러오세요.');
    const tasks=limit===45 ? director.wanTasks(data,episode,groups) : null;
    return groups.map((g,index)=>{
      const no=data.script.scenes.findIndex(s=>s.id===g.scene_id)+1;
      const errors=[],ranges=root.StudioShotPlan.timeline(g.text,errors).ranges;
      const selected=g.shot_ids.map(id=>cuts.get(id));
      if(!no||errors.length||ranges.length!==selected.length||selected.some(c=>!c||c.sceneId!==g.scene_id))
        throw Error(g.id+' 콘티와 프리비즈의 컷 순서를 확인하세요.');
      // Re-importing another draft under an existing episode number must
      // not carry any role, named object or scripted reaction into it.
      const known=selected.every(c=>c.authored || episode==='2-3' && /^E03-S\d+-C\d+$/.test(c.id));
      const scene=known && director.scene(episode,no);
      const lines=[title,
        'Match P to the previs panel, SH to the timed shot. Do not speak or display these notes. Only scripted dialogue is spoken.',
        limit===30?'Keep the first pose readable immediately. Carry momentum through short cuts, leaving the final hold intact.':
          'Keep exposure, eyeline axis and ambient sound consistent across cuts. Preserve scripted pauses and the final hold.',
        groups[index-1]?.scene_id===g.scene_id?
          'Carry hand occupancy, props and light from the preceding clip into the listed opening angle. Do not replay the approach.':
          'Use the location reference for fixed landmarks and light direction. Keep the marked subject clear of foreground edges.',
        scene||'Keep the source of light on the same world side. Let scripted sounds come from the corresponding action, below the voices.'
      ];
      if(limit===45){
        const seconds=Math.ceil(g.generation_seconds);
        const cues=selected.flatMap(c=>items.get(c.id)?.dialogue||[]);
        const speakers=list(cues.flatMap(l=>l.speakers||[l.speaker]));
        const endAction=text(selected.at(-1)?.action||items.get(g.shot_ids.at(-1))?.content);
        const task=tasks?.[index] || (speakers
          ? speakers+' · Work toward the last scripted beat. Take the next cue from the partner or object that prompted it. Let each reply change how the listener approaches the next question.'
          : 'Let the next action follow from the visible result of the previous one. Keep the subject engaged with the scripted target throughout.');
        lines.splice(1,0,'SCENE TASK / '+task);
        lines.push('PLAYBACK / '+seconds+'s at natural speed. Keep all listed cue times.'+
          (seconds>g.generation_seconds?' From '+g.generation_seconds+'s to '+seconds+'s extend only the last framing, breath and room tone.':''));
        if(groups[index-1]?.scene_id===g.scene_id)lines.push('Match the last frame of @VIDEO1 for white balance, skin exposure, shadow density and light direction. Keep the same ambience and voice distance across the join.');
        const risk=g.motion?.level;
        if(risk==='complex'||risk==='handoff')lines.push('Read contact in real time. Preserve the approach, weight transfer, release and resulting support whenever specified, even across a cut.');
        if(!tasks&&endAction)lines.push('CLOSING CUE / '+endAction);
      }
      selected.forEach((c,i)=>{
        const part=c.id===g.continuation_shot_id ? g.continuation_part : 0;
        const extra=known && !part ? text(director.beat(episode,no,c)) : '';
        lines.push(panel(c,ranges[i],i,part,items.get(c.id),extra));
      });
      lines.push(endTitle);
      const block=lines.join('\n');
      const start=g.text.search(/^(?:ACTION\s*$|CUT\s+\d+\s*\[|[\d.]+\s*[–-]\s*[\d.]+s\s*—\s*SHOT )/m);
      if(start<0)throw Error(g.id+'에서 연출 지시를 붙일 시간표가 없습니다.');
      return {...g,...(limit===45?{wanAuthored:!!tasks}:{}),promptVersion:2,text:g.text.slice(0,start)+block+'\n\n'+g.text.slice(start)};
    });
  }
  function validate(prompt,version){
    const issue='연출 버전과 컷별 지시가 맞지 않습니다. 버전 비교에서 누락된 P 번호와 SH 번호를 확인하세요.';
    const sections=[...prompt.matchAll(/^DIRECTION V2\r?\n([\s\S]*?)^END DIRECTION V2[ \t]*\r?$/gm)];
    if(version===1)return /^(?:END )?DIRECTION V2\b/m.test(prompt)?issue:'';
    if(version!==2 || sections.length!==1 || (prompt.match(/^(?:END )?DIRECTION V2\b/gm)||[]).length!==2)return issue;
    const rows=sections[0][1].split(/\r?\n/).filter(l=>/^P\d+\b/.test(l));
    const ranges=root.StudioShotPlan.timeline(prompt,[]).ranges;
    return rows.length===ranges.length && rows.every((l,i)=>{
      const head='P'+pad(i+1)+' · SH'+pad(ranges[i].num)+' · ';
      return l.startsWith(head)&&l.slice(head.length).trim().length>0;
    })?'':issue;
  }
  root.StudioDirection={develop,validate,supportCue};
  if(typeof module==='object' && module.exports)module.exports=root.StudioDirection;
})(globalThis);
