// The short text sent to the video model. The long prompt stays inside the studio for its own checks.
(root => {
  'use strict';
  const people = {'김 선생님':'Teacher Kim','정 선생님':'Teacher Jeong','트랑':'Trang','나디아':'Nadia','아델':'Adele','루카스':'Lucas',
    '장홍':'Zhang Hong','미오':'Mio','시우':'Siwoo','이준영':'Junyoung','준영':'Junyoung','엄마':"Trang's mother",'직원':'the server',
    '배달원':'the courier','점원':'the shop clerk','행인1':'passer-by 1','행인2':'passer-by 2','화면 밖':'a voice','학생들':'the students'};
  // The one place for fixed looks. A neighbour's glasses must not spread to a bare face.
  const looks = {
    '트랑':'long black wavy hair, bare face, no glasses', '나디아':'dusty rose hijab, thin round gold glasses',
    '아델':'shoulder-length wavy blonde hair, bare face, no glasses, no bag',
    '루카스':'short curly black hair, bare face, no glasses, plain yellow football shirt without crest or brand',
    '시우':'bare face, no glasses', '장홍':'short black hair, round glasses', '김 선생님':'black bob, thin round gold glasses, grey cardigan'};
  // Scenes where the script changes what the sheet shows.
  const changes = {
    'E2-1-S01':{'나디아':'a white towel wrapped round her hair instead of the hijab, thin round gold glasses'},
    'E1-2-S04':{'트랑':'black hair in rollers, bare face, no glasses'},
    'E1-2-S05':{'트랑':'long black wavy hair, flowing white dress, bare face, no glasses'},
    'E1-2-S06':{'트랑':'long black wavy hair, flowing white dress, bare face, no glasses'},
    'E1-2-S07':{'트랑':'long black wavy hair, flowing white dress, bare face, no glasses'}};
  const items = {'휴대폰':'phone','스마트폰':'phone','트랑 휴대폰':'her phone','아델 휴대폰':'her phone','시우 휴대폰':'his phone','노트북':'laptop',
    '트랑노트북':"Trang's laptop",'선생님노트북':"Teacher Kim's laptop",'책':'book','나디아책':"Nadia's book",'트랑책':"Trang's book",'한국어교재':'Korean textbook',
    '전공서적':'textbook','교재':'textbook','노트':'paper','공책':'notebook','장부':'ledger','식판':'tray','트랑식판':'tray','나디아식판':'tray',
    '아델식판':'tray','루카스식판':'tray','장홍식판':'tray','미오식판':'tray','기타':'guitar','준영기타':'guitar on his back','립스틱':'lipstick',
    '루카스컵':'cup','준영컵':'cup','컵':'cup','커피':'coffee','사진':'group polaroid','트랑 가족사진 액자':'framed family photo','나디아 가방':'bag',
    '루카스 가족사진 휴대폰':'phone with the family photo','소포 · From Emma':'parcel','아델 언니가 실린 잡지':'magazine','축구공':'football',
    '트랑 휴대폰 · 가족사진':'phone with the family photo','나디아 휴대폰 · 가족사진':'phone with the family photo','셀카 녹화 휴대폰':'filming phone',
    '필통':'pencil case','루카스필통':'pencil case','안경케이스':'closed glasses case','안경':'glasses','모자':'hat','가방':'bag','시계':'watch','라떼':'latte',
    '홍차':'amber tea','손수건':'handkerchief','떡볶이':'chopsticks','김밥':'gimbap','나디아가방':'bag','시우가방':'bag','준영가방':'bag','트랑가방':'bag',
    '물병':'water bottle','생수병':'water bottle','연필':'pencil','여분연필':'spare pencil','아델연필':'pencil','휴지':'tissue','지우개':'eraser','트랑지우개':'eraser',
    '볼펜':'pen','아델볼펜':'pen','나디아공책':'notebook','아델공책':'notebook','장홍공책':'notebook','젓가락':'chopsticks','나무젓가락':'wooden chopsticks',
    '숟가락':'spoon','스펀지':'make-up sponge','아이펜슬':'eye pencil','지갑':'wallet','현금':'banknotes','트랑쇼핑백':'shopping bag','아델쇼핑백':'shopping bag',
    '나디아쇼핑백':'shopping bag','우산':'umbrella','자장면':'jajangmyeon','탕수육':'tangsuyuk','캐리어':'suitcase'};
  const props = [
    [/^트랑 가족사진/u,"Trang's framed family photo"], [/^칠판 가계도/u,'the family tree on the whiteboard'],
    [/^루카스 휴대폰 가족사진/u,"the family photo on Lucas's phone: grandmother, father, older brother, older sister, Lucas"],
    [/^아델 자매/u,"the photo on Adele's phone, her older sister on the right"], [/^엠마 모델 잡지/u,'the magazine with the same older sister'],
    [/^트랑 휴대폰 가족사진/u,"the family photo on Trang's phone, same family as her framed photo"],
    [/^나디아 휴대폰 가족사진/u,"the photo on Nadia's phone: older brother and younger sister"],
    [/^시우 휴대폰 사진/u,"the photos on Siwoo's phone: younger sister, grandparents, older sister"],
    [/^트랑의 동물 모양 필통/u,"Trang's closed animal-shaped fabric pencil case"],
    [/^김 선생님 노트북/u,'a closed matt grey laptop with a small white label that reads “김 선생님”'], [/^장홍의 책/u,'a closed plain book that reads “張弘”']];
  const shots = {wide:'wide shot',ots:'over-the-shoulder shot',two:'two-shot',group:'group shot',medium:'medium shot',insert:'insert close-up',close:'close-up'};
  const names = Object.keys(people).sort((a,b) => b.length-a.length);
  const nameOf = n => n.replace(/[,\s]+$/u,'').split(/\s*[&＆·、,]\s*/u).map(x => people[x] || x).join(' and ');
  const time = n => String(+n.toFixed(1));
  const capital = s => s.charAt(0).toUpperCase()+s.slice(1);
  // Translate names outside quotation marks. Lettering and dialogue keep the original text.
  function english(text) {
    text = text.replace(/\bSiu\b/gu,'Siwoo').replace(/\bJun-young\b/gu,'Junyoung');
    const known = root.StudioDirectionEnglish?.[text.trim()];
    if (known != null) return known;
    return text.split(/(“[^”]*”)/u).map((part,i) => i%2 ? part : names.reduce((s,n) =>
      s.replace(new RegExp('(?<![가-힣])'+n+'(?![가-힣])','gu'),people[n]),part)).join('').trim();
  }
  const skipped = /^(?:END STATE:|Frame:|Carry the original cadence|참조:|관계:|카메라 이동:|시선 연결|인물 동선|전환|대사 · 없음|CLOSING CUE|구도·앵글|카메라\s*[:·]|촬영 설정|컷 중간 시점|공간 배치|렌즈와 높이|첫 화면 인물|화면 구성|화면 위치|시작 화면|끝 화면|중간 화면|대사 없음|첫 음절 직전|직전 어구의|새 대사 없이|휴대폰 스피커의|엄마는 병원 진료실에서|원문에 지정된|트랑의 화면 밖 현장 음성)/u;
  const plain = l => l.trim().replace(/@(IMAGE|AUDIO|VIDEO)\d+/gu,'@$1');

  // The timeline is read from the edited text, so a change made in the studio reaches the model.
  function sections(text) {
    const out = []; let now, speaker, tail = false;
    for (const raw of text.replace(/\r/g,'').split('\n')) {
      const line = raw.trim();
      let m = line.match(/^([\d.]+)[–-]([\d.]+)s\s*—\s*(HARD CUT to SHOT|SHOT|CONTINUE SHOT)\s*(\d+)/u);
      const cut = !m && line.match(/^CUT\s+(\d+)\s*\[([\d.]+)[–-]([\d.]+)초\]/u);
      if (m || cut) {
        now = m ? {start:+m[1],end:+m[2],fresh:!/^CONTINUE/.test(m[3]),lines:[]} : {start:+cut[2],end:+cut[3],fresh:true,lines:[]};
        out.push(now); speaker = null; tail = false; continue;
      }
      if (!now || !line) continue;
      if (/^[\d.]+[–-][\d.]+(?:s\s*—\s*FINAL HOLD|초 ·)/u.test(line) || /^(?:AUDIO|STYLE|POSITIVE LOCKS|PREVIS \/|스타일·음향|소리와 연기|음성·연기 규칙|마지막 컷 마무리|앞 묶음에서 추가된 참조)/u.test(line)) tail = true;
      if (tail) continue;
      m = line.match(/^(?:Spoken[^:]*? by|대사 ·)\s*([^:“]+?)\s*:?\s*“(.*)”/u);
      if (m) {
        const off = /화면 밖|off[- ]?(?:screen|camera)/iu.test(line.replace(/“.*”/u,''));
        const who = m[1].replace(/\s*\(.*\)\s*/u,'').replace(/\s+(?:off|from|on|through)\b.*$/iu,'').trim();
        now.lines.push({who,text:m[2],off}); continue;
      }
      m = line.match(/^(?:발화 \S+ )?\[[\d.]+[–-][\d.]+초\]\s*(?:—\s*)?(.+?)\s*\(@AUDIO\d+\)(.*)$/u) ||
        line.match(/^(?:발화 \S+ )?\[[\d.]+[–-][\d.]+초\]\s*(?:—\s*)?([^“(·]+?)(\s*[(·].*)?$/u);
      if (m) {speaker = {who:m[1].trim(),off:/화면 밖/u.test(m[2]||'')};continue;}
      m = line.match(/^“(.*)”$/u);
      if (m && speaker) {now.lines.push({...speaker,text:m[1]});continue;}
      if (skipped.test(line)) {now.lines.push({skip:true,raw:line});continue;}
      now.lines.push({raw:line,action:line.replace(/^(?:화면|행동)\s*[:·]\s*|^동작·연기 \[[^\]]+\]:\s*|^Action from the script \(silent\):?\s*/u,'')});
    }
    return out;
  }
  const quotes = text => sections(text).flatMap(s => s.lines.filter(l => l.who).map(l => l.who+'\u0000'+l.text));

  function reference(r, plan, g) {
    if (r.previous) return 'the previous clip of this scene. Match only its last positions, light and room sound. Take faces and clothes from the sheets. Never replay its action.';
    if (r.previsSheet) return r.inherited ? 'storyboard of an earlier clip. Ignore it.' :
      'storyboard with the camera angle and seating for the times printed under each frame. Its blocks and colours are placeholders: show real people, real furniture and ordinary books, never the grid or its labels.';
    if (r.realLocation || r.category === 'location') return 'the real place'+(r.guide ? '. '+r.guide : ': architecture and fixed furniture only, without its bystanders or watermarks.');
    if (r.role === 'audio') return nameOf(r.character)+"'s voice, for timbre and accent only.";
    if (r.category === 'character') {
      const who = root.StudioCast?.identity(r.character,g.scene_title) || r.character;
      const name = names.find(n => n === r.character) || names.find(n => who.startsWith(n)) || r.character;
      const look = changes[g.scene_id]?.[name] || looks[name];
      return capital(nameOf(name))+(look ? ': '+look : ': as on the sheet')+'.';
    }
    const label = r.label.replace(/ · [^·]*\.(?:png|jpe?g|webp)/giu,'').replace(/ · 준비 필요/gu,'');
    return (props.find(([p]) => p.test(label))?.[1] || english(label))+'. Use its look only.';
  }

  function build(p, g, edited, previs) {
    const parts = sections(edited), entries = p.refs.find(r => r.previsSheet && r.boardId === p.id).board.entries;
    if (parts.length !== entries.length) throw Error('짧은 프롬프트의 컷 수가 프리비즈와 다릅니다.');
    const scenes = [], groups = [];
    parts.forEach((s,i) => {
      if (s.fresh || !groups.length) groups.push({start:s.start,end:s.end,mode:entries[i].cut.camera.mode,lines:[]});
      groups.at(-1).end = s.end;
      groups.at(-1).lines.push(...s.lines);
    });
    const context = edited.match(/^SCENE CONTEXT\n([\s\S]*?)\n\n/mu)?.[1].split('\n').slice(2) || [];
    const blocking = edited.match(/^FIRST FRAME \/ BLOCKING\n([^\n]+)/mu)?.[1];
    const korean = edited.match(/^장면과 연속성\n([\s\S]*?)\n\n/mu)?.[1].split('\n')
      .filter(l => !/^(?:0\.000|인물 참조는)/u.test(l)) || [];
    // The place and starting state are stated once. Dropped lines are rules the format above already covers.
    for (const l of [...context,blocking,...korean]) if (l && !/^Opening positions/.test(l)) {const s = english(l);if (s) scenes.push(s);}
    const side = previs.match(/^#1 [^\n[]*\[([^\]→]+)/mu)?.[1];
    if (side) scenes.push('On screen at the start, left to right: '+side.split(',').map(s => nameOf(s.trim().replace(/ [LCR]$/,''))).join(', ')+'.');
    const held = (cut,key,seen) => cut.props.filter(q => q[key] && q[seen]).map(q => {
      const who = cut.cast.find(c => c.id === q[key])?.name;
      return who && capital(nameOf(who))+' has the '+(items[q.label] || q.label).replace(/^(?:her|his) /,'');
    }).filter(Boolean);
    const first = entries[0].cut, last = entries.at(-1).cut;
    const opening = held(first,'fromHolderId','fromVisible'), closing = held(last,'holderId','visible');
    if (opening.length) scenes.push([...new Set(opening)].join('. ')+'.');
    const task = edited.match(/^SCENE TASK \/ (.+)$/mu)?.[1];
    if (task) scenes.push(english(task));
    const base = new Set(g.text.replace(/\r/g,'').split('\n').map(plain));
    const used = new Set(parts.flatMap(s => s.lines.filter(l => !l.skip).map(l => l.raw)));
    const notes = edited.replace(/\r/g,'').split('\n').map(l => l.trim())
      .filter(l => l && !base.has(plain(l)) && !used.has(l) && !/“.*”/u.test(l) && !/^(?:CUT\s|[\d.]+[–-])/.test(l));
    const body = groups.map((s,i) => {
      const rows = [];
      for (const l of s.lines) {
        if (l.skip) continue;
        if (l.who) rows.push(capital(nameOf(l.who))+(l.off ? ' (off screen)' : '')+': “'+l.text+'”');
        else {const t = english(l.action);if (t && !rows.includes(t)) rows.push(t);}
      }
      return 'Shot '+(i+1)+' ('+time(s.start)+'–'+time(s.end)+'s), '+(shots[s.mode] || 'shot')+'.\n'+rows.join('\n');
    });
    return [
      'Live-action Korean web drama, '+Math.max(p.limit === 30 ? 4 : 2,Math.ceil(p.duration))+' seconds, 16:9, '+(groups.length === 1 ? 'one unbroken shot' :
        groups.length+' shots with a hard cut only where a new shot begins')+'. Natural speed and natural acting. Quoted lines are spoken once, in this order, by the named person only. No subtitles.',
      p.refs.map(r => r.tag+' is '+reference(r,p,g)).join('\n'),
      scenes.join(' '), ...body,
      'End: '+(closing.length ? [...new Set(closing)].join('. ')+'. ' : '')+'Keep the last framing to the end while everyone stays in the moment, breathing and blinking.',
      'Each object exists once. When it changes hands, the receiver grips it before the giver lets go. People keep their side of the frame across cuts. Clothes and objects carry no logos.',
      'Sound: the room or outdoor sound of the place and the sounds of the actions. No music.',
      ...(notes.length ? ["Director's notes: "+notes.join(' ')] : [])
    ].join('\n\n');
  }
  root.StudioFinalPrompt = {build, sections, quotes, nameOf};
  if (typeof module === 'object' && module.exports) module.exports = root.StudioFinalPrompt;
})(globalThis);
