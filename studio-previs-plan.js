(function (root) {
  'use strict';

  const stage = Object.freeze({ width: 10, depth: 6 });
  const colors = ['#94b8eb', '#e6ad8e', '#99c7a8', '#dcabc7', '#ceb17a', '#aeb4e5', '#74c8ca', '#e9969f'];
  const projectCast = ['트랑', '나디아', '루카스', '아델', '시우', '준영', '미오', '장홍', '김 선생님', '정 선생님'];
  const nonVisual = /^(?:모두|다같이|일동|나레이션|내레이션|나레이터|해설|목소리)$/u;
  const fixtures = [
    ['문', /(?:출입구|현관문|문 앞|문 쪽|문을 열|문으로|문 옆|문가)/u, 1.0, 5.2],
    ['창', /(?:창가|창문|창 옆|창 앞)/u, 8.5, 5.1],
    ['칠판', /(?:화이트보드|칠판)/u, 5.0, 5.6],
    ['교탁', /교탁/u, 5.0, 4.65],
    ['책상', /책상/u, 5.9, 3.2],
    ['테이블', /(?:테이블|식탁)/u, 5.3, 3.2],
    ['벤치', /벤치/u, 5.0, 4.25],
    ['소파', /(?:소파|쇼파)/u, 6.5, 4.35],
    ['침대', /침대/u, 8.0, 4.6],
    ['카운터', /(?:카운터|계산대)/u, 7.9, 4.9],
    ['무대', /무대/u, 5.0, 5.0],
    ['연못', /(?:붕어방|연못)/u, 5.6, 5.5],
  ];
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
    ['연필', /연필/u],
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
    ['책', /(?:책 한 권|책을|책이|책의|책\s|교재|공책|노트(?!북)|책갈피)/u],
  ];
  const verbs = {
    enter: /(?:입장|등장|들어(?:온|오|와|서))/u,
    exit: /(?:퇴장|빠져나가|나간다|나갔|나가며|나가고|나간 뒤|밖으로 나가)/u,
    walk: /(?:걸어|걷|뛰|달려|다가|이동|나오|지나가|들어가)/u,
    sit: /(?:앉아|앉는|앉는다|앉았|앉고|착석)/u,
    rise: /(?:일어서|일어선|일어나|일어난)/u,
    gesture: /(?:손짓|손을 (?:흔들|번쩍|들)|가리키|끄덕|인사하|손바닥)/u,
    react: /(?:놀라|웃|고개를 돌|미소|쳐다|바라|시선을|눈을)/u,
    reach: /(?:내민다|뻗|집어|꺼내|줍|주워|건네|건넨|내려놓|올려놓|들어 올|누른|들고|컵을 든|잡)/u,
    transfer: /(?:건네|건넨|넘겨주|받아 들|건네받)/u,
    take: /(?:들고|집어|꺼내|줍|주워|받아 들|건네받|들어 올|을 든다|를 든다|손에 (?:쥐|든)|가방을 메|손에 들)/u,
    release: /(?:내려놓|올려놓|놓는다|놓고|떨어뜨|떨어트|떨어진)/u,
    cameraMove: /(?:카메라가|카메라를)\s*[^.]{0,80}(?:따라|팬|이동)/u,
  };
  const limits = {
    actor: [0.65, 9.35, 0.75, 5.45],
    exit: [0.45, 9.55, 0.65, 5.55],
  };

  const bound = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
  const round = value => Math.round(value * 100) / 100;
  const unique = values => [...new Set(values)];
  const matches = (pattern, value) => pattern.test(value);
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

  // All values use a shared stage. +x is screen-right and +y goes into the set.
  function markFor(index, count) {
    const columns = Math.min(count, 5);
    const row = Math.floor(index / columns);
    const remaining = Math.min(columns, count - row * columns);
    const col = index % columns;
    const span = Math.min(6.6, (remaining - 1) * 2.15);
    return {
      x: round(5 + (remaining > 1 ? col / (remaining - 1) - 0.5 : 0) * span),
      y: round(2.65 + Math.min(row, 3) * 0.7),
    };
  }

  function facing(from, to) {
    return round(Math.atan2(to.x - from.x, to.y - from.y) * 180 / Math.PI);
  }

  function toward(from, to, distance) {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length <= distance) return { x: from.x, y: from.y };
    return { x: round(to.x + (from.x - to.x) * distance / length), y: round(to.y + (from.y - to.y) * distance / length) };
  }

  function assignMark(actor, target, bounds = limits.actor) {
    actor.x = round(bound(target.x, bounds[0], bounds[1]));
    actor.y = round(bound(target.y, bounds[2], bounds[3]));
  }

  function anchorFor(cue, sceneProps) {
    const chosen = fixtures.find(([, pattern]) => pattern.test(cue));
    return chosen ? sceneProps.get(chosen[0]) : null;
  }

  function sideMark(cue, actor) {
    if (/(?:왼쪽|좌측)(?:으로|에|\s)/u.test(cue)) return { x: actor.x - 1.2, y: actor.y };
    if (/(?:오른쪽|우측)(?:으로|에|\s)/u.test(cue)) return { x: actor.x + 1.2, y: actor.y };
    return null;
  }

  function edgeMark(actor, door) {
    if (door) return { x: door.x, y: door.y };
    return { x: actor.x <= 5 ? 0.45 : 9.55, y: actor.y };
  }

  function scenePlan(scene, cuts, known) {
    const rows = new Map(scene.rows.map(row => [row.id, row]));
    const entries = cuts.map(shot => ({ shot, dialogue: shot.conti?.dialogue || [], cue: sourceCue(rows, shot) }));
    const speakers = unique(entries.flatMap(entry => entry.dialogue.filter(line => !line.off_screen).flatMap(namesInLine)));
    const explicitCast = scene.rows.flatMap(namesInCast);
    const namedInCues = unique(entries.flatMap(entry => actorMentions(entry.cue, known).map(mention => mention.name)));
    const names = unique([...explicitCast, ...speakers, ...namedInCues]);
    const actors = new Map(names.map((name, index) => {
      const mark = markFor(index, names.length);
      const firstAction = entries.map(entry => sourceAction(entry.cue, names, entry.dialogue).find(action => action.names.includes(name))).find(Boolean);
      const entersLater = Boolean(firstAction && matches(verbs.enter, firstAction.cue) && isActivity(firstAction.cue));
      return [name, {
        id: scene.id + '-B' + (index + 1), name, color: colors[index % colors.length],
        ...mark, mark, facing: facing(mark, { x: 5, y: 2 }), pose: 'standing', visible: !entersLater,
      }];
    }));
    const props = new Map();
    const allCues = entries.map(entry => entry.cue).join('\n');
    for (const [label, pattern, x, y] of fixtures) {
      if (pattern.test(allCues) || pattern.test(scene.title)) {
        props.set(label, { id: scene.id + '-P' + (props.size + 1), label, x, y, type: 'fixture', visible: true, holderId: null });
      }
    }
    for (const [label, pattern] of objects) {
      if (pattern.test(allCues)) {
        props.set(label, { id: scene.id + '-P' + (props.size + 1), label, x: 5, y: 3, type: 'handheld', visible: false, holderId: null });
      }
    }
    return { actors, props, entries };
  }

  function animateActor(actor, cue, target, anchor, door) {
    if (matches(verbs.exit, cue)) {
      const endpoint = edgeMark(actor, door);
      actor.facing = facing(actor, endpoint);
      assignMark(actor, endpoint, limits.exit);
      actor.visible = false;
      return 'walk';
    }
    if (matches(verbs.enter, cue)) {
      const to = target ? toward(actor, target, 1.15) : anchor && anchor !== door
        ? { x: anchor.x, y: anchor.y - 0.65 } : actor.mark;
      assignMark(actor, to);
      actor.visible = true;
      return 'walk';
    }
    if (matches(verbs.sit, cue)) {
      actor.pose = 'seated';
      if (anchor && anchor.label !== '문') assignMark(actor, { x: anchor.x, y: anchor.y - 0.55 });
      return 'sit';
    }
    if (matches(verbs.rise, cue)) {
      actor.pose = 'standing';
      return 'rise';
    }
    if (matches(verbs.walk, cue)) {
      const endpoint = target ? toward(actor, target, 1.15) : sideMark(cue, actor)
        || (anchor ? { x: anchor.x, y: anchor.y - 0.55 } : null);
      if (endpoint) {
        if (endpoint.x !== actor.x || endpoint.y !== actor.y) actor.facing = facing(actor, endpoint);
        assignMark(actor, endpoint);
      }
      return 'walk';
    }
    if (target && /(?:쳐다|바라|돌아보|몸을 돌|고개를 돌|향해)/u.test(cue)) actor.facing = facing(actor, target);
    if (matches(verbs.reach, cue)) return 'reach';
    if (matches(verbs.gesture, cue)) return 'gesture';
    return matches(verbs.react, cue) ? 'react' : null;
  }

  function animateProps(scene, cue, subject, target, anchor) {
    const touched = [];
    for (const [label, pattern] of objects) {
      const prop = scene.props.get(label);
      if (!prop || !pattern.test(cue)) continue;
      const unsupportedPhoto = label === '사진' && /(?:휴대폰|핸드폰|스마트폰|액자)\s*(?:속|의)/u.test(cue)
        && !/(?:폴라로이드|인화|사진을 내려|사진을 줍)/u.test(cue);
      if (unsupportedPhoto) continue;
      const newlyVisible = !prop.visible;
      prop.visible = true;
      if (subject && target && matches(verbs.transfer, cue)) prop.holderId = target.id;
      else if (subject && matches(verbs.release, cue)) prop.holderId = null;
      else if (subject && matches(verbs.take, cue)) prop.holderId = subject.id;
      if (!prop.holderId && (newlyVisible || matches(verbs.release, cue))) {
        const spot = anchor || subject;
        if (spot) {
          prop.x = round(bound(spot.x + 0.34, 0.65, 9.35));
          prop.y = round(bound(spot.y - 0.17, 0.75, 5.45));
        }
      }
      touched.push(prop);
    }
    return touched;
  }

  function followHolders(props, actors) {
    const byId = new Map([...actors.values()].map(actor => [actor.id, actor]));
    for (const prop of props.values()) {
      const holder = byId.get(prop.holderId);
      if (!holder) continue;
      prop.x = round(bound(holder.x + 0.34, 0.65, 9.35));
      prop.y = round(bound(holder.y - 0.16, 0.75, 5.45));
      prop.visible = holder.visible;
    }
  }

  function cameraFor(focus, actors, touched, cue, subjects, speaking, listener) {
    const visible = actors.filter(actor => actor.visible || actor.fromVisible);
    const named = visible.filter(actor => subjects.includes(actor.name));
    const speakers = visible.filter(actor => speaking.includes(actor.name));
    const listening = visible.find(actor => actor.name === listener);
    let targets = named.length ? named : speakers;
    let zoom = 1.13;
    let fov = 47;
    let framing = '미디엄';
    let pitch = 18;
    if (focus === 'prop' && touched.length) {
      targets = [touched[0]];
      zoom = 1.65;
      fov = 29;
      framing = '소품 인서트';
      pitch = 29;
    } else if (focus === 'space' || visible.some(actor => actor.activity === 'walk')) {
      targets = visible;
      zoom = 0.85;
      fov = 63;
      framing = '전체숏';
      pitch = 24;
    } else if (focus === 'listener' && listening) {
      targets = [listening];
      zoom = 1.35;
      framing = '청자 중심 미디엄';
    } else if (focus === 'reaction' && listening && targets.length === 1 && !targets.includes(listening)) {
      targets = [...targets, listening];
      zoom = 1.02;
      framing = '투숏';
    }
    const xs = targets.flatMap(target => [target.fromX ?? target.x, target.x]);
    const ys = targets.flatMap(target => [target.fromY ?? target.y, target.y]);
    return {
      targetX: xs.length ? round((Math.min(...xs) + Math.max(...xs)) / 2) : 5,
      targetY: ys.length ? round((Math.min(...ys) + Math.max(...ys)) / 2) : 3.1,
      zoom, yaw: 0, pitch, fov, framing, motion: verbs.cameraMove.test(cue) ? 'pan' : 'static',
      subjectIds: targets.map(target => target.id),
    };
  }

  function timelineFor(scene) {
    const acted = new Set();
    const names = [...scene.actors.keys()];
    const initial = { cast: [...scene.actors.values()].map(({ mark, ...actor }) => ({ ...actor })), props: [...scene.props.values()].map(prop => ({ ...prop })) };
    const cuts = scene.entries.map((entry, index) => {
      const { shot, dialogue, cue } = entry;
      const sourceIds = shot.conti?.source_paragraphs || [];
      const fresh = cue && !sourceIds.every(id => acted.has(id));
      if (fresh) for (const id of sourceIds) acted.add(id);
      const speak = unique(dialogue.filter(line => !line.off_screen).flatMap(namesInLine));
      const offscreen = new Set(dialogue.filter(line => line.off_screen).flatMap(namesInLine));
      const actions = sourceAction(cue, names, dialogue);
      const subjects = unique(actions.flatMap(action => action.names));
      const recipient = actions.find(action => action.recipient)?.recipient;
      const actorStart = new Map([...scene.actors].map(([name, actor]) => [name, { ...actor }]));
      const propStart = new Map([...scene.props].map(([name, prop]) => [name, { ...prop }]));
      const activities = new Map();
      const propsTouched = [];
      if (fresh) {
        for (const action of actions) {
          if (!isActivity(action.cue)) continue;
          const target = scene.actors.get(action.recipient);
          const anchor = anchorFor(action.cue, scene.props);
          for (const name of action.names) {
            const actor = scene.actors.get(name);
            if (!actor) continue;
            if (!actor.visible && verbs.enter.test(action.cue)) assignMark(actorStart.get(name), edgeMark(actor, scene.props.get('문')), limits.exit);
            const activity = animateActor(actor, action.cue, target, anchor, scene.props.get('문'));
            if (activity) activities.set(name, activity);
          }
          propsTouched.push(...animateProps(scene, action.cue, scene.actors.get(action.names[0]), target, anchor));
        }
      }
      for (const speaker of speak) {
        const actor = scene.actors.get(speaker);
        if (actor && !actor.visible && (!fresh || !verbs.exit.test(cue))) actor.visible = true;
      }
      followHolders(scene.props, scene.actors);
      const cast = [...scene.actors].map(([name, actor]) => {
        const before = actorStart.get(name);
        const activity = activities.get(name) || (speak.includes(name) ? 'speaking' : speak.length ? 'listen' : 'idle');
        const { mark, ...block } = actor;
        return {
          ...block, activity, fromX: before.x, fromY: before.y, fromFacing: before.facing, fromPose: before.pose,
          visible: actor.visible && !offscreen.has(name), fromVisible: before.visible && !offscreen.has(name),
        };
      });
      const props = [...scene.props].map(([name, prop]) => {
        const before = propStart.get(name);
        return {
          ...prop, fromX: before.visible ? before.x : prop.x, fromY: before.visible ? before.y : prop.y,
          fromVisible: before.visible, fromHolderId: before.holderId,
        };
      });
      const activeProps = props.filter(prop => prop.visible && (propsTouched.some(touched => touched.id === prop.id)
        || (cue && objects.find(([label, pattern]) => label === prop.label && pattern.test(cue)))));
      const nearby = namesInLine(scene.entries[index + 1]?.dialogue[0] || {}).find(name => !speak.includes(name))
        || namesInLine(scene.entries[index - 1]?.dialogue[0] || {}).find(name => !speak.includes(name));
      const focus = shot.conti?.planning_focus || (speak.length ? 'speaker' : 'action');
      return {
        id: shot.id, sceneId: shot.parent, number: shot.number, start: shot.start, end: shot.end, duration: shot.duration,
        cast, props, focus, camera: cameraFor(focus, cast, activeProps, cue, subjects.length || !recipient ? subjects : [recipient], speak, recipient || nearby), cue,
        dialogue: dialogue.map(line => ({ speaker: line.speaker, text: line.display_text ?? line.text, offScreen: Boolean(line.off_screen) })),
      };
    });
    return { ...initial, cuts };
  }

  function build(data) {
    const shots = (data?.items || []).filter(item => item.leaf);
    const sourceScenes = data?.script?.scenes || [];
    const known = unique([
      ...projectCast,
      ...sourceScenes.flatMap(scene => scene.rows.flatMap(namesInCast)),
      ...shots.flatMap(shot => (shot.conti?.dialogue || []).flatMap(namesInLine)),
    ]);
    const scenes = [];
    const cuts = [];
    for (const sourceScene of sourceScenes) {
      const scene = scenePlan(sourceScene, shots.filter(shot => shot.parent === sourceScene.id), known);
      if (!scene.entries.length) continue;
      const timeline = timelineFor(scene);
      scenes.push({ id: sourceScene.id, title: sourceScene.title, stage, cast: timeline.cast, props: timeline.props });
      cuts.push(...timeline.cuts);
    }
    return { scenes, cuts };
  }

  root.StudioPrevisPlan = Object.freeze({ build });
  if (typeof module === 'object' && module.exports) module.exports = root.StudioPrevisPlan;
})(globalThis);
