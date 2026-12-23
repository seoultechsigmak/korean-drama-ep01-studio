(function (root) {
  'use strict';

  const stage = Object.freeze({ width: 10, depth: 6 });
  const colors = ['#94b8eb', '#e6ad8e', '#99c7a8', '#dcabc7', '#ceb17a', '#aeb4e5', '#74c8ca', '#e9969f'];
  const projectCast = ['트랑', '나디아', '루카스', '아델', '시우', '준영', '미오', '장홍', '김 선생님', '정 선생님'];
  const nonVisual = /^(?:모두|다같이|일동|나레이션|내레이션|나레이터|해설|목소리)$/u;
  const objects = [
    ['휴대폰', /(?:휴대폰|핸드폰|스마트폰|휴대\s*전화)/u],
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
    ['컵', /(?:종이컵|커피\s*잔|찻잔|머그잔|(?<!월드)컵)/u],
    ['커피', /커피(?!\s*(?:잔|컵|숍|점|색))/u],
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
    transfer: /(?:건네|건넨|넘겨주|받아 들|건네받)|(?<=[을를]\s+)(?:준다|주며|주고|줬|주었)/u,
    release: /(?:내려놓|올려놓|놓는다|놓고|떨어뜨|떨어트|떨어진|놓친|놓치|놓쳤)/u,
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
    const found = [];
    for (const name of names.filter(Boolean)) {
      for (let index = text.indexOf(name); index >= 0; index = text.indexOf(name, index + name.length)) {
        if (/(?:사진|화면|그림|영상)\s*속\s*$/u.test(text.slice(0, index))) continue;
        const after = text.slice(index + name.length).replace(/^\s*씨/u, '');
        found.push({ name, index, after });
      }
    }
    return found.sort((a, b) => a.index - b.index || b.name.length - a.name.length)
      .filter((p, i, all) => !i || p.index >= all[i-1].index + all[i-1].name.length);
  }

  function sourceCue(rows, shot) {
    const found = (shot.conti?.source_paragraphs || []).map(id => rows.get(id)).filter(Boolean);
    return found.flatMap(row => {
      const text = row.text || row.raw || '';
      if (row.kind !== 'dialogue') return [text];
      return [...text.matchAll(/\(([^()]+)\)|（([^（）]+)）|\[([^\[\]]+)\]/gu)].map(match => match[1] || match[2] || match[3]);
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
    '컵':'cup','커피':'cup','음료':'cup','카페라떼':'cup','홍차':'cup','식판':'tray','책':'book','공책':'notebook','편지':'photo',
  };
  const at = (x, y, facing = 0, pose = 'standing', visible = true) => ({x,y,facing,pose,visible});
  const direction = (a, b) => round(Math.atan2(b.x-a.x,b.y-a.y) * 180 / Math.PI);
  const clampX = n => bound(n,0.5,9.5);
  const seat = (score,x,y,angle) => score.set.push(['chair',x,y,0,angle + 180]);
  function floorPlan(scene, names, entries) {
    const title = scene.title;
    const bench = /벤치/.test(title);
    const pond = /붕어방|연못|호수/.test(title);
    const room = /밤|심야|야간/.test(title) ? 'room-night' : 'room';
    // A landmark in the heading need not be the actual set. In particular,
    // 학교 앞 카페 is indoors while 생활관 앞 and 도서관 외부 are outdoors.
    const setting = /복도|통로/.test(title) ? 'hallway' : /로비/.test(title) ? 'lobby' :
      /카페|커피숍|회의실/.test(title) ? 'cafe' : /식당|구내식/.test(title) ? 'canteen' :
      /매장|상점|마트|가게|편의점|올리브영/.test(title) ? 'store' :
      /(?:기숙사|생활관)\s*(?:앞|외부|밖)/.test(title) ? 'dorm-front' :
      /도서관\s*(?:앞|외부|밖|정문)/.test(title) ? 'library-front' :
      /도서관|열람실/.test(title) ? 'library' : /강의실|교실|세미나실/.test(title) ? 'classroom' :
      /잔디밭|붕어방.*잔디/.test(title) ? 'lawn' : pond ? 'pond' : /운동장|축구장/.test(title) ? 'field' :
      /생활관|침실|기숙사/.test(title) ? room :
      bench||/거리|캠퍼스|잔디|광장|학교 앞|공원|정문|건물 앞|건물 밖/.test(title) ? 'campus' : room;
    const dorm=setting.startsWith('room') && /생활관|침실|기숙사/.test(title);
    const outdoor=['dorm-front','library-front','campus','pond','lawn','field'].includes(setting);
    const classroom=setting==='classroom'||setting==='library';
    const table=setting==='cafe'||setting==='canteen';
    const shop=setting==='store';
    const dormLayout='Balcony at the end of a narrow central aisle. Twin beds by the window, desks against both walls, bathroom door at right.';
    const setup = {classroom:'Daylight windows behind the far seats, one shared table. Board on the short right wall. Preserve the side entrance.',
      library:'Library stacks at left, long study desk by the windows and a separate desk on the right. Keep the same seats.',
      canteen:'Long table with white chairs, red window wall behind and row of serving counters on the right.',
      lawn:'Keep the open lawn clear, with trees and dark red sculptures at the edge.',
      pond:'Maintain the shoreline behind the lawn and leave the footpath clear. Keep the water on the same side.',
      field:'Keep the field and the direction of play fixed across angles.',
      cafe:'Keep the speakers at the same table, seated on their established sides. Preserve the aisle.',
      store:'Shoppers face the same counter, with the clerk on the far side.',
      campus:bench?'Keep the bench fixed and preserve the open path beside it.':'Hold the travel direction along the open path.',
      hallway:'Keep the doorway and the direction of travel consistent.'};
    const score = {setting,layout:setup[setting] || 'Keep the established geography and screen direction.',cast:Object.create(null),set:[],props:Object.create(null),beats:[]};
    // Reuse approved furniture only. A different script has its own props,
    // actions, cast and timing, even when it takes place in the same room.
    const first=root.StudioScores?.['2-1'], second=root.StudioScores?.['2-2'];
    const template=dorm?first?.[0]:({
      cafe:first?.[1],canteen:first?.[2],library:first?.[3],field:first?.[4],
      classroom:second?.[0],pond:root.StudioPondSet&&{set:root.StudioPondSet,axisYaw:0},lawn:second?.[1],store:second?.[2]
    })[setting];
    if(template){
      const fixtures=dorm&&root.StudioSetParts?.dorm||template.set;
      score.set=fixtures.map(part=>[...part]);
      score.axisYaw=template.axisYaw??template.beats.find(b=>b[0]==='wide')?.[3]?.yaw??0;
      if(dorm)score.layout=dormLayout;
    }else{
      if(classroom)score.set.push(['board',5,0.15,0.8,0,3.8],['window',8.3,0.15,1]);
      if(setting==='library-front'&&root.StudioSetParts?.libraryEntrance)
        score.set.push(...root.StudioSetParts.libraryEntrance);
      if(!outdoor)score.set.push(['door',setting==='hallway'?3.3:1,.16,0]);
      if(shop)score.set.push(['counter',5,2.45,0],['shelf',7.2,0.2,0]);
      if(dorm)score.set.push(['bed',8.5,1.9,0],['desk',5,0.7,0]);
    }
    const seatRow=score.set.find(p=>p[0]==='bench')||['bench',5,2.7,0,180,3.6];
    if(bench&&!score.set.includes(seatRow))score.set.push(seatRow);
    const chairs=score.set.filter(p=>p[0]==='chair');
    if(table&&chairs.length>3)chairs.splice(3,0,...chairs.splice(0,1));
    let students = 0, crew = 0;
    const staff = n => /선생님|교수|강사|점원|직원|사장/.test(n);
    const count = names.filter(n => !staff(n)||dorm).length;
    for (const name of names) {
      const first = entries.find(e => e.speakers.includes(name) || e.actions.some(a => a.names.includes(name)));
      // A single paragraph may describe an arrival and a different actor already seated.
      const firstCue = first?.actions.find(a => a.names.includes(name))?.cue || '';
      const late = verbs.enter.test(firstCue);
      const sitting = verbs.sit.test(firstCue) && !/앉(?:는|고|으)/.test(firstCue);
      const i = students, row = Math.floor(i/4), col = i%4;
      const offset = col-(Math.min(count-4*row,4)-1)/2;
      let x = 5 + offset * 1.32, y = 2.5 + row*1.7 + 0.18*Math.abs(offset), angle = -offset*35;
      let pose = 'standing';
      if (staff(name) && !dorm) {
        if(template&&setting==='classroom')[x,y,angle]=[7.52,2.55,-77];
        else if(template&&shop)[x,y,angle]=template.cast['점원']||[5.2,1.65,13];
        else if(template&&table)[x,y,angle]=[3.38,4.87,155];
        else {x=shop?5.2:3.3;y=shop?1.65:.92;angle=13;}
        // Two members of staff never stand on the same mark.
        x=clampX(x-(x>5?-.8:.8)*crew++);
      } else {
        students++;
        if(template && (classroom||table||dorm)){
          const mark=chairs[i];
          if(mark){
            x=mark[1];y=mark[2];angle=turn(mark[4]??0,180);
          }else{
            x=clampX((dorm?4.6:3.35)+(i-chairs.length)%4*(dorm?.54:1.03));
            y=dorm?1.95+Math.floor((i-chairs.length)/4)*.85:5.18;
          }
        } else if (classroom) {
          y = 2.95 + row*1.68; angle = 180;
          score.set.push(['desk',x,y-.68,0,0,1.29,.71]);
          seat(score,x,y,angle);
        } else if (table) {
          if (!col) score.set.push(['table',5,2.44+row*2.3,0,0,3.03,1.05]);
          x=5+(col%2 ? 0.72 : -0.72); y=1.48+row*2.3+(col>1?1.92:0);
          angle = col>1?180:0;
          seat(score,x,y,angle);
        } else if (bench) {
          y=seatRow[2]; angle=turn((seatRow[4]||0)===0&&seatRow[2]>3.5?180:0,0); x=seatRow[1]+offset*.8;
        } else if (shop) { y=3.6; angle=180; }
        if ((classroom || table || bench || sitting) && !late && !/서 있|걸어|뛰어/.test(firstCue)
          && (!template || bench || chairs[i] || !classroom&&!table&&!dorm)) pose='seated';
      }
      if(dorm&&template&&pose==='standing'){
        x=4.48+(i%2)*1.04;
        y=2.58+.38*(i%2)+Math.floor(i/2)*1.2;
        angle=i%2?-53:53;
      }
      if(pond&&!bench&&sitting)pose='ground';
      score.cast[name]=[round(x),round(y),angle,pose,!late];
    }
    if(dorm&&template){
      score.deskSeats=new Map(names.slice(0,chairs.length).map((name,i)=>{
        const [,x,y,,facing]=chairs[i];
        return [name,[x,y,turn(facing??0,180)]];
      }));
    }
    return score;
  }

  // Find a real support surface in the current set for a prop put down.
  // Work in furniture-local space so side desks and short ends also work.
  function putDown(score,actor,cue,parked) {
    const x=actor.x+.54*Math.sin(deg(actor.facing)),y=actor.y+.54*Math.cos(deg(actor.facing));
    const floor=[round(x),round(y),.025];
    if(/바닥|땅에|떨어|잔디|놓친|놓치|놓쳤/.test(cue))return floor;
    let point=floor,best=1.35;
    for(const [kind,cx,cy,z=0,facing=0,width=1.4,depth=.8,height=.78] of score.set){
      if(!['desk','table','counter'].includes(kind))continue;
      const c=Math.cos(deg(facing)),s=Math.sin(deg(facing));
      const dx=actor.x-cx,dy=actor.y-cy;
      const u=dx*c-dy*s,v=dx*s+dy*c;
      for(const offset of [0,.28,-.28,.56,-.56]){
        const a=bound(u+offset,-width/2+.18,width/2-.18);
        const b=bound(v,-depth/2+.15,depth/2-.15);
        const X=round(cx+a*c+b*s),Y=round(cy-a*s+b*c);
        const busy=[...parked.values()].some(p=>Array.isArray(p)&&Math.hypot(p[0]-X,p[1]-Y)<.22);
        const cost=Math.hypot(X-actor.x,Y-actor.y)+(busy?.33:0);
        if(cost<best){point=[X,Y,round(z+height+.09)];best=cost;}
      }
    }
    return point;
  }

  // Read requirements directly from the script, including objects the automatic
  // blocking pass cannot place. Never derive a requirement from a rendered mark.
  const scriptObjects = [
    ...objects,
    ['문', /(?<![가-힣])(?:현관|출입|방|유리)?문(?=[을이는]|[\s,.]|$)/u],
    ['물병', /(?:생수병|물병)/u],
    ['음료', /음료(?:수)?(?!\s*컵)/u],
    ['수건', /수건/u],
    ['젓가락', /젓가락/u],
    ['숟가락', /숟가락/u],
    ['접시', /접시/u],
    ['열쇠', /열쇠/u],
  ];
  const contact = /(?<handoff>건네\s*받|건네|건넨|건넸|건넬|전달|넘겨\s*(?:주|준|줬)|받아\s*(?:들|든)|(?<=[을를]\s+)(?:준다|주며|주고|줬|주었))|(?<drop>놓친|놓치|놓쳤|떨어뜨|떨어트|떨어지|떨어졌|떨어진다|낙하|떨군|떨구)|(?<pickup>줍|주워|주운|주웠|집어|집는|집은|집었|들어\s*올)/gu;
  // People and things the lists above do not name. They must be staged or reported, never dropped.
  const roles = /(?<![가-힣])(?:직원|점원|종업원|알바생|아르바이트생|배달원|손님|행인|경비원|기사|주인|사장님?|의사|간호사|교수님?|선생님|할머니|할아버지|아저씨|아주머니|아이|남학생|여학생|학생|남자|여자|친구)(?=(?:이|가|은|는|에게|한테)(?:\s|[,.]|$))/gu;
  const notObjects = /^(?:손|고개|자리|시선|말|몸|팔|머리|목소리|다리|발|눈|어깨|얼굴|한숨|기회|이름|글|글씨|문구|사람|아무|무언가|뭔가|그것|이것|저것|모습|표정|용기|힘|도움|박수|인사|답|신호|눈길|영향|눈치|주의|소식|위로|안부|버스|기차|지하철|택시|수업|시간|순간|전화|음악|소리|빈자리|창문|문)$/u;
  const heldObject = /([가-힣]{2,8})[을를]\s+(?:(?:양손|한 손|두 손|손)[에으]로?\s+)?(?:들고|든 채|꺼내|꺼낸|건네|건넨|준다|주며|집어|내려놓|올려놓|놓친|떨어뜨|떨어트)/gu;
  const givenObject = /([가-힣]{2,8})[을를]\s+[가-힣 ]{1,14}?(?:에게|한테)\s+(?:건네|건넨|준다|주며|내민)/gu;
  const placedObject = /(?:위|옆|앞|안|바닥)에는?\s+(?:[가-힣]+\s+)?([가-힣]{2,8})[이가]\s+(?:놓여|있|굴러|떨어져)/gu;
  function sceneObjects(text, names) {
    const known = scriptObjects.filter(([n, pattern]) => n !== '문' && !objects.some(o => o[0] === n) && pattern.test(text));
    const found = new Set();
    for (const pattern of [heldObject, givenObject, placedObject]) for (const [, noun] of text.matchAll(pattern)) {
      if (notObjects.test(noun) || names.some(n => n.includes(noun)) || (noun + '이').match(roles)) continue;
      if (scriptObjects.some(([, p]) => p.test(noun + ' '))) continue;
      found.add(noun);
    }
    return [...known, ...[...found].map(n => [n, new RegExp(n, 'u')])];
  }
  function scriptNeeds(cue, known, speakers, extra = []) {
    const people = new Set(), props = new Set(), actions = [];
    for (const sentence of cue.split(/[.!?…;\n]+/u)) {
      const actors = actorMentions(sentence, known);
      for (const a of actors) if (!/^의/u.test(a.after)) people.add(a.name);
      for (const [role] of sentence.matchAll(roles))
        if (!known.some(n => n.endsWith(role))) people.add(role);
      const items = [...scriptObjects, ...extra.filter(e => !scriptObjects.includes(e))].flatMap(([name, pattern]) =>
        [...sentence.matchAll(new RegExp(pattern.source, 'gu'))].map(m => ({name, index:m.index}))
      ).sort((a,b) => a.index - b.index);
      for (const item of items) props.add(item.name);
      let lastContact = 0;
      for (const match of sentence.matchAll(contact)) {
        const context = sentence.slice(lastContact, match.index);
        const tail = sentence.slice(match.index).split(/[,，]/u)[0];
        if (!isActivity(tail) || /(?:말|인사|위로|안부|소식|시선|도움|힘|눈길|용기|기회|영향|답|박수|신호|눈치|주의|버스|기차|지하철|수업|시간|순간)[을를]?\s*$/u.test(context)) continue;
        const type = match.groups.handoff ? 'handoff' : match.groups.drop ? 'drop' : 'pickup';
        const before = actors.filter(a => a.index < match.index);
        const subject = before.filter(a => /^(?:이|가|은|는|도|께서)(?=\s|[,)]|$)/u.test(a.after)).at(-1)?.name
          || (speakers.length === 1 ? speakers[0] : '');
        const recipient = before.filter(a => a.index >= lastContact && /^(?:에게|한테|께(?!서)|[으]?로부터)/u.test(a.after)).at(-1)?.name || '';
        const prop = items.filter(item => item.index < match.index).at(-1)?.name || '';
        const receiving = /건네\s*받|받아/u.test(match[0]);
        const from = type === 'pickup' ? '' : receiving ? recipient : subject;
        const to = type === 'drop' ? '' : type === 'pickup' || receiving ? subject : recipient;
        actions.push({type, prop, from, to});
        lastContact = match.index + match[0].length;
      }
    }
    return {people:[...people], props:[...props], actions};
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
    const text=entries.map(e=>e.cue).join('\n');
    const extra=sceneObjects(text,[...known,...names]),placeable=[...objects,...extra];
    // Two approved interiors were drawn without their entrance. Add it only when a script uses it.
    if(['canteen','store'].includes(score.setting) && !score.set.some(p=>p[0]==='door') && scriptObjects.find(o=>o[0]==='문')[1].test(text))
      score.set.push(['door',2.6,5.94,0,180,1.06,.12,2.12,{cutaway:true}]);
    const actors=new Map(names.map(n=>[n,at(...score.cast[n])]));
    const seats=new Map(names.map(n=>[n,score.deskSeats?.get(n)||[...score.cast[n]]]));
    const propMarks=new Map();
    const door=score.set.find(p=>p[0]==='door');
    const entryX=door?bound(door[1],.65,9.35):1, entryY=door?bound(door[2],.65,5.35):.65;
    let previous=[], lastMode='', held=0;
    for(const [i,e] of entries.entries()){
      const {cue,speakers,lines,actions}=e;
      const action=actions[0];
      const talking=speakers[0], who=talking || action?.names[0];
      const other=n=>n!==who && actors.get(n)?.visible;
      const called=names.find(n=>other(n)&&lines.some(l=>l.display_text.includes(n)));
      const partner=called || [action?.recipient,...(entries[i+1]?.speakers||[]),...(entries[i-1]?.speakers||[]),...previous,...names].find(other);
      const move=Object.create(null),hand=Object.create(null),act=Object.create(null),state=Object.create(null);
      const opt={move,hand,act,state,scriptNeeds:scriptNeeds(cue, unique([...known,...names]), speakers, extra)};
      const active=unique([...speakers,...actions.flatMap(a=>a.names)]);
      const pair = /두 사람|둘이|나란히|함께/.test(cue);
      if(pair && !active.length) active.push(...names.filter(n=>actors.get(n).visible).slice(0,2));
      const props=placeable.filter(([,pattern])=>pattern.test(cue)).map(([n])=>n);
      const reaction=/놀라|미소|표정|눈물|윙크|웃|당황|멋쩍|시선이|기침|재채기/.test(cue);
      let travelling=false;
      if(isActivity(cue)){
        for(const n of active){
          const a=actors.get(n);
          if(!a)continue;
          const phrase=actions.find(v=>v.names.includes(n))?.cue || cue;
          const entering=verbs.enter.test(phrase)&&!a.visible;
          const previousPose=a.pose;
          let moving=entering;
          if(entering){
            score.cast[n]=[entryX,entryY,direction({x:entryX,y:entryY},a),'standing',false];
            a.visible=true;a.pose='standing';
          }
          if(verbs.exit.test(phrase)){
            a.x=entryX;a.y=entryY;a.visible=false;a.pose='standing';moving=true;
          }else if(verbs.sit.test(phrase)){
            [a.x,a.y,a.facing]=seats.get(n);
            a.pose=score.setting==='pond'&&!/벤치/.test(scene.title)?'ground':'seated';
          }else if(verbs.rise.test(phrase)){a.pose='standing';}
          else if(!entering&&verbs.walk.test(phrase)){
            const dest=actors.get(action?.recipient);
            const dx=dest && !pair ? dest.x+(a.x<dest.x?-1:1)-a.x : /왼쪽/.test(phrase)?-1.45:1.45;
            a.x=clampX(a.x+dx);a.pose='standing';moving=true;a.facing=dx<0?-70:70;
          }
          if(moving || a.pose!==previousPose || verbs.sit.test(phrase))move[n]=[a.x,a.y,a.facing,a.pose,a.visible];
          if(moving){act[n]='walk';travelling=true;}
          else if(verbs.reach.test(phrase)||/보여|찾|뒤지/.test(phrase)) act[n]='reach';
          else if(reaction)act[n]='react';
          else if(verbs.gesture.test(phrase))act[n]='gesture';
        }
        for(const p of props){
          if(!score.props[p]) score.props[p]=[kinds[p] || 'item',false];
          const pattern=placeable.find(([name])=>name===p)[1];
          const action=actions.find(a=>pattern.test(a.cue));
          const phrase=action?.cue||cue;
          const owner=action?.names[0]||who||previous[0]||names[0];
          const actor=actors.get(owner);
          if(!actor||/없|찾지 못/.test(phrase))continue;
          const recipient=action?.recipient||partner;
          if(verbs.release.test(phrase)){
            const drop = opt.scriptNeeds.actions.find(a => a.type==='drop' && a.prop===p);
            if(!propMarks.has(p) && drop?.from){
              opt.offeredBy??=Object.create(null);
              opt.offeredBy[p]=drop.from;
            }
            propMarks.delete(p);
            hand[p]=putDown(score,actor,phrase,propMarks);
          }else if(verbs.transfer.test(phrase)){
            const receiving=/건네받|받아 들/.test(phrase);
            hand[p]=receiving?owner:recipient||owner;
            // The camera partner can be an inferred bystander, not necessarily
            // the giver. Only stage an initial hand when the script names it.
            const transfer = opt.scriptNeeds.actions.find(a => a.type==='handoff' && a.prop===p);
            if(!propMarks.has(p) && transfer?.from && transfer.to && transfer.from!==transfer.to){
              opt.offeredBy??=Object.create(null);
              opt.offeredBy[p]=transfer.from;
              hand[p]=transfer.to;
            }
          }
          else if(verbs.reach.test(phrase)||/집는|쥐|꺼낸|드는|받는|받고|받는다|마신|마시|들어올/.test(phrase))hand[p]=owner;
          else if(!propMarks.has(p))hand[p]=putDown(score,actor,phrase,propMarks);
          // Looking at an existing object does not transfer it to the viewer.
          if(hand[p]!==undefined)propMarks.set(p,hand[p]);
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
      if(score.axisYaw!==undefined && mode==='wide'){
        opt.yaw=score.axisYaw;
        opt.pitch=score.setting.startsWith('room')?9:18;
        if(!i)opt.span=score.setting.startsWith('room')?5.25:7.1;
      }else if(score.axisYaw===undefined && score.setting==='classroom' && ['wide','two','group'].includes(mode) &&
          subjects.some(n=>actors.get(n)?.pose==='seated')){
        opt.yaw=mode==='wide'?153:169;
        opt.pitch=mode==='wide'?19:11;
      }
      const note=cue ? 'Action from the script (silent): “'+cue+'”.' :
        talking && partner ? talking+' addresses '+partner+'. Keep the listener’s reaction silent.' :
        'Keep the established eyelines and natural breathing.';
      score.beats.push([mode,subjects,note,opt]);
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
    const pts=focus.flatMap(p=>p.fromVisible?[p,{x:p.fromX,y:p.fromY}]:[p]);
    const middle=(values,fallback)=>values.length?(Math.min(...values)+Math.max(...values))/2:fallback;
    let targetX=middle(pts.map(a=>a.x),5),targetY=middle(pts.map(a=>a.y),3);
    if(mode==='ots' && second){
      targetX+=(second.x-targetX)*.14;
      targetY+=(second.y-targetY)*.14;
    }
    const faceHeights=focus.flatMap(a=>[eyeHeight(a.pose),eyeHeight(a.fromPose)]);
    const eye=middle(faceHeights,1.4);
    const drop={wide:.41,group:.27,two:.2,medium:.17,ots:.13,close:.047};
    const targetZ=insert?(insert.z+(insert.fromVisible?insert.fromZ:insert.z))/2+
      (insert.kind==='laptop'?.17:insert.kind==='board'?.65:.065):eye-(drop[mode]||0);
    const projected=pts.map(p=>Math.abs(projectX(p,{targetX,targetY,yaw})));
    const margin=mode==='wide'?1.98:mode==='group'?1.55:1.24;
    const span=opt.span??(insert?width:Math.max(width,...projected.map(n=>n*2+margin)));
    return {
      mode,framing,en,held:false,subjectIds:targets.map(t=>t.id),targetX:round(opt.targetX??targetX),
      targetY:round(opt.targetY??targetY),targetZ:round(opt.targetZ??targetZ),
      span:round(span),yaw:round(yaw),pitch:opt.pitch??pitch,fov:opt.fov??fov,zoom:1,
      motion:opt.motion??'static',track:false,overlay:false,...(opt.lockFrame&&{lockFrame:true}),
    };
  }

  const turn = (to,from) => ((to-from+540)%360)-180;

  // Same perspective as cameraView in the player. At any depth the available
  // width is span minus the projected displacement towards the camera.
  function optics(cam) {
    const sx=Math.sin(deg(cam.yaw)), sy=Math.cos(deg(cam.yaw));
    const sz=Math.sin(deg(cam.pitch)), cz=Math.cos(deg(cam.pitch));
    const f=2*Math.tan(deg(cam.fov)/2);
    return (x,y,z)=>{
      const dx=x-cam.targetX, dy=y-cam.targetY, dz=z-cam.targetZ;
      const path=dx*sx+dy*sy;
      return {u:dx*sy-dy*sx, v:(dz*cz-path*sz)*16/9, near:f*(path*cz+dz*sz)};
    };
  }

  // Keep a master eyeline for the scene. Pick coverage for each uninterrupted
  // setup as a whole, including moves under a held camera. A close-up must
  // also leave a legal route to the next setup on the same side of the line.
  const markKey=p=>p.id+'@'+p.x+','+p.y;

  function alignCameras(cuts,axisYaw,beats,orders=null) {
    const shots=[],locked=new Set();
    for(const [i,c] of cuts.entries()){
      if(beats[i][3]?.lockYaw||beats[i][3]?.lockFrame)locked.add(c);
      if(!c.camera.held || !shots.length)shots.push([]);
      shots.at(-1).push(c);
    }
    if(!shots.length)return;
    const master=axisYaw??(shots.find(s=>s[0].camera.mode==='wide')||shots[0])[0].camera.yaw;
    let previous=[];
    for(const [index,shot] of shots.entries()){
      const cam=shot[0].camera, {mode,subjectIds}=cam;
      const portrait=['close','medium','ots'].includes(mode);
      const marks=[],foreground=[];
      const save=(cut,start)=>{
        const points=[];
        for (const [i,id] of subjectIds.entries()){
          const item=cut.cast.find(a=>a.id===id)||cut.props.find(p=>p.id===id);
          if(!item || !(start?item.fromVisible:item.visible))continue;
          const {fromX,fromY,fromPose,fromZ}=item;
          points.push({id,x:start?fromX:item.x,y:start?fromY:item.y,
            z:item.name?eyeHeight(start?fromPose:item.pose):(start?fromZ:item.z),
            actor:!!item.name,shoulder:i>0&&mode==='ots',facing:start?item.fromFacing:item.facing});
        }
        marks.push(points);
        foreground.push(cut.cast.filter(a=>!subjectIds.includes(a.id)&&(start?a.fromVisible:a.visible))
          .map(a=>[start?a.fromX:a.x,start?a.fromY:a.y,eyeHeight(start?a.fromPose:a.pose)]));
      };
      save(shot[0],true);
      for(const cut of shot)save(cut,false);
      const candidates=[];
      const yaws=new Set(cam.lockFrame?[cam.yaw]:[cam.yaw,master]);
      const range=portrait?132:84;
      if(!cam.lockFrame)for(let d=-range;d<=range;d+=6)yaws.add(round(turn(master+d,0)));
      for(const yaw of yaws){
        if(Math.abs(turn(yaw,master))>range && !(locked.has(shot[0])&&yaw===cam.yaw))continue;
        const project=optics({...cam,yaw});
        let span=cam.span;
        const frames=marks.map(points=>points.map(p=>{
          const {u,v,near}=project(p.x,p.y,p.z);
          if(p.shoulder){
            // The near actor's shoulder must actually touch the frame.
            span=Math.max(span,Math.abs(u)/.49+near);
          }else{
            // Reserve headroom, feet on wides, and the full start/end of a
            // prop transfer instead of cutting directly to the final mark.
            const head=p.actor?.165:.075;
            const top=project(p.x,p.y,p.z+head);
            span=Math.max(span,(Math.abs(u)+head)/.45+near,Math.abs(top.v)/.455+top.near);
            if(mode==='wide'||!p.actor){
              const foot=project(p.x,p.y,p.actor?0:p.z-head);
              span=Math.max(span,Math.abs(foot.v)/.46+foot.near);
            }
          }
          return {...p,u,v,near};
        }));
        // The director set this frame by hand, foreground and crop included.
        if(cam.lockFrame)span=cam.span;
        let loss=(turn(yaw,cam.yaw)/38)**2+((span-cam.span)/1.5)**2;
        if(locked.has(shot[0])&&cam.yaw!==yaw)loss+=1e5;
        if(mode==='insert')loss+=(turn(yaw,master)/36)**2;
        if(mode==='wide')loss+=(turn(yaw,cam.yaw)/9)**2;
        if(portrait)loss+=(Math.max(0,Math.abs(turn(yaw,master))-73)/13)**2;
        for(const [frameIndex,frame] of frames.entries()){
          for(const p of frame)p.screen=p.u/Math.max(.1,span-p.near);
          // Keep the lens clear of people outside the focal pair. Evaluate
          // every held mark, including the arrival of a server or classmate.
          // An actor crossing a wide master remains visible during the walk.
          if(mode!=='insert' && mode!=='wide')for(const mark of foreground[frameIndex]){
            const ob=project(...mark), scale=span-ob.near;
            if(scale<.1)continue;
            for(const p of frame){
              if(!p.actor||p.shoulder||ob.near<=p.near+.07)continue;
              const dx=Math.abs(ob.u-p.screen*scale);
              const up=(ob.v-p.v*scale/Math.max(.1,span-p.near))*9/16;
              if(up<-.24||up>1.14||dx>.5)continue;
              loss+=(Math.max(0,.46-dx)/.073)**2/frames.length;
            }
          }
          const hero=frame[0];
          if(portrait && hero?.actor && !hero.shoulder){
            const off=Math.abs(turn(hero.facing,yaw));
            // A turning head can enter from profile, but its reaction must
            // resolve towards the lens by the end of a close-up.
            loss+=(Math.max(0,off-72)/5)**2*(frame===frames.at(-1)?2:.3)/frames.length;
            const gaze=Math.sin(deg(hero.facing-master)), view=Math.sin(deg(hero.facing-yaw));
            if(Math.abs(gaze)>.32 && gaze*view<0)loss+=6/frames.length;
          }
          if(mode==='two'){
            for(const p of frame)loss+=(Math.max(0,Math.abs(turn(p.facing,yaw))-99)/13)**2/frames.length;
          }
          for(const [j,p] of frame.entries())for(let k=0;k<j;k++){
            const q=frame[k];
            const across=projectX(p,{yaw:master,targetX:q.x,targetY:q.y});
            const gap=p.screen-q.screen;
            if(Math.abs(across)>.25 && across*gap<=0)loss+=12/frames.length;
            if(orders && orders.get(markKey(p)+'|'+markKey(q))*gap<=0)loss+=220;
            if(p.shoulder){
              loss+=((Math.abs(gap)-.41)/.11)**2/frames.length;
            }else{
              const separation=Math.abs(gap)*Math.max(.1,span-Math.max(q.near,p.near));
              loss+=(Math.max(0,.46-separation)/.09)**2/frames.length;
            }
          }
        }
        const start=frames[0],end=frames.at(-1);
        let prior, best=index?Infinity:0;
        for(const prev of previous){
          const delta=Math.abs(turn(yaw,prev.yaw));
          if(delta>86 && !cam.lockFrame)continue;
          let cost=prev.cost+(Math.max(0,delta-46)/21)**2;
          if(cost>=best)continue;
          // A shared pair must retain its actual projected left/right order,
          // even when the two actors sit almost in line with the master.
          for(const [j,p] of start.entries())for(let k=0;k<j;k++){
            const q=start[k], a=prev.end.find(v=>v.id===p.id), b=prev.end.find(v=>v.id===q.id);
            if(!a||!b||Math.hypot(p.x-a.x,p.y-a.y)>.1||Math.hypot(q.x-b.x,q.y-b.y)>.1)continue;
            const old=a.screen-b.screen, next=p.screen-q.screen;
            if(old*next<0 && Math.min(Math.abs(old),Math.abs(next))>.01)cost+=200;
          }
          if(cost<best){prior=prev;best=cost;}
        }
        candidates.push({yaw,span:Math.ceil(span*100)/100,frames,end,cost:loss+best,prior});
      }
      previous=candidates;
    }
    let chosen=previous.reduce((a,b)=>a.cost<=b.cost?a:b);
    const path=[];
    while(chosen){path.unshift(chosen);chosen=chosen.prior;}
    if(!orders){
      // Preserve established pairs through intervening inserts and singles.
      // A new mark creates a new key, allowing an actor to cross in shot.
      const seen=new Map(), established=new Map();
      for(const angle of path)for(const frame of angle.frames){
        for(const [j,p] of frame.entries())for(let k=0;k<j;k++){
          const q=frame[k],gap=p.screen-q.screen;
          if(Math.abs(gap)<.015)continue;
          const forward=markKey(p)+'|'+markKey(q),back=markKey(q)+'|'+markKey(p);
          if(!seen.has(forward)){seen.set(forward,gap);seen.set(back,-gap);}
          else if(seen.get(forward)*gap<0){
            established.set(forward,seen.get(forward));established.set(back,seen.get(back));
          }
        }
      }
      if(established.size)return alignCameras(cuts,axisYaw,beats,established);
    }
    for(const [i,angle] of path.entries()){
      for(const c of shots[i])Object.assign(c.camera,{yaw:angle.yaw,span:angle.span});
    }
  }

  // Dolly back only as far as necessary to keep the contact and the
  // travelling object inside 16:9. One adjustment per uninterrupted setup.
  function frameInteractions(cuts) {
    const setups=[];
    for(const cut of cuts){
      if(!cut.camera.held||!setups.length) setups.push([]);
      setups.at(-1).push(cut);
    }
    for(const setup of setups){
      let required=0;
      for(const cut of setup){
        const cam=cut.camera;
        if(cam.lockFrame || cam.path || cam.distance!=null || !Number.isFinite(cam.span))continue;
        const project=optics(cam),zoom=(cam.zoom||1)*(/push|pull/.test(cam.motion)?1.08:1);
        const include=(x,y,z,pad=.065)=>{
          const {u,v,near}=project(x,y,z);
          const span=near+zoom*Math.max(Math.abs(u)+pad,Math.abs(v)+pad*16/9)/.46;
          if(Number.isFinite(span))required=Math.max(required,span);
        };
        for(const p of cut.props){
          const changed=p.fromVisible && p.visible && p.fromHolderId!==p.holderId && (p.fromHolderId||p.holderId);
          const event=(cut.events||[]).some(e=>e.prop===p.id && e.kind!=='point');
          if(p.type==='fixture' || (!event && !changed && !p.path))continue;
          const size=p.kind==='ball'?.14:p.kind==='tray'?.22:p.kind==='book'?.125:.075;
          const height=p.kind==='ball'?.135:p.kind==='cup'?.09:.025;
          const points=p.path||[[0,p.fromX,p.fromY,p.fromZ],[1,p.x,p.y,p.z]];
          for(const [,x,y,z] of points){
            include(x,y,z);
            include(x,y,z+height,size);
          }
          if(p.arcHeight)include((p.fromX+p.x)/2,(p.fromY+p.y)/2,(p.fromZ+p.z)/2+p.arcHeight+height,size);
        }
        for(const e of cut.events||[]){
          if(e.prop || !e.to)continue;
          const partner=cut.cast.find(a=>a.id===e.to);
          if(partner)include(partner.x,partner.y,eyeHeight(partner.pose)-.2,.19);
        }
      }
      if(required>0)for(const cut of setup){
        cut.camera.span=Math.max(cut.camera.span,Math.ceil(required*100)/100);
      }
    }
    return cuts;
  }

  // Drama coverage. One cut is one camera setup: over-shoulder reverses,
  // singles, listener close-ups, hand inserts and a few wides. Beats that need
  // no new picture stay in the running setup. A search over the whole scene
  // picks the setups, so neighbours differ and nobody swaps screen sides.
  const phoneTake = /유튜브 채널|셀카|셀프 ?카메라|브이로그|라이브 방송/;
  const emotive = /놀라|미소|표정|눈물|윙크|웃|당황|멋쩍|머뭇|망설|한숨|긴장|부끄|수줍|실망|감동|설레|기침|재채기|smil|surpris|hesitat|laugh|embarrass|nervous|sigh|tear|react/i;
  function directCoverage(cuts,title='',authored=false) {
    const fixed=c=>c.camera.lockFrame||c.camera.path||c.camera.overlay||c.camera.device||c.blackout;
    if(!cuts.length||cuts.every(c=>c.camera.held||fixed(c)))return cuts;
    if(phoneTake.test(title)){
      if(authored)return cuts;
      // The phone is the camera. It stays at arm's length in one take.
      const all=cuts.flatMap(c=>c.cast.filter(a=>a.visible));
      if(!all.length)return cuts;
      const middle=k=>(Math.min(...all.map(a=>a[k]))+Math.max(...all.map(a=>a[k])))/2;
      const first=cuts[0].cast.filter(a=>a.visible),lead=first[0]||all[0];
      const heads=all.map(a=>eyeHeight(a.pose)),wide=Math.max(...all.map(a=>a.x))-Math.min(...all.map(a=>a.x));
      const yaw=round(first.length>1?turn(Math.atan2(first.reduce((n,a)=>n+Math.sin(deg(a.facing)),0),first.reduce((n,a)=>n+Math.cos(deg(a.facing)),0))*180/Math.PI,0):lead.facing);
      const kind=first.length>1?'two':'medium',[framing,en]=lens[kind];
      const base={mode:kind,framing,en,held:false,subjectIds:unique((first.length?first:[lead]).map(a=>a.id)).slice(0,3),
        targetX:round(middle('x')),targetY:round(middle('y')),targetZ:round((Math.min(...heads)+Math.max(...heads))/2-.14),
        span:round(Math.max(1.7,wide+1.25)),yaw,pitch:4,fov:55,zoom:1,motion:'static',track:false,overlay:false,lockFrame:true};
      cuts.forEach((c,i)=>{c.camera={...base,held:i>0};});
      return cuts;
    }
    const eye=(a,start)=>eyeHeight(start?a.fromPose:a.pose);
    const spot=(a,start)=>({id:a.id,x:start?a.fromX:a.x,y:start?a.fromY:a.y,z:a.name?eye(a,start):(start?a.fromZ:a.z)+.05,
      facing:start?a.fromFacing:a.facing,actor:!!a.name});
    // Every point a handed, dropped or thrown object passes through.
    const travel=p=>{
      const ends=[...(p.fromVisible||p.arcHeight?[spot(p,true)]:[]),spot(p,false)];
      const way=(p.path||[]).map(([,x,y,z])=>({id:p.id,x,y,z:z+.05}));
      if(p.arcHeight&&ends.length>1)for(const t of [.25,.5,.75])way.push({id:p.id,x:p.fromX+(p.x-p.fromX)*t,y:p.fromY+(p.y-p.fromY)*t,
        z:p.fromZ+(p.z-p.fromZ)*t+p.arcHeight*Math.sin(Math.PI*t)+.08});
      // An umbrella that opens must show its canopy.
      if(p.kind==='umbrella'&&p.state==='open')way.push({id:p.id,x:p.x,y:p.y,z:p.z+.95});
      return [...ends,...way];
    };
    const at2=(p,cam,project)=>{const q=project(p.x,p.y,p.z),room=cam.span-q.near;return {u:q.u/room,v:q.v/room,room};};
    const angle=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y)*180/Math.PI;
    const beats=cuts.map((cut,index)=>{
      const seen=cut.cast.filter(a=>a.visible||a.fromVisible), here=cut.cast.filter(a=>a.visible);
      const by=id=>seen.find(a=>a.id===id);
      const chosen=cut.camera.subjectIds.map(by).filter(Boolean);
      const talk=unique(cut.dialogue.filter(l=>!l.offScreen).flatMap(l=>seen.filter(a=>namesInLine(l).includes(a.name))));
      const moving=seen.filter(a=>a.fromVisible!==a.visible||Math.hypot(a.x-a.fromX,a.y-a.fromY)>.3);
      const touched=cut.props.filter(p=>p.type!=='fixture'&&p.visible&&((cut.events||[]).some(e=>e.prop===p.id&&e.kind!=='point')||
        p.path||p.kind==='umbrella'&&!p.fromVisible||p.fromVisible&&p.fromHolderId!==p.holderId));
      const hands=unique(touched.flatMap(p=>[p.fromHolderId,p.holderId]).map(by).filter(Boolean));
      const insert=cut.camera.mode==='insert'&&cut.props.find(p=>p.id===cut.camera.subjectIds[0]);
      const need=insert?[]:unique([...talk,...hands,...(talk.length||hands.length?[]:chosen.slice(0,1)),...moving.filter(a=>chosen.includes(a))]);
      const hero=talk[0]||chosen[0]||need[0]||here[0]||seen[0];
      const faces=(a,b)=>Math.abs(turn(a.facing,angle(a,b)));
      const others=here.filter(a=>a!==hero);
      const partner=hero&&(chosen.find(a=>a!==hero&&a.visible)||others.filter(a=>faces(hero,a)<50).sort((a,b)=>Math.hypot(a.x-hero.x,a.y-hero.y)-Math.hypot(b.x-hero.x,b.y-hero.y))[0]);
      return {cut,index,seen,here,chosen,talk,moving,touched,insert,need,hero,partner,mood:emotive.test(cut.cue+' '+cut.action)};
    });
    function options(b){
      const {cut,seen,here,hero,partner,need,touched,insert}=b,out=[];
      if(fixed(cut)||!hero&&!insert)return [{camera:cut.camera,cost:0,kind:cut.camera.mode,hero:cut.camera.subjectIds[0],fixed:true}];
      const contact=touched.flatMap(travel);
      const people=list=>list.flatMap(a=>[...(a.fromVisible?[spot(a,true)]:[]),...(a.visible?[spot(a,false)]:[])]);
      function add(kind,list,yaw,pitch,fov,base,cost,{over,points,aim}={}){
        yaw=round(turn(yaw,0));
        const main=points||people(list), all=[...main,...contact];
        if(!main.length)return;
        const mid=v=>(Math.min(...v)+Math.max(...v))/2;
        const focus=over?people([list[0]]):main;
        let x=mid(focus.map(p=>p.x)),y=mid(focus.map(p=>p.y)),z=mid(focus.map(p=>p.z));
        let span=base;
        const cam={targetX:x,targetY:y,targetZ:z,span,yaw,pitch,fov};
        const rx=Math.cos(deg(yaw)),ry=-Math.sin(deg(yaw));
        if(over){
          // Listener's shoulder on one edge, the speaker on the other third.
          const face=spot(list[0],false),back=spot(over,false);
          const q=optics(cam)(back.x,back.y,back.z),side=Math.sign(q.u)||1;
          let found;
          for(span=base;span<=base+1.1&&!found;span+=.1)for(const shift of [.08,.13,.18]){
            const move=side*shift*span, edge=(q.u-move)*side/Math.max(.1,span-q.near);
            if(edge<.3||edge>.47||span-q.near<.62)continue;
            found={span:round(span),move};break;
          }
          if(!found)return;
          span=cam.span=found.span;x+=rx*found.move;y+=ry*found.move;
          cam.targetX=x;cam.targetY=y;cam.targetZ=face.z-span*.055;
        }else if(list.length===1&&!points){
          const look=Math.sin(deg(hero.facing-yaw));
          const move=(Math.abs(look)>.3?Math.sign(look)*.09:0)*span;
          cam.targetX=x+=rx*move;cam.targetY=y+=ry*move;cam.targetZ=z-span*.075;
        }else if(!points)cam.targetZ=z-(kind==='wide'?.38:.2);
        for(const p of all){
          const q=optics(cam)(p.x,p.y,p.z),top=optics(cam)(p.x,p.y,p.z+(p.actor?.16:.05));
          const edge=over?.485:.43;
          span=Math.max(span,Math.abs(q.u)/edge+q.near,Math.abs(q.v)/.45+q.near,Math.abs(top.v)/.47+top.near);
        }
        if(span>base*(over?1.2:kind==='wide'?2.3:kind==='close'?1.18:1.5)&&!['two','group'].includes(kind))return;
        cam.span=Math.ceil(span*100)/100;
        cost+=(cam.span/Math.max(base,.1)-1)*(kind==='wide'?.6:1.4);
        const project=optics(cam),d=cam.span/(2*Math.tan(deg(fov)/2));
        const lx=cam.targetX+Math.sin(deg(yaw))*d*Math.cos(deg(pitch)),ly=cam.targetY+Math.cos(deg(yaw))*d*Math.cos(deg(pitch));
        const lz=cam.targetZ+d*Math.sin(deg(pitch));
        if(lz<.42||lz>3.3)return;
        for(const p of cut.props)if(p.type==='fixture'&&p.height>.4&&/table|desk|counter|bed|shelf|bench/.test(p.kind)){
          const f=deg(p.facing||0),dx=lx-p.x,dy=ly-p.y;
          if(Math.abs(dx*Math.cos(f)-dy*Math.sin(f))<(p.width||1)/2+.08&&Math.abs(dx*Math.sin(f)+dy*Math.cos(f))<(p.depth||.6)/2+.08&&lz<(p.z||0)+p.height+.12)return;
        }
        // The player cuts away doors and boards only. Any other solid between
        // the lens and a face would hide it.
        const block=(p,f)=>{
          const a=deg(p.facing||0),w=(p.width||1)/2+.04,h=(p.depth||.2)/2+.04,top=(p.z||0)+(p.height||0);
          for(let i=0;i<24;i++){
            const t=i/26,dx=lx+(f.x-lx)*t-p.x,dy=ly+(f.y-ly)*t-p.y,z=lz+(f.z-lz)*t;
            if(z>(p.z||0)&&z<top&&Math.abs(dx*Math.cos(a)-dy*Math.sin(a))<w&&Math.abs(dx*Math.sin(a)+dy*Math.cos(a))<h)return true;
          }
        };
        for(const p of cut.props)if(p.type==='fixture'&&!p.cutaway&&(p.z||0)+(p.height||0)>1.25&&!/^(board|door|glass-entry|window|shelf|mirror)$/.test(p.kind)&&main.some(f=>block(p,f)))return;
        // The touchline bench is drawn with a back wall and is the only one that has it.
        if(/운동장/.test(title))for(const p of cut.props)if(p.kind==='bench'&&ly<p.y+.42&&
          main.some(f=>block({x:p.x,y:p.y+.65,z:.27,height:2.07,width:5.64,depth:.1},f)))return;
        const ids=(points?[insert.id]:list.map(a=>a.id));
        for(const a of seen){
          for(const start of [true,false]){
            if(!(start?a.fromVisible:a.visible))continue;
            const body=spot(a,start),q=project(body.x,body.y,body.z),room=cam.span-q.near;
            if(Math.hypot(body.x-lx,body.y-ly)<(a===over?.3:.55)&&lz<body.z+.3)return;
            if(room<.12||a===over)continue;
            const from=q.u/room,bulk=.34/room;
            // A stranger's head must not fill the foreground.
            if(!list.includes(a)&&bulk>.2&&Math.abs(from)<.5+bulk/2&&q.v/room>-.75)cost+=(bulk-.2)*(points?8:22);
            // Nor may a bystander stand mid-frame with the head cut off.
            if(!list.includes(a)&&Math.abs(from)<.4&&q.v/room>.42)cost+=points?0:4;
            for(const f of points?main:people(list)){
              if(f.id===a.id||list.includes(a)&&!points&&Math.abs(body.z-f.z)>.3&&body.z<f.z)continue;
              const g=project(f.x,f.y,f.z),h=cam.span-g.near;
              if(q.near<=g.near+.08||Math.abs(body.x-a.x)>.01&&f.x!==a.x&&!start&&false)continue;
              const top=project(body.x,body.y,body.z+.16);
              if(top.v/(cam.span-top.near)<g.v/h-.05)continue;
              const gap=Math.abs(from-g.u/h)-.26/room-.1/h;
              if(gap<0)cost+=points?3:9;
            }
          }
        }
        if(!points)for(const p of cut.props)if(/^(guitar|item|bag|parcel|box|magazine)$/.test(p.kind)&&p.visible){
          const q=project(p.x,p.y,p.z+(p.kind==='guitar'?.5:p.kind==='magazine'?.4:.17)),f=project(spot(list[0],false).x,spot(list[0],false).y,spot(list[0],false).z);
          if(q.near>f.near+.05&&Math.abs(q.u/(cam.span-q.near)-f.u/(cam.span-f.near))<.16&&
            q.v/(cam.span-q.near)>f.v/(cam.span-f.near)-.3)cost+=5;
        }
        if(['close','medium','ots'].includes(kind)){
          const off=Math.abs(turn(list[0].facing,yaw));
          if(off>84)return;
          cost+=Math.max(0,(off-52)/14)**2+(off<7?.8:0);
        }
        if(kind==='two')for(const a of list)cost+=Math.max(0,(Math.abs(turn(a.facing,yaw))-96)/16)**2;
        if(kind==='group'||kind==='wide')for(const a of list)cost+=Math.max(0,(Math.abs(turn(a.facing,yaw))-100)/30)*2.4/list.length;
        if(kind==='two'){
          const [p,q]=list.map(a=>at2(spot(a,false),cam,project).u);
          cost+=Math.max(0,Math.abs(p-q)-.62)*9;
        }
        if(kind==='group'||kind==='wide')for(const a of b.talk)cost+=Math.max(0,(Math.abs(turn(a.facing,yaw))-85)/20)**2;
        const [framing,en]=lens[kind];
        for(const k of ['targetX','targetY','targetZ'])cam[k]=round(cam[k]);
        out.push({kind,hero:points?insert.id:list[0].id,cost,camera:{mode:kind,framing,en,held:false,subjectIds:ids,...cam,zoom:1,motion:'static',track:false,overlay:false,lockFrame:true}});
      }
      const talking=b.talk.length>0,first=!b.index,walk=b.moving.length>0;
      if(insert){
        const p=[...(insert.fromVisible?[spot(insert,true)]:[]),...(insert.visible?[spot(insert,false)]:[])];
        for(const yaw of [cut.camera.yaw,-45,-20,20,45,100,-100,150,-150])for(const pitch of [16,30])
          add('insert',[],yaw,pitch,27,.95,Math.abs(turn(yaw,cut.camera.yaw))/90,{points:p});
        return out.length?out:[{camera:cut.camera,cost:0,kind:'insert',hero:insert.id}];
      }
      const everyone=first?here.length?here:seen:unique([...need,...b.chosen,...here]);
      if(first||walk||b.index%9===0||!talking)
        for(const yaw of [-42,-22,0,22,42,-65,65,-90,90,-120,120,-150,150,180])for(const pitch of [7,17])
          add('wide',everyone,yaw,pitch,56,4.4,first?0:walk?1:3.4);
      if(first&&out.length)return out;
      const many=unique([...need,...b.chosen]);
      if(many.length>2)for(let yaw=-160;yaw<=180;yaw+=20)add('group',many,yaw,8,48,2.5,talking&&b.talk.length<2?1.6:.4);
      if(need.length<3&&hero){
        if(partner){
          const pair=[hero,partner],axis=angle(hero,partner);
          const size=Math.max(1.7,Math.hypot(hero.x-partner.x,hero.y-partner.y)*.9+.7);
          for(const d of [-125,-90,-60,60,90,125])add('two',pair,axis+d,d%60?5:9,39,size,touched.length||b.talk.length>1?0:talking?1.5:1.9);
          if(need.every(a=>pair.includes(a))&&b.talk.length<2&&!touched.length&&!b.moving.includes(hero))for(const d of [-34,-27,-20,20,27,34])for(const pitch of [3,9])
            add('ots',pair,axis+d,pitch,31,1.35,talking?.1:1.3,{over:partner});
        }
        if(need.every(a=>a===hero))for(const d of [-58,-42,-26,-12,12,26,42,58]){
          add('medium',[hero],hero.facing+d,4,34,1.55,talking?.7:1);
          add('medium',[hero],hero.facing+d,-7,39,1.45,talking?1:1.2);
          add('close',[hero],hero.facing+d,2,25,1.04,b.mood?-.5:talking?.5:.7);
        }
        // A silent beat can belong to the listener.
        if(!talking&&!touched.length&&partner&&b.mood)for(const d of [-42,-22,22,42])
          if(b.chosen.includes(partner))add('close',[partner],partner.facing+d,2,25,1.04,.5);
      }
      if(!out.length)for(let yaw=-160;yaw<=180;yaw+=20)for(const pitch of [8,20])add('group',need.length?need:[hero],yaw,pitch,48,2.5,3);
      if(!out.length)return [{camera:{...cut.camera,held:false},cost:8,kind:cut.camera.mode,hero:cut.camera.subjectIds[0]}];
      for(const o of out)if(o.kind===cut.camera.mode)o.cost-=.5;
      return out;
    }
    const pairs=(b,cam)=>{
      const project=optics(cam),rows=[];
      for(const start of [true,false]){
        const p=cam.subjectIds.map(id=>b.cut.cast.find(a=>a.id===id)).filter(a=>a&&(start?a.fromVisible:a.visible)).map(a=>{
          const s=spot(a,start);return {k:a.id+'@'+s.x+','+s.y,u:at2(s,cam,project).u};}).sort((a,b)=>a.k<b.k?-1:1);
        for(let i=0;i<p.length;i++)for(let j=0;j<i;j++)if(Math.abs(p[i].u-p[j].u)>.014)rows.push([p[j].k+'|'+p[i].k,p[i].u>p[j].u]);
      }
      return rows;
    };
    // Can this beat play inside a setup that is already running?
    function holds(b,cam){
      if(fixed(b.cut)||b.insert&&cam.subjectIds[0]!==b.insert.id)return b.cut.blackout&&!b.cut.camera.lockFrame?0:Infinity;
      if(cam.mode==='insert')return b.insert&&!b.talk.length?0:Infinity;
      const project=optics(cam);
      const list=[...b.need.flatMap(a=>[...(a.fromVisible?[spot(a,true)]:[]),...(a.visible?[spot(a,false)]:[])]),
        ...b.touched.flatMap(travel)];
      for(const id of cam.subjectIds){const a=b.cut.cast.find(v=>v.id===id);if(!a?.visible&&!a?.fromVisible)return Infinity;
        for(const start of [true,false])if(start?a.fromVisible:a.visible)list.push(spot(a,start));}
      if(cam.mode==='ots'&&(b.touched.length||b.moving.includes(b.hero)))return Infinity;
      for(const p of list){const q=at2(p,cam,project);if(q.room<.2||Math.abs(q.u)>.48||Math.abs(q.v)>.47)return Infinity;}
      for(const a of b.talk)if(!cam.subjectIds.includes(a.id)||Math.abs(turn(a.facing,cam.yaw))>98)return Infinity;
      const hero=b.cut.cast.find(a=>a.id===cam.subjectIds[0]);
      if(['close','medium','ots'].includes(cam.mode)&&hero&&Math.abs(turn(hero.facing,cam.yaw))>=98)return Infinity;
      return (b.hero&&!cam.subjectIds.includes(b.hero.id)?3:0)+(b.talk.length&&cam.mode==='wide'?3:0)+(b.mood&&!['close','medium'].includes(cam.mode)?.9:0);
    }
    let states=[{cost:0,order:new Map(),path:[],recent:[],run:0}];
    for(const b of beats){
      const choices=options(b).map(o=>({...o,rows:pairs(b,o.camera)})),next=[];
      const seconds=Math.max(b.cut.minSeconds||0,b.cut.duration);
      for(const s of states){
        const last=s.recent[0];
        const push=(o,cost,held)=>{
          let order=s.order;
          for(const [k,right] of o.rows){
            const old=order.get(k);
            if(old===undefined){if(order===s.order)order=new Map(order);order.set(k,right);}
            else if(old!==right)cost+=o.fixed?0:80;
          }
          next.push({cost:s.cost+cost,order,run:held?s.run+seconds:seconds,
            recent:held?s.recent:[o,...s.recent].slice(0,6),path:[...s.path,{camera:o.camera,held}]});
        };
        for(const o of choices){
          let cost=o.cost+.9;
          if(last){
            const a=last.camera,c=o.camera,delta=Math.abs(turn(c.yaw,a.yaw)),ratio=Math.max(a.span/c.span,c.span/a.span);
            if(!o.fixed&&delta<30&&Math.abs(c.pitch-a.pitch)<20&&ratio<1.4)cost+=60;
            if(o.kind===last.kind)cost+=o.kind==='ots'&&o.hero!==last.hero?.35:1.3;
            if(o.hero===last.hero)cost+=ratio<1.35?1.2:.4;
            if(s.run<1.7)cost+=(1.7-s.run)*3;
            s.recent.forEach((r,i)=>{
              if(i&&o.kind==='wide'&&r.kind==='wide'&&Math.abs(turn(r.camera.yaw,c.yaw))<30)cost+=4;
              if(!i--)return;
              if(r.kind===o.kind)cost+=.35/(i+1);
              if(r.hero===o.hero&&r.kind===o.kind&&Math.abs(turn(r.camera.yaw,c.yaw))<14)cost+=.9/(i+1);
            });
          }
          push(o,cost,false);
        }
        if(last&&!b.cut.breakBefore&&!b.cut.jump){
          const cost=holds(b,last.camera);
          if(cost<Infinity)push({...last,rows:pairs(b,last.camera)},cost+Math.max(0,s.run+seconds-6)*.7+(s.run>2.2?.9:0),true);
        }
      }
      next.sort((a,b)=>a.cost-b.cost);
      // Keep a spread of last setups; near-identical paths would fill the beam.
      const kept=new Map();states=[];
      for(const s of next){
        const key=s.recent[0].kind+s.recent[0].hero+Math.round(s.recent[0].camera.yaw/20),n=kept.get(key)||0;
        if(n>=2)continue;
        kept.set(key,n+1);states.push(s);
        if(states.length>=40)break;
      }
    }
    states[0].path.forEach((p,i)=>{cuts[i].camera=p.held?{...cuts[i-1].camera,held:true}:{...p.camera,held:false};});
    return cuts;
  }

  function setProp(prop,value,cast) {
    prop.visible=value!==false;
    prop.holderId=null;
    if(Array.isArray(value)) [prop.x,prop.y,prop.z=0]=value;
    if(typeof value==='string') prop.holderId=cast.find(a=>a.name===value)?.id??null;
  }
  function follow(props,cast,prior=[],before=[],chosen={}) {
    // Reserve surviving grips before allocating a newly picked up object.
    // The order of props in a score must never cause a hand swap.
    const occupied=new Map();
    for(const [i,p] of props.entries()){
      if(!p.holderId || p.attachPoint)continue;
      if(chosen[p.label])p.hand=chosen[p.label];
      else if(p.holderId!==prior[i]?.holderId)continue;
      if(!occupied.has(p.holderId))occupied.set(p.holderId,new Set());
      for(const hand of p.hand==='both'?['left','right']:[p.hand])occupied.get(p.holderId).add(hand);
    }
    for(const [i,p] of props.entries()){
      const a=cast.find(a=>a.id===p.holderId);
      if(!a)continue;
      const same=p.holderId===prior[i]?.holderId;
      const prev=before.find(b=>b.id===a.id);
      if(!p.attachPoint){
        if(!occupied.has(a.id))occupied.set(a.id,new Set());
        const hands=occupied.get(a.id);
        if(!same && !chosen[p.label])p.hand=hands.has('right')?'left':'right';
        hands.add(p.hand);
        // A glance changes the eyeline, not the location of a drink, bag
        // or pencil. Travel, standing up or a scripted handoff moves it.
        if(same && p.hand===prior[i].hand && prev && prev.x===a.x && prev.y===a.y && prev.pose===a.pose)continue;
      }
      const facing=deg(a.facing);
      const head=p.attachPoint==='head',back=p.attachPoint==='back';
      // The stage +Y axis points toward the viewer. At yaw zero an
      // actor's anatomical left is screen-right. Keep legacy marks intact.
      if(chosen[p.label])p.directedGrip=true;
      const right=head||back||p.hand==='both'?0:(p.hand==='left'?-.26:.26)*(p.directedGrip?-1:1);
      const forward=head?0:back?-.3:p.forwardOffset??.38;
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
    follow(props,cast,[],[],Object.fromEntries(props.filter(p=>p.hand).map(p=>[p.label,p.hand])));
    return {cast,props};
  }

  function blocking(cut,opening) {
    const {camera}=cut;
    const subjects=new Set(camera.subjectIds);
    if(camera.mode==='insert') return cut.props.filter(p=>subjects.has(p.id)).map(p=>p.label+' in detail').join(', ');
    const actors=cut.cast.filter(a=>subjects.has(a.id) && (opening?a.fromVisible:a.visible));
    return actors.map(a=>{
      const pos=opening?{x:a.fromX,y:a.fromY}:a;
      const point=optics(camera)(pos.x,pos.y,eyeHeight(opening?a.fromPose:a.pose));
      const side=point.u/Math.max(.1,camera.span-point.near);
      const placement=side<-.085?'left':side>.085?'right':'centre';
      const posture=opening?a.fromPose:a.pose;
      return {side,text:a.name+' '+(posture==='ground'?'seated on the ground':posture)+' '+placement};
    }).sort((a,b)=>a.side-b.side).map(o=>o.text).join(', ');
  }
  // The storyboard label always names the picture that is drawn.
  function labelShot(shot,cut) {
    const c=shot.conti,cam=cut.camera;
    const names=cam.subjectIds.map(id=>[...cut.cast,...cut.props].find(a=>a.id===id)).map(a=>a?.name||a?.label).filter(Boolean);
    c.same_camera=!!cam.held;
    c.frame=(cam.held?'유지 · ':'')+(cam.framing||'')+(names.length?' · '+names.join(' · '):'');
    c.camera='수평 '+Math.round(cam.yaw)+'° · 내려보기 '+cam.pitch+'° · 화각 '+cam.fov+'°';
  }

  function applyDirection(shot,cut,subjects) {
    const c=shot.conti,cam=cut.camera;
    const change=cam.held?'구도 유지':cam.mode==='insert'?'손과 소품의 정보':cam.mode==='wide'?'공간과 동선':
      cam.mode==='close'?'표정과 시선':cam.mode==='ots'?'상대 어깨 너머의 반응':'인물 사이의 시선과 행동';
    labelShot(shot,cut);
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

  function resolveEvents(opt,actors,props) {
    const id=(items,key,name)=>{
      const match=items.find(a=>a[key]===name || a.id===name);
      if(!match)throw Error('프리비즈 동작에 없는 대상 '+name);
      return match.id;
    };
    return (opt.events||[]).map(e=>{
      if(!Number.isFinite(e.at)||e.at<0||e.at>1)throw Error('프리비즈 동작 시점 확인 '+e.kind);
      const event={...e};
      if(e.actor)event.actor=id(actors,'name',e.actor);
      if(e.to)event.to=id(actors,'name',e.to);
      if(e.prop)event.prop=id(props,'label',e.prop);
      return event;
    }).sort((a,b)=>a.at-b.at);
  }

  function timing(opt,name) {
    const interval=opt.timings?.[name];
    if(!interval)return {};
    const [startDelay,endAt]=interval;
    if(!(startDelay>=0 && startDelay<endAt && endAt<=1))throw Error('동작 구간 확인 '+name);
    return {startDelay,endAt};
  }
  function animateProp(prop,events,opt) {
    const contacts=events.filter(e=>e.prop===prop.id);
    const keys=new Map();
    for(const [t,...point] of opt.paths?.[prop.label]||[])keys.set(t,point);
    for(const e of contacts)if(e.point)keys.set(e.at,e.point);
    const stateAt=opt.stateAt?.[prop.label]??contacts.find(e=>/^(open|close|bite|load)$/.test(e.kind))?.at;
    if(stateAt!=null)prop.stateAt=stateAt;
    if(!keys.size)return prop;
    const start=[prop.fromX,prop.fromY,prop.fromZ],end=[prop.x,prop.y,prop.z];
    if(prop.startDelay && !keys.has(prop.startDelay) && Math.min(...keys.keys())>prop.startDelay)
      keys.set(prop.startDelay,start);
    if(prop.endAt<1 && !keys.has(prop.endAt) && Math.max(...keys.keys())<prop.endAt)
      keys.set(prop.endAt,end);
    if(!keys.has(0))keys.set(0,start);
    if(!keys.has(1))keys.set(1,end);
    prop.path=[...keys].sort(([a],[b])=>a-b).map(([t,point])=>{
      if(!(t>=0&&t<=1)||point.length!==3||!point.every(Number.isFinite))
        throw Error('소품 경로 확인 '+prop.label);
      return [t,...point];
    });
    [prop.fromX,prop.fromY,prop.fromZ]=keys.get(0);
    [prop.x,prop.y,prop.z]=keys.get(1);
    const release=contacts.find(e=>e.kind==='release' || e.kind==='fall');
    if(release && prop.z<.1 && prop.fromZ>.25)prop.freeFallAt=release.at;
    prop.arcHeight=0;
    return prop;
  }

  function timeline(scene,shots,score,authored) {
    const initial=initialState(scene,score);
    const clone=arr=>arr.map(a=>({...a}));
    const actors=clone(initial.cast),things=clone(initial.props);
    const find=n=>actors.find(a=>a.name===n);
    const thing=n=>things.find(p=>p.label===n);
    let last, plantedFoot;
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
      follow(things,actors,prior,before,opt.hands);
      const events=resolveEvents(opt,actors,things);
      for(const e of events){
        const door=things.find(p=>p.id===e.prop && p.kind==='door');
        if(door && /^(open|close)$/.test(e.kind))door.state=e.kind==='open'?'open':'closed';
      }
      const cast=actors.map((a,i)=>{
        const b=opt.jump?a:before[i];
        return {...a,...timing(opt,a.name),fromX:b.x,fromY:b.y,fromPose:b.pose,fromFacing:b.facing,fromVisible:b.visible,
          activity:opt.act?.[a.name]||acts.get(a.name)||(speakers.includes(a.name)?'speaking':speakers.length?'listen':'idle')};
      });
      const props=things.map((p,i)=>{
        const b=opt.jump===true?p:prior[i];
        const bag=!b.visible && p.visible && p.container && prior.find(x=>x.label===p.container&&x.visible);
        const start=b.visible?b:bag?{...bag,z:bag.z+(bag.height??.384)-.06}:{...p};
        const giver=opt.offeredBy?.[p.label];
        // An actor entering with a prop already has it in hand at the
        // doorway. Do not draw it at the destination before arrival.
        const entering=!b.visible && !bag && !giver && p.holderId &&
          before.some(a=>a.id===p.holderId && !a.visible);
        if(entering)follow([start],before,[],[],opt.hands);
        if(giver && !b.visible){
          setProp(start,giver,before);
          follow([start],before);
        }
        const offered = !authored && giver && before.some(a => a.name===giver && a.visible && a.id===start.holderId);
        const prop=animateProp({...p,...timing(opt,p.label),fromVisible:b.visible||!!offered,fromState:b.state,fromHolderId:giver||entering?start.holderId:b.holderId,
          fromHand:giver||entering?start.hand:b.hand,fromX:start.x,fromY:start.y,fromZ:start.z,fromFacing:start.facing??0,
          arcHeight:(b.visible||giver) && start.holderId!==p.holderId?.085:0},events,opt);
        if(prop.path)Object.assign(p,{x:prop.x,y:prop.y,z:prop.z});
        if(prop.freeFallAt!=null)prop.cutSeconds=opt.minSeconds||shot.duration;
        return prop;
      });
      // A utensil resting on a carried tray uses the tray's transform and
      // timing, including its yaw, rather than an independent flight path.
      for(const [name,support] of Object.entries(opt.support||{})){
        const item=props.find(p=>p.label===name),base=props.find(p=>p.label===support);
        if(!item||!base||item.holderId||base===item)throw Error('소품 받침 확인 '+name);
        const dx=item.fromX-base.fromX,dy=item.fromY-base.fromY,dz=item.fromZ-base.fromZ;
        const yaw=(base.facing||0)-(base.fromFacing||0),a=deg(yaw);
        const end={x:base.x+dx*Math.cos(a)+dy*Math.sin(a),y:base.y+dy*Math.cos(a)-dx*Math.sin(a),
          z:base.z+dz,facing:item.fromFacing+yaw};
        Object.assign(thing(name),end);
        Object.assign(item,end,{supportId:base.id,carrier:{...base},startDelay:base.startDelay,endAt:base.endAt});
      }
      const camera=cameraFor(mode,subjects,cast,props,opt,last);
      last=camera;
      const focus=({insert:'prop',wide:'space',two:'reaction',close:'reaction',ots:'speaker'})[camera.mode]||'action';
      const cut={id:shot.id,sceneId:scene.id,number:shot.number,start:shot.start,end:shot.end,duration:shot.duration,
        authored,cast,props,camera,focus,layout:score.layout,action,cue:opt.directionKO||shot.conti.content,blackout:!!opt.blackout,rain:opt.rain,
        events,minSeconds:opt.minSeconds,joinPrevious:!!opt.joinPrevious,joinNext:!!opt.joinNext,jump:!!opt.jump,breakBefore:!!opt.breakBefore,
        dialogue:lines.map(l=>({speaker:l.speaker,text:l.display_text??l.text,offScreen:!!l.off_screen}))};
      if(!authored && opt.scriptNeeds)cut.scriptNeeds=opt.scriptNeeds;
      if(plantedFoot)cut.plantedFoot=plantedFoot;
      for(const e of events)if(e.hand==='foot'){
        if(e.kind==='stop')plantedFoot={...e,at:0};
        if(e.kind==='release')plantedFoot=null;
      }
      if(opt.directionKO){
        shot.conti.source_direction=shot.conti.content;
        shot.conti.content=shot.body=opt.directionKO;
      }
      return cut;
    });
    alignCameras(cuts,score.axisYaw,score.beats);
    frameInteractions(cuts);
    directCoverage(cuts,scene.title,authored);
    for(const [index,cut] of cuts.entries()){
      const names=score.beats[index][1];
      const subjects=Array.isArray(names)?names:names.trim().split(/\s+/).filter(Boolean);
      const shot=shots[index];
      applyDirection(shot,cut,subjects);
      cut.dialogue.forEach((l,i)=>{l.offScreen=!!shot.conti.dialogue[i].off_screen;});
    }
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
  root.StudioPrevisPlan=Object.freeze({build,timeline,frameInteractions,directCoverage,labelShot});
  if(typeof module==='object' && module.exports)module.exports=root.StudioPrevisPlan;
})(globalThis);
