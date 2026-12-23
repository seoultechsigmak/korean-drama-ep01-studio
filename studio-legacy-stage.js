// Non-destructive stage adaptation of the two original, pre-rendered episodes.
// Every cue keeps the original shot ID, duration and intended subjects.
(function (root) {
  'use strict';
  const names = {TRANG:'트랑',NADIA:'나디아',LUCAS:'루카스',ADELE:'아델',MIO:'미오',
    SIWOO:'시우',JUNYOUNG:'준영',ZHANGHONG:'장홍',TEACHER_JEONG:'정 선생님',TEACHER_KIM:'김 선생님'};
  const T='트랑', N='나디아', A='아델', L='루카스', S='시우', J='준영', K='김 선생님';
  const seat=(x,y,a=0)=>[x,y,a,'seated'];
  const stand=(x,y,a=0,on=true)=>[x,y,a,'standing',on];
  const enter=(x,y,a)=>stand(x,y,a,false);
  const held=(kind,name,attrs={})=>[kind,name,null,null,attrs];
  const sets = root.StudioScores;
  const [dorm,cafe,dining,library]=sets['2-1'];
  const [classroom]=sets['2-2'];
  const pond={set:root.StudioPondSet};
  function layout(id) {
    const room = {setting:'room-night',set:dorm.set};
    const classroomCast = {트랑:seat(5.55,1.98,5),나디아:seat(4.1,1.98,18),아델:seat(4.42,4.02,158),
      루카스:seat(5.75,4.02,177),'김 선생님':[7.52,2.55,-77]};
    const school={setting:'classroom',set:classroom.set,axisYaw:-32,cast:classroomCast,
      props:{노트:['notebook',5.55,2.62,.88],교재:['book',4.42,3.37,.88]}};
    switch(id) {
    case '1-1/S01':
      return {...school, cues:{
        2:{look:{[K]:T}},3:{move:{트랑:stand(6.94,1.88,-50)}},
        4:{look:{트랑:-59}},5:{move:{트랑:classroomCast[T],아델:stand(7.02,3.77,-71)}},
        7:{move:{아델:classroomCast[A],나디아:stand(6.87,1.49,-47)}},
        9:{move:{나디아:classroomCast[N],루카스:stand(7.07,3.79,-84)}},
        11:{move:{루카스:classroomCast[L]}}
      }};
    case '1-1/S02':
      return {setting:'lobby',axisYaw:-13,set:[['counter',2.54,1.72,0,0,4.14,.66,.92,{color:'#d8af81'}],
        ['shelf',1.42,.18,.28,0,.91,.3,1.88],['glass-entry',8.04,.12,0,0,3.13,.12,2.65]],
        cast:{'정 선생님':[2.11,1.07,42],트랑:[2.88,2.71,-143],나디아:[4.07,2.98,-114],아델:[4.67,3.9,-134],
          미오:[5.93,3.69,-136],루카스:[6.62,4.62,-120],장홍:[8.16,4.33,-118]},
        props:{장부:['book',2.13,1.72,1.01]},cues:{
          3:{act:{트랑:'reach',나디아:'reach'}},4:{move:{미오:[5.58,3.57,-69]}},
          7:{move:{루카스:[7.21,4.54,84]},act:{루카스:'wave'}},
          11:{move:{장홍:[7.69,4.48,-83]},act:{루카스:'reach',장홍:'reach'}}
        }};
    case '1-1/S03':
      return {...room,axisYaw:0,cast:{트랑:seat(3.74,1.88,65),나디아:seat(6.04,3.28,90)},
        props:{휴대폰:held('phone',T,{screen:['엄마'],photoPeople:['엄마']}),노트북:['laptop',6.68,3.41,.88]},
        inserts:{2:'휴대폰',5:'휴대폰',7:'휴대폰',9:'휴대폰',11:'휴대폰'},
        cues:{3:{look:{트랑:N}},4:{look:{나디아:T}},12:{hand:{휴대폰:[3.45,1.7,.63]}}}};
    case '1-1/S04':
      return {setting:'pond',axisYaw:4,set:[...pond.set,['bench',6.83,1.73,0,180,2.67,.65,.45]],
        cast:{트랑:[3.36,3.42,69],시우:seat(6.83,1.73,-55)},props:{책:held('book',S)},cues:{
          1:{move:{시우:stand(4.76,3.2,-78)}},9:{act:{트랑:'point'}},10:{move:{트랑:[4.86,3.17,90],시우:[6.18,3.2,87]}}
        }};
    case '1-1/S05':
      return {setting:'library',set:library.set,axisYaw:0,cast:{트랑:[1.64,5.24,82],시우:[2.72,5.09,78],
        아델:[6.22,4.89,-73],나디아:[7.21,4.97,-71],루카스:[8.19,5.3,-76],준영:[9.31,1.44,-45]},
        props:{책:held('book',S)},cues:{1:{move:{트랑:[2.44,5.14,86],시우:[3.51,5.06,75],아델:[5.02,4.94,-78],
          나디아:[6.02,4.95,-83],루카스:[7.12,5.1,-79]}},9:{move:{루카스:[6.87,5.58,-118]}},
          12:{look:{시우:J}},14:{move:{시우:[7.87,1.75,138]}},15:{act:{트랑:'reach'}}}};
    case '1-1/S06':
      return {...room,axisYaw:0,cast:{트랑:seat(4.02,4.24,-90),나디아:seat(6.62,1.41,-65)},
        props:{휴대폰:held('phone',T,{screen:'recording'})},
        cues:{2:{look:{트랑:27},act:{트랑:'wave'}},3:{blackout:true}}};
    case '1-2/S01':
      return {...school,cues:{
        2:{move:{트랑:stand(5.55,1.98,61)}},7:{move:{트랑:classroomCast[T]}},9:{move:{루카스:stand(5.75,4.02,119)}},
        16:{move:{트랑:stand(7.05,2,13),나디아:stand(5.05,1.71,78),아델:stand(5.15,4.54,60),루카스:[6.42,4.56,60]}},
        17:{move:{트랑:[7.64,4.79,0],나디아:[7.11,3.23,7]}},
        18:{move:{아델:[6.25,5.22,55],루카스:[7.06,5.19,156]}},
        20:{move:{트랑:enter(7.65,6.09,0),나디아:enter(7.27,6.13,0),아델:enter(7.56,6.09,0),루카스:enter(7.57,6.07,0)}}
      }};
    case '1-2/S02':
      return {setting:'canteen',axisYaw:4,set:dining.set,cast:{트랑:seat(3.54,2.12,22),아델:seat(4.76,2.12),미오:seat(5.94,2.12,-17),
        루카스:enter(2.2,5.81,124),장홍:enter(1.33,5.61,117)},
        props:{식판:['meal',3.54,2.85,.88],아델식판:['meal',4.76,2.85,.88],미오식판:['meal',5.94,2.85,.88],
          루카스식판:['tray',false],장홍식판:['tray',false]},
        inserts:{2:'식판'},cues:{
          9:{move:{루카스:stand(5.23,4.95,151),장홍:stand(3.83,5.06,161)},hand:{루카스식판:L,장홍식판:'장홍'}},
          10:{move:{루카스:seat(6.82,3.08,-90),장홍:seat(4.24,4.04,166)},hand:{루카스식판:[6.04,3.36,.88],장홍식판:[4.24,3.42,.88]}}
        }};
    case '1-2/S03':
      return {setting:'pond',axisYaw:0,set:pond.set,cast:{트랑:[1.31,3.25,81],나디아:[.43,3.12,82],
        시우:[6.99,2.57,-126],준영:enter(9.47,2.03,-75)},props:{기타:held('guitar',S),준영기타:['guitar',false]},
        inserts:{25:'준영기타'},cues:{1:{move:{트랑:[3.17,3.21,82],나디아:[2.13,3.1,84]}},
          4:{move:{시우:[5.78,2.71,-87]},hand:{기타:[6.48,2.16,.38]}},
          9:{move:{준영:stand(4.51,3.36,-85)},hand:{준영기타:J}},12:{act:{트랑:'reach',준영:'reach'}},
          24:{act:{나디아:'point'}},28:{act:{준영:'reach'}},34:{move:{시우:[8.92,2.67,90],준영:[7.7,2.99,88]},hand:{기타:S}}
        }};
    case '1-2/S04':
      return {setting:'room',set:[...dorm.set,['mirror',3.07,4.11,.9,90,.69,.12,.67]],
        cast:{트랑:seat(4.02,4.24,-90),나디아:[4.73,3.74,-59],아델:enter(6.93,5.57,-104)},axisYaw:-5,
        props:{립스틱:held('lipstick',N)},inserts:{3:'립스틱'},
        cues:{4:{move:{아델:stand(5.85,5.24,-118)}},7:{move:{나디아:[5.07,4.86,65]}},
          10:{yaw:31,lockYaw:true},12:{move:{아델:[6.79,5.24,85]}},14:{look:{아델:N}}}};
    case '1-2/S05':
      return {setting:'campus',set:[['glass-entry',4.86,.12,0,0,3.12,.12,2.54]],axisYaw:0,
        cast:{트랑:[3.11,2.94,71],나디아:[4.17,3.09,52],아델:[5.18,3.15,30],루카스:[6.92,3.24,-79]},props:{}};
    case '1-2/S06':
      return {setting:'concert',axisYaw:0,set:[
          ...cafe.set.filter(p=>p[0]==='chair'&&p[2]>2.1&&p[1]>2||p[0]==='table'&&p[1]===4.51),
          ['panel',5.3,1.26,0,0,5.24,1.72,.065,{color:'#744c39'}],
          ['panel',3.22,.91,.07,0,.56,.53,1.44,{color:'#2e2a30'}],
          ['panel',7.48,.91,.07,0,.56,.53,1.44,{color:'#2e2a30'}]
        ],
        cast:{시우:[5.39,1.5,13],준영:[6.46,1.47,-15],트랑:seat(2.46,3.68,105),나디아:seat(3.36,2.72,91),
          아델:seat(5.66,2.72,82),루카스:seat(6.56,3.68,146)},
        props:{기타:held('guitar',S),루카스컵:['cup',5.98,3.67,.88],준영컵:['cup',5.81,3.34,.88]},inserts:{31:'준영컵'},
        cues:{7:{act:{시우:'bend',준영:'bend'}},8:{move:{시우:[7.84,2.76,-90],준영:[6.94,2.42,-48]},hand:{기타:[5.3,1.36,.38]}},
          30:{hand:{루카스컵:L,준영컵:J},act:{루카스:'reach',준영:'reach'}},
          31:{hand:{루카스컵:[6.59,3.06,1.19],준영컵:[6.76,3.06,1.19]},span:1.3},
          32:{hand:{루카스컵:L,준영컵:J}}}};
    case '1-2/S07':
      return {...room,axisYaw:-90,cast:{트랑:seat(4.02,4.24,-90)},props:{사진:['photo',3.24,3.98,.88,{photoPeople:[T,N,S,J,A]}]},
        inserts:{4:'사진',6:'사진',8:'사진',10:'사진'},
        cues:{3:{hand:{사진:T}},6:{act:{트랑:'point'}},8:{act:{트랑:'point'}},11:{hand:{사진:[3.24,3.98,.88]}},12:{act:{트랑:'wave'}}}};
    }
  }
  function build(data,key) {
    const scenes=[],cuts=[];
    for (const scene of data.script.scenes) {
      const score=layout(key+'/'+scene.id);
      if (!score) return null;
      const shots=data.items.filter(s=>s.leaf && s.parent===scene.id).map(s=>{
        const c=s.conti;
        return {...s,start:c.detail.start,end:c.detail.end,conti:{...c,detail:{...c.detail},
          dialogue:c.dialogue.map(l=>({...l,speakers:l.speaker.split(/\s*[&＆/]\s*/)}))}};
      });
      score.beats=shots.map(({conti:c},index)=>{
        const n=index+1, d=c.detail;
        const subjects=d.subjects.map(id=>names[id]).filter(name=>score.cast[name]);
        const insert=score.inserts?.[n], opt={...score.cues?.[n]};
        let mode=d.camera_preset || (/어깨.*(너머|걸린)/.test(c.frame)?'ots':/전체|마스터|넓은 구도/.test(c.frame)?'wide':
          subjects.length>=3?'group':subjects.length===2?'two':/가까운/.test(c.frame)?'close':'medium');
        if(mode==='pair')mode='two';
        if(insert)mode='insert';
        if(mode==='ots' && subjects.length<2)mode='medium';
        if(!subjects.length&&!insert)subjects.push(T);
        if(mode==='insert' && !insert)mode='medium';
        if(insideSelfie(key,scene.id)&&!insert)opt.yaw=score.axisYaw;
        return [mode,insert?[insert]:subjects,c.content||d.action,opt];
      });
      const result=root.StudioPrevisPlan.timeline(scene,shots,score,true);
      for(const [i,c] of result.cuts.entries()) {
        if (c.camera.mode==='insert' && /휴대폰|사진/.test(score.inserts?.[i+1])) c.camera.overlay=true;
        if(key==='1-1' && scene.id==='S06' && i===1) {
          // The source shot pans from the selfie lens to the second bed and back.
          const marks=shots[i].conti.detail.camera_keys;
          const near=[4.02,4.24,1.1,-90,8,1.02,72], bed=[6.55,1.43,1.08,-53,5,4.2,43];
          c.camera.path=marks.map(({t},j)=>[(t-marks[0].t)/c.duration,
            ...[near,near,[4.56,3.49,.91,-72,13,1.82,70],bed,bed,[4.8,3.45,1.04,-70,10,2.2,65],near,near][j]]);
          c.camera.device='휴대폰';
        }
        if(key==='1-1' && scene.id==='S06' && i===2)c.blackoutAt=0;
      }
      if(insideSelfie(key,scene.id)) {
        // The phone stands on the desk for the whole vlog. Only photo inserts leave it.
        const base=result.cuts.filter(c=>c.camera.mode!=='insert')[3].camera;
        result.cuts.forEach((c,i)=>{if(c.camera.mode!=='insert')c.camera={...base,held:i>0&&result.cuts[i-1].camera.mode!=='insert'};});
      }
      const originals=data.items.filter(s=>s.leaf && s.parent===scene.id);
      result.cuts.forEach((c,i)=>{if(c.camera.lockFrame||insideSelfie(key,scene.id))root.StudioPrevisPlan.labelShot(originals[i],c);});
      scenes.push(result.scene);
      cuts.push(...result.cuts);
    }
    return {scenes,cuts};
  }
  const insideSelfie=(key,scene)=>key==='1-2' && scene==='S07';
  root.StudioLegacyStage={build};
})(globalThis);
