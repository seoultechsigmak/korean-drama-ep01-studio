(function (root) {
  'use strict';

  const stage = Object.freeze({ width: 10, depth: 6 });
  const colors = ['#94b8eb', '#e6ad8e', '#99c7a8', '#dcabc7', '#ceb17a', '#aeb4e5', '#74c8ca', '#e9969f'];
  const projectCast = ['트랑', '나디아', '루카스', '아델', '시우', '준영', '미오', '장홍', '김 선생님', '정 선생님'];
  const nonVisual = /^(?:모두|다같이|일동|나레이션|내레이션|나레이터|해설|목소리)$/u;
  const objects = [
    ['휴대폰', /(?:휴대폰|핸드폰|스마트폰|휴대 전화)/u],
    ['사진', /(?:폴라로이드|가족사진|사진)/u],
    ['액자', /액자/u],
    ['꽃다발', /꽃다발/u],
    ['소포', /(?:소포|택배 상자|상자)/u],
    ['잡지', /잡지/u],
    ['가방', /가방/u],
    ['안경 케이스', /안경\s*케이스/u],
    ['필통', /필통/u],
    ['시계', /시계/u],
    ['노트북', /노트북/u],
    ['연필', /연필/u], ['지우개', /지우개/u], ['공책', /공책/u],
    ['볼펜', /볼펜/u],
    ['휴지', /휴지|티슈/u],
    ['지갑', /지갑/u],
    ['우산', /우산/u],
    ['립스틱', /립스틱/u],
    ['축구공', /축구공/u],
    ['컵', /(?:종이컵|커피 잔|찻잔|머그잔|컵)/u],
    ['식판', /식판/u],
    ['기타', /기타/u],
    ['편지', /(?:편지|카드)/u],
    ['책', /(?:책 한 권|(?<!공)책[을이의\s]|교재|노트(?!북)|책갈피)/u],
  ];
  const verbs = {
    enter: /(?:입장|등장|들어(?:온|오|와|서))/u,
    exit: /(?:퇴장|빠져나가|나간다|나갔|나가며|나가고|나간 뒤|밖으로 나가)/u,
    walk: /(?:걸어|걷|뛰|달려|다가|이동|나오|지나가|들어가)/u,
    sit: /(?:앉아|앉는|앉는다|앉았|앉고|착석)/u,
    rise: /(?:일어서|일어선|일어나|일어난)/u,
    gesture: /(?:손짓|손을 (?:흔들|번쩍|들)|가리키|끄덕|인사하|손바닥)/u,
    reach: /(?:내민다|뻗|집어|꺼내|줍|주워|건네|건넨|내려놓|올려놓|들어 올|누른|들고|컵을 든|잡)/u,
    transfer: /(?:건네|건넨|넘겨주|받아 들|건네받)/u,
    release: /(?:내려놓|올려놓|놓는다|놓고|떨어뜨|떨어트|떨어진)/u,
  };
  const bound = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
  const round = value => Math.round(value * 100) / 100;
  const unique = values => [...new Set(values)];

  const isActivity = text => !/(?:지는? 않|지 못|하지 못|려고만|는 척)/u.test(text);

  function namesInCast(row) {
    const raw = row.raw || row.text || '';
    if (row.sourceKind !== 'cast' && !/^[-*]?\s*(?:등장인물|인물|출연|CAST)\s*[:：]/iu.test(raw)) return [];
    return raw.replace(/^[-*]?\s*(?:등장인물|인물|출연|CAST)\s*[:：]\s*/iu, '')
      .split(/\s*[/,·&＆]\s*/u)
      .map(part => part.replace(/[（(][^）)]*[）)]/gu, '').trim())
      .filter(name => /^[\p{L}][\p{L}\p{N} .’'-]{0,23}$/u.test(name) && !nonVisual.test(name));
  }

  function namesInLine(line) {
    const names = Array.isArray(line.speakers) ? line.speakers : String(line.speaker || '').split(/\s*[&＆/]\s*/u);
    return names.filter(name => name && !nonVisual.test(name));
  }

  function actorMentions(text, names) {
    return names.flatMap(name => {
      const index = text.indexOf(name);
      if (index < 0 || /(?:사진|화면|그림|영상)\s*속\s*$/u.test(text.slice(0, index))) return [];
      const after = text.slice(index + name.length).replace(/^\s*씨/u, '');
      return [{ name, index, after }];
    }).sort((a, b) => a.index - b.index || b.name.length - a.name.length);
  }

  function sourceCue(rows, shot) {
    const found = (shot.conti?.source_paragraphs || []).map(id => rows.get(id)).filter(Boolean);
    return found.flatMap(row => {
      const text = row.text || row.raw || '';
      if (row.kind !== 'dialogue') return [text];
      return [...text.matchAll(/\(([^()]+)\)|（([^（）]+)）/gu)].map(match => match[1] || match[2]);
    }).filter(Boolean).join(' ').trim();
  }

  function sourceAction(text, named, dialogue) {
    const participants = actorMentions(text, named);
    const subjects = participants.filter(({ index, after }) => /^(?:이|가|은|는|과|와|도)(?=\s|[,.)]|$)/u.test(after)
      || (index <= 1 && /^(?:\s{2,}|[,：:\t\u3000])/u.test(after)));
    const recipientFor = cue => actorMentions(cue, named).find(({ after }) => /^(?:에게|한테|[을를]\s*(?:보|바라|쳐다|따라)|\s*(?:쪽|옆|곁|앞)(?:으로|에)?)/u.test(after))?.name || null;
    if (!subjects.length) return [{ names: unique(dialogue.filter(line => !line.off_screen).flatMap(namesInLine)), cue: text, recipient: recipientFor(text) }];
    const actions = [];
    let joint = [];
    for (const [index, subject] of subjects.entries()) {
      const next = subjects[index + 1];
      const clause = text.slice(subject.index, next?.index).trim();
      joint.push(subject.name);
      const suffix = clause.slice(subject.name.length).trim();
      if (next && /^(?:씨\s*)?[이가은는과와도,]?$/u.test(suffix)) continue;
      actions.push({ names: joint, cue: clause, recipient: recipientFor(clause) });
      joint = [];
    }
    return actions;
  }


  // A scene score belongs only to the exact approved text. A changed scene
  // falls back to a new blocking pass, without displacing later scenes.
  const signatures = {
    '2-1': ['3b18cd17','f50b4cd0','d50cc8ff','87412f8f','ae9ebade','e36b9722'],
    '2-2': ['3157d135','25614e9c','c5d3b385','531d02fd','a42733c8','fd18bb27'],
  };
  function signature(scene) {
    let h = 2166136261;
    for (const ch of scene.rows.map(row => row.raw.trim()).join('\n')) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return (h >>> 0).toString(16);
  }
  const kinds = {
    '휴대폰':'phone','사진':'photo','액자':'frame','소포':'parcel','잡지':'magazine','가방':'bag',
    '안경 케이스':'case','필통':'case','시계':'watch','노트북':'laptop','연필':'pencil','지우개':'eraser',
    '볼펜':'pen','휴지':'tissue','지갑':'wallet','우산':'umbrella','립스틱':'lipstick','축구공':'ball',
    '컵':'cup','식판':'tray','책':'book','공책':'notebook','편지':'photo',
  };
  const at = (x, y, facing = 0, pose = 'standing', visible = true) => ({x,y,facing,pose,visible});
  const direction = (a, b) => round(Math.atan2(b.x-a.x,b.y-a.y) * 180 / Math.PI);
  const clampX = n => bound(n,0.5,9.5);
  const seat = (score,x,y,angle) => score.set.push(['chair',x,y,0,angle + 180]);
  function floorPlan(scene, names, entries) {
    const title = scene.title;
    const classroom = /강의실|교실|열람실|세미나실/.test(title);
    const table = /카페|식당|커피숍|구내식|회의실/.test(title);
    const shop = /매장|상점|마트|가게|편의점/.test(title);
    const bench = /벤치/.test(title);
    const outdoor = bench || /거리|캠퍼스|운동장|잔디|광장|호수|학교 앞|공원|정문|건물 앞|도서관 앞/.test(title);
    const setting = classroom ? 'classroom' : table ? 'cafe' : shop ? 'store' : outdoor ? 'campus'
      : /복도|통로/.test(title) ? 'hallway' : /밤|심야/.test(title) ? 'room-night' : 'room';
    const setup = {classroom:'Student desks face the teaching area. Keep the side aisle clear for entrances.',
      cafe:'Keep the speakers at the same table, seated on their established sides. Preserve the aisle.',
      store:'Shoppers face the same counter, with the clerk on the far side.',
      campus:bench?'Keep the bench fixed and preserve the open path beside it.':'Hold the travel direction along the open path.',
      hallway:'Keep the doorway and the direction of travel consistent.'};
    const score = {setting,layout:setup[setting] || 'Keep the established geography and screen direction.',cast:Object.create(null),set:[],props:Object.create(null),beats:[]};
    if (classroom) score.set.push(['board',5,0.15,0.8,0,3.8],['window',8.3,0.15,1]);
    if (!outdoor) score.set.push(['door',1,0.16,0]);
    if (shop) score.set.push(['counter',5,2.45,0],['shelf',7.2,0.2,0]);
    if (bench) score.set.push(['bench',5,2.7,0,180,3.6]);
    if (/생활관|침실|기숙사/.test(title)) score.set.push(['bed',8.5,1.9,0],['desk',5,0.7,0]);
    let students = 0;
    const staff = n => /선생님|교수|강사|점원|직원|사장/.test(n);
    const count = names.filter(n => !staff(n)).length;
    for (const name of names) {
      const first = entries.find(e => e.speakers.includes(name) || e.actions.some(a => a.names.includes(name)));
      const late = first && verbs.enter.test(first.cue);
      const sitting = first && verbs.sit.test(first.cue) && !/앉(?:는|고|으)/.test(first.cue);
      const i = students, row = Math.floor(i/4), col = i%4;
      const offset = col-(Math.min(count-4*row,4)-1)/2;
      let x = 5 + offset * 1.32, y = 2.5 + row*1.7 + 0.18*Math.abs(offset), angle = -offset*35;
      let pose = 'standing';
      if (staff(name)) {
        x = shop ? 5.2 : 3.3; y = shop ? 1.65 : 0.92; angle = 13;
      } else {
        students++;
        if (classroom) {
          y = 2.95 + row*1.68; angle = 180;
          score.set.push(['desk',x,y-.68,0,0,1.29,.71]);
          seat(score,x,y,angle);
        } else if (table) {
          if (!col) score.set.push(['table',5,2.44+row*2.3,0,0,3.03,1.05]);
          x=5+(col%2 ? 0.72 : -0.72); y=1.48+row*2.3+(col>1?1.92:0);
          angle = col>1?180:0;
          seat(score,x,y,angle);
        } else if (bench) {
          y=2.7; angle=0; x=5+offset;
        } else if (shop) { y=3.6; angle=180; }
        if ((classroom || table || bench || sitting) && !late && !/서 있|걸어|뛰어/.test(first?.cue)) pose='seated';
      }
      score.cast[name]=[round(x),round(y),angle,pose,!late];
    }
    return score;
  }

  function autoScore(scene, shots, known) {
    const rows = new Map(scene.rows.map(row => [row.id,row]));
    const seen = new Set();
    const entries = shots.map(shot => {
      const lines = shot.conti.dialogue;
      const key = shot.conti.source_paragraphs.join(',');
      const cue = seen.has(key) ? '' : sourceCue(rows,shot);
      seen.add(key);
      return {cue,lines,speakers:unique(lines.filter(l=>!l.off_screen).flatMap(namesInLine))};
    });
    const explicit = unique([...scene.rows.flatMap(namesInCast),...entries.flatMap(e=>e.speakers)]);
    const mentioned = entries.flatMap(e=>sourceAction(e.cue,known,e.lines).flatMap(a=>[...a.names,a.recipient]));
    const names = unique([...explicit,...mentioned.filter(Boolean)]).filter(n=>!nonVisual.test(n) &&
      (explicit.includes(n) || !explicit.some(longer=>longer.endsWith(' '+n))));
    for (const e of entries) e.actions=sourceAction(e.cue,names,e.lines);
    const score=floorPlan(scene,names,entries);
    const actors=new Map(names.map(n=>[n,at(...score.cast[n])]));
    let previous=[], lastMode='', held=0;
    for(const [i,e] of entries.entries()){
      const {cue,speakers,lines,actions}=e;
      const action=actions[0];
      const talking=speakers[0], who=talking || action?.names[0];
      const other=n=>n!==who && actors.get(n)?.visible;
      const called=names.find(n=>other(n)&&lines.some(l=>l.display_text.includes(n)));
      const partner=called || [action?.recipient,...(entries[i+1]?.speakers||[]),...(entries[i-1]?.speakers||[]),...previous,...names].find(other);
      const move=Object.create(null),hand=Object.create(null),act=Object.create(null),state=Object.create(null);
      const opt={move,hand,act,state};
      const active=unique([...speakers,...actions.flatMap(a=>a.names)]);
      const pair = /두 사람|둘이|나란히|함께/.test(cue);
      if(pair && !active.length) active.push(...names.filter(n=>actors.get(n).visible).slice(0,2));
      const props=objects.filter(([,pattern])=>pattern.test(cue)).map(([n])=>n);
      const reaction=/놀라|미소|표정|눈물|윙크|웃|당황|멋쩍|시선이|기침|재채기/.test(cue);
      let travelling=false;
      if(isActivity(cue)){
        for(const n of active){
          const a=actors.get(n);
          if(!a)continue;
          const phrase=actions.find(v=>v.names.includes(n))?.cue || cue;
          if(verbs.enter.test(phrase) && !a.visible){
            score.cast[n]=[1,.65,15,'standing',false];
            a.visible=true; a.pose='standing'; travelling=true;
          }else if(verbs.exit.test(phrase)){
            a.x=1;a.y=.65;a.visible=false;a.pose='standing';travelling=true;
          }else if(verbs.sit.test(phrase)){
            [a.x,a.y,a.facing]=score.cast[n]; a.pose='seated';
          }else if(verbs.rise.test(phrase)){a.pose='standing';}
          else if(verbs.walk.test(phrase)){
            const dest=actors.get(action?.recipient);
            const dx=dest && !pair ? dest.x+(a.x<dest.x?-1:1)-a.x : /왼쪽/.test(phrase)?-1.45:1.45;
            a.x=clampX(a.x+dx);a.pose='standing';travelling=true;a.facing=dx<0?-70:70;
          }
          if(travelling || a.pose!==score.cast[n][3] || verbs.sit.test(phrase))move[n]=[a.x,a.y,a.facing,a.pose,a.visible];
          if(travelling) act[n]='walk';
          else if(verbs.reach.test(phrase)||/보여|찾|뒤지/.test(phrase)) act[n]='reach';
          else if(reaction)act[n]='react';
          else if(verbs.gesture.test(phrase))act[n]='gesture';
        }
        for(const p of props){
          if(!score.props[p]) score.props[p]=[kinds[p] || 'item',false];
          const owner=who || previous[0] || names[0];
          const actor=actors.get(owner);
          if(!actor)continue;
          if(verbs.release.test(cue))hand[p]=[actor.x,actor.y+(actor.facing===180?-.62:.62),.87];
          else if(verbs.transfer.test(cue) && !/건네받|받아 들/.test(cue) && partner) hand[p]=partner;
          else if(!/없|찾지 못/.test(cue)) hand[p]=owner;
          if(p==='우산' && /펴|펼|쓰고/.test(cue))state[p]='open';
        }
      }
      const available=names.filter(n=>actors.get(n).visible);
      let subjects=active.length?active:available.slice(0,2);
      if(subjects.length===1 && partner && !subjects.includes(partner))subjects=[...subjects,partner];
      let mode=subjects.length>2?'group':subjects.length===2?'two':'medium';
      const detail=props.find(p=>hand[p] && !['가방','책'].includes(p)) || props.find(p=>hand[p]);
      const same=subjects.length===previous.length && subjects.every(n=>previous.includes(n));
      if(!i || travelling || verbs.sit.test(cue) || verbs.rise.test(cue)){
        mode='wide'; if(!i)subjects=unique([...subjects,...available]);
      }else if(reaction && who && !verbs.transfer.test(cue)){mode='close';subjects=[who];}
      else if(detail && !lines.length && /이름표|꺼내|찾|뒤지|화면|보여|적힌/.test(cue) && !pair){
        mode='insert';subjects=[detail];
      }else if(same && lastMode==='two' && held<2 && !travelling){mode='hold';}
      else if(subjects.length===2 && talking && !verbs.transfer.test(cue) && (held>=2 || /바라보|쳐다/.test(cue)))mode='ots';
      if(mode==='hold')held++;else {lastMode=mode;held=0;}
      if(score.setting==='classroom' && ['wide','two','group'].includes(mode) &&
          subjects.some(n=>actors.get(n)?.pose==='seated')){
        opt.yaw=mode==='wide'?153:169;
        opt.pitch=mode==='wide'?19:11;
      }
      const direction=cue ? 'Action from the script (silent): “'+cue+'”.' :
        talking && partner ? talking+' addresses '+partner+'. Keep the listener’s reaction silent.' :
        'Keep the established eyelines and natural breathing.';
      score.beats.push([mode,subjects,direction,opt]);
      previous=subjects;
    }
    return score;
  }

  // Y grows towards the audience. Width is measured in metres at the
  // subject plane. The player and prompt use this same optical axis.
  const lens = {
    wide:['공간 전체숏','wide establishing shot',56,4.85,11],
    group:['그룹숏','ensemble shot',48,3.95,8],
    two:['투숏','two-shot',39,3.02,5],
    medium:['미디엄숏','medium shot',34,2.14,4],
    close:['클로즈업','close-up',25,1.42,2],
    ots:['어깨너머숏','over the shoulder',31,2.14,5],
    insert:['소품 인서트','insert',27,1.08,40],
  };
  const eyeHeight = pose => pose==='seated'?1.17:pose==='ground'?.75:1.57;
  const deg = n=>n*Math.PI/180;
  const projectX = (obj,cam) => (obj.x-cam.targetX)*Math.cos(deg(cam.yaw))-(obj.y-cam.targetY)*Math.sin(deg(cam.yaw));
  function cameraFor(mode, names, cast, props, opt, last) {
    if(mode==='hold' && last)return {...last,held:true};
    const selected=names.map(n=>cast.find(a=>a.name===n)).filter(Boolean);
    const insert=mode==='insert' && props.find(p=>p.label===names[0]);
    if(!lens[mode] || (mode==='insert' && !insert))mode='medium';
    let targets=insert?[insert]:selected.length?selected:cast.filter(a=>a.visible);
    const [hero,second]=targets;
    const [framing,en,fov,width,pitch]=lens[mode];
    let yaw=mode==='wide'?-14:mode==='insert'?16:mode==='group'?12:-9;
    if(hero && second && mode==='ots'){
      const axis=direction(hero,second);
      yaw=axis+(axis>0?-29:29);
    }else if(hero && !insert && ['medium','close'].includes(mode)){
      const facing=hero.facing;
      yaw=Math.abs(facing)>120?(facing>0?151:-151):bound(facing*.58,-42,42);
    }else if(hero && second && mode==='two'){
      const axis=direction(hero,second);
      yaw=axis+(axis>=0?-90:90);
      yaw+=yaw>0?-10:10;
    }
    yaw=opt.yaw??yaw;
    const focus=mode==='ots'||mode==='medium'||mode==='close'?targets.slice(0,1):targets;
    const pts=focus.flatMap(p=>p.fromVisible && !insert?[p,{x:p.fromX,y:p.fromY}]:[p]);
    const middle=(values,fallback)=>values.length?(Math.min(...values)+Math.max(...values))/2:fallback;
    let targetX=middle(pts.map(a=>a.x),5),targetY=middle(pts.map(a=>a.y),3);
    if(mode==='ots' && second){
      targetX+=(second.x-targetX)*.14;
      targetY+=(second.y-targetY)*.14;
    }
    const faceHeights=focus.flatMap(a=>[eyeHeight(a.pose),eyeHeight(a.fromPose)]);
    const eye=middle(faceHeights,1.4);
    const drop={wide:.41,group:.27,two:.2,medium:.17,ots:.13,close:.047};
    const targetZ=insert?insert.z+(insert.kind==='laptop'?.17:.065):eye-(drop[mode]||0);
    const projected=pts.map(p=>Math.abs(projectX(p,{targetX,targetY,yaw})));
    const margin=mode==='wide'?1.98:mode==='group'?1.55:1.24;
    const span=opt.span??(insert?width:Math.max(width,...projected.map(n=>n*2+margin)));
    return {
      mode,framing,en,held:false,subjectIds:targets.map(t=>t.id),targetX:round(opt.targetX??targetX),
      targetY:round(opt.targetY??targetY),targetZ:round(opt.targetZ??targetZ),
      span:round(span),yaw:round(yaw),pitch:opt.pitch??pitch,fov:opt.fov??fov,zoom:1,
      motion:'static',track:false,overlay:false,
    };
  }

  function setProp(prop,value,cast) {
    prop.visible=value!==false;
    prop.holderId=null;
    if(Array.isArray(value)) [prop.x,prop.y,prop.z=0]=value;
    if(typeof value==='string') prop.holderId=cast.find(a=>a.name===value)?.id??null;
  }
  function follow(props,cast) {
    const occupied=new Map();
    for(const p of props){
      const a=cast.find(a=>a.id===p.holderId);
      if(!a)continue;
      const facing=deg(a.facing);
      const slot=occupied.get(a.id)||0;
      occupied.set(a.id,slot+1);
      const head=p.attachPoint==='head',back=p.attachPoint==='back';
      const right=head||back?0:(slot%2?-.26:.26);
      const forward=head?0:back?-.3:p.forwardOffset??.38;
      p.hand=right<0?'left':'right';
      p.x=round(a.x+right*Math.cos(facing)+forward*Math.sin(facing));
      p.y=round(a.y-right*Math.sin(facing)+forward*Math.cos(facing));
      p.z=round(p.holderHeight??(eyeHeight(a.pose)+(head?.13:a.pose==='standing'?-.4:-.26))+(p.heightOffset||0));
      p.facing=a.facing;
    }
  }
  function initialState(scene,score) {
    const cast=Object.entries(score.cast).map(([name,start],i)=>({
      id:scene.id+'-B'+(i+1),name,color:colors[(projectCast.includes(name)?projectCast.indexOf(name):i+3)%colors.length],
      ...at(...start),
    }));
    const props=score.set.map(([kind,x,y,z=0,facing=0,width,depth,height,extra],i)=>({
      id:scene.id+'-F'+(i+1),type:'fixture',label:kind,kind,x,y,z,facing,width,depth,height,visible:true,...extra,
    }));
    for(const [label,[kind,x,y,z,extra]] of Object.entries(score.props)) {
      const prop={id:scene.id+'-P'+(props.length+1),label,type:'handheld',kind,x:5,y:3,z:.88,positioned:true,...extra};
      setProp(prop,typeof x==='number'?[x,y,z]:x,cast);
      props.push(prop);
    }
    follow(props,cast);
    return {cast,props};
  }

  function blocking(cut,opening) {
    const {camera}=cut;
    const subjects=new Set(camera.subjectIds);
    if(camera.mode==='insert') return cut.props.filter(p=>subjects.has(p.id)).map(p=>p.label+' in detail').join(', ');
    const actors=cut.cast.filter(a=>subjects.has(a.id) && (opening?a.fromVisible:a.visible));
    return actors.map(a=>{
      const pos=opening?{x:a.fromX,y:a.fromY}:a;
      const side=projectX(pos,camera)/camera.span;
      const placement=side<-.085?'left':side>.085?'right':'centre';
      const posture=opening?a.fromPose:a.pose;
      return {side,text:a.name+' '+(posture==='ground'?'seated on the ground':posture)+' '+placement};
    }).sort((a,b)=>a.side-b.side).map(o=>o.text).join(', ');
  }
  function applyDirection(shot,cut,subjects) {
    const c=shot.conti,cam=cut.camera;
    const names=subjects.join(' · ');
    const change=cam.held?'구도 유지':cam.mode==='insert'?'손과 소품의 정보':cam.mode==='wide'?'공간과 동선':
      cam.mode==='close'?'표정과 시선':cam.mode==='ots'?'상대 어깨 너머의 반응':'인물 사이의 시선과 행동';
    c.same_camera=cam.held;
    c.frame=(cam.held?'유지 · ':'')+cam.framing+(names?' · '+names:'');
    c.camera='수평 '+cam.yaw+'° · 내려보기 '+cam.pitch+'° · 화각 '+cam.fov+'°';
    c.transition=change;
    c.detail.relationship=cut.action;
    c.previs_blocking={opening:blocking(cut,true),closing:blocking(cut,false)};
    c.planning_focus=cut.focus;
    for(const line of c.dialogue) {
      const framed=cut.cast.some(a=>line.speakers.includes(a.name) && cam.subjectIds.includes(a.id));
      if(!framed && line.speakers.length) line.off_screen=true;
    }
    shot.framing=c.frame;
    shot.angle=c.camera;
    shot.title=c.frame;
    shot.production=cut.authored?'씬별 연출 설계':'대본 기반 연출 초안';
  }

  function timeline(scene,shots,score,authored) {
    const initial=initialState(scene,score);
    const clone=arr=>arr.map(a=>({...a}));
    const actors=clone(initial.cast),things=clone(initial.props);
    const find=n=>actors.find(a=>a.name===n);
    const thing=n=>things.find(p=>p.label===n);
    let last;
    const cuts=shots.map((shot,index)=>{
      const [mode,names,action,opt={}]=score.beats[index];
      const subjects=Array.isArray(names)?names:names.trim().split(/\s+/).filter(Boolean);
      const before=clone(actors),prior=clone(things);
      const lines=shot.conti.dialogue;
      const speakers=lines.flatMap(namesInLine);
      const acts=new Map();
      for(const [n,values] of Object.entries(opt.move||{})){
        const a=find(n);
        if(!a)continue;
        const [x,y,facing=a.facing,pose=a.pose,visible=a.visible]=values;
        if(Math.hypot(x-a.x,y-a.y)>.12)acts.set(n,'walk');
        else if(a.pose!==pose)acts.set(n,pose==='standing'?'rise':'sit');
        Object.assign(a,{x,y,facing,pose,visible});
      }
      const look=(name,target)=>{
        const a=find(name),dest=find(target)||thing(target);
        if(a && (dest || typeof target==='number'))a.facing=dest?direction(a,dest):target;
      };
      if(['two','ots','hold'].includes(mode) && subjects.length===2 && find(subjects[1]) &&
          !subjects.some(n=>acts.get(n)==='walk'||opt.act?.[n]==='walk')){
        look(subjects[0],subjects[1]);look(subjects[1],subjects[0]);
      }
      for(const [n,v] of Object.entries(opt.look||{}))look(n,v);
      for(const [key,value] of Object.entries(opt.hand||{})){
        const p=thing(key);
        if(!p)continue;
        const prev=actors.find(a=>a.id===p.holderId);
        if(prev)acts.set(prev.name,'reach');
        setProp(p,value,actors);
        if(p.holderId)acts.set(value,'reach');
      }
      for(const [key,value] of Object.entries(opt.state||{}))if(thing(key))thing(key).state=value;
      follow(things,actors);
      const cast=actors.map((a,i)=>{
        const b=opt.jump?a:before[i];
        return {...a,fromX:b.x,fromY:b.y,fromPose:b.pose,fromFacing:b.facing,fromVisible:b.visible,
          activity:opt.act?.[a.name]||acts.get(a.name)||(speakers.includes(a.name)?'speaking':speakers.length?'listen':'idle')};
      });
      const props=things.map((p,i)=>{
        const b=opt.jump?p:prior[i], start=b.visible?b:p;
        return {...p,fromVisible:b.visible,fromState:b.state,fromHolderId:b.holderId,fromHand:b.hand,
          fromX:start.x,fromY:start.y,fromZ:start.z,arcHeight:b.visible && b.holderId!==p.holderId?.085:0};
      });
      const camera=cameraFor(mode,subjects,cast,props,opt,last);
      last=camera;
      const focus=({insert:'prop',wide:'space',two:'reaction',close:'reaction',ots:'speaker'})[camera.mode]||'action';
      const cut={id:shot.id,sceneId:scene.id,number:shot.number,start:shot.start,end:shot.end,duration:shot.duration,
        authored,cast,props,camera,focus,layout:score.layout,action,cue:shot.conti.content,blackout:!!opt.blackout,rain:opt.rain,
        dialogue:lines.map(l=>({speaker:l.speaker,text:l.display_text??l.text,offScreen:!!l.off_screen}))};
      if(opt.directionKO){
        shot.conti.source_direction=shot.conti.content;
        shot.conti.content=shot.body=opt.directionKO;
      }
      applyDirection(shot,cut,subjects);
      cut.dialogue.forEach((l,i)=>{l.offScreen=!!lines[i].off_screen;});
      return cut;
    });
    return {scene:{...initial,id:scene.id,title:scene.title,authored,stage:{...stage,directed:true,setting:score.setting}},cuts};
  }
  function build(data) {
    const shots=(data?.items||[]).filter(i=>i.leaf);
    const sourceScenes=data?.script?.scenes||[];
    const known=unique([...projectCast,...sourceScenes.flatMap(s=>s.rows.flatMap(namesInCast)),
      ...shots.flatMap(s=>s.conti.dialogue.flatMap(namesInLine))]);
    const scenes=[],cuts=[];
    for(const [i,s] of sourceScenes.entries()){
      const group=shots.filter(shot=>shot.parent===s.id);
      if(!group.length)continue;
      const design=root.StudioScores?.[data.number]?.[i];
      const approved=!!design && s.title.includes(design.title) && design.beats.length===group.length
        && signatures[data.number]?.[i]===signature(s);
      const result=timeline(s,group,approved?design:autoScore(s,group,known),approved);
      scenes.push(result.scene);
      cuts.push(...result.cuts);
    }
    return {scenes,cuts};
  }
  root.StudioPrevisPlan=Object.freeze({build});
  if(typeof module==='object' && module.exports)module.exports=root.StudioPrevisPlan;
})(globalThis);
