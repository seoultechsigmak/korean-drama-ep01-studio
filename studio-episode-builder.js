(function (root) {
  'use strict';

  const pad = number => String(number).padStart(2, '0');
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escapeHTML = text => text.replace(/[&<>"']/g, character => entities[character]);
  const cleanView = text => text.replace(/^\uFEFF/, '').trim();
  const metadataLabel = /^(?:등장인물|인물|출연|캐릭터|장소|시간|제목|부제|대본|장면|씬|화수|도입|참고|연출|기획|소품|음향|메모|비고|작성자|원문|작가|주제|학습 목표|CAST|LOCATION|NOTE|SFX|BGM)$/iu;
  const projectSpeakers = new Set([
    '트랑', '나디아', '루카스', '아델', '시우', '준영', '미오', '장홍',
    '김 선생님', '김선생님', '정 선생님', '정선생님', '선생님', '학생들', '모두',
    '나레이션', '내레이션',
  ]);
  const stageOnly = /^(?:\([^()]*\)|（[^（）]*）|\[[^\[\]]*\]|\*[^*]+\*)[\s.!?。]*$/u;
  const wordDuration = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu;
  const stop = /[.!?。！？…]+(?:["'”’」』])?(?=\s|$)/gu;
  const closingBlack = /(?:화면이 꺼진다|암전(?:된다|한다|으로 끝난다)?|블랙아웃|\b(?:fade (?:to black|out)|cut to black))[\s.!。…]*$/iu;
  const offScreen = /\s*\((?:off|o\.?s\.?|v\.?o\.?|e|n|na|나레이션|내레이션|화면\s*밖|화면\s*외|목소리)\)\s*$/iu;

  function cleanHeading(text) {
    return text.replace(/^#{1,6}\s+(?=\D)/u, '').replace(/^\*\*(.*?)\*\*$/u, '$1').trim();
  }

  function identifyScene(heading) {
    const numbered = heading.match(/^(?:S\s*#?\s*|SCENE\s+#?\s*|씬\s*#?\s*|장면\s*#?\s*|#\s*)(\d{1,3})(?=$|[\s.．:：·)\-–])\s*[.．:：·)\-–]?\s*(.*)$/iu);
    if (numbered) return numbered[2] || '장소 미기재';
    if (/^(?:INT\.?(?:\s*\/\s*EXT\.?)?|EXT\.?)(?:\s|[.．:：])/iu.test(heading)) return heading;
    if (/^(?:씬|장면)\s*[:：]\s*\S/u.test(heading)) return heading.replace(/^[^:：]+[:：]\s*/u, '');
    return '';
  }

  function identifyAct(heading) {
    const match = heading.match(/^(?:ACT\s*#?\d{1,3}|(?:제\s*)?\d{1,3}\s*막|막\s*\d{1,3})(?=$|[\s.．:：·)\-–])\s*[.．:：·)\-–]?\s*(.*)$/iu);
    return match ? match[1] || heading : '';
  }

  function speakerName(prefix) {
    const cue = prefix.trim().replace(/^[-*>]\s+|^\*\*|\*\*$/gu, '').trim();
    const outside = offScreen.test(cue);
    const name = cue.replace(offScreen, '').trim();
    const names = name.split(/\s*[&＆/]\s*/u);
    if (names.some(part => !/^[\p{L}][\p{L}\p{N}\s.'’·-]{0,23}$/u.test(part)
      || part.split(/\s+/u).length > 4 || metadataLabel.test(part))) return null;
    return { name, names, outside };
  }

  function explicitSpeech(raw) {
    const split = raw.trimStart().match(/^([^:\t：\u3000\n]{1,35}?)(?:[ \t]*[:：][ \t]*|[\t\u3000]+[ \t\u3000]*| {2,})(.*)$/su);
    if (!split) return null;
    const actor = speakerName(split[1]);
    if (!actor) return null;
    const content = split[2];
    return { ...actor, offset: raw.length - content.length };
  }

  function readableMarks(raw, ranges) {
    if (!Array.isArray(ranges)) return [];
    const valid = ranges
      .filter(range => Array.isArray(range) && Number.isInteger(range[0]) && Number.isInteger(range[1]))
      .map(([start, end]) => [Math.max(0, start), Math.min(raw.length, end)])
      .filter(([start, end]) => start < end)
      .sort((left, right) => left[0] - right[0]);
    const marks = [];
    for (const [start, end] of valid) {
      const last = marks.at(-1);
      if (last && start < last[1]) last[1] = Math.max(last[1], end);
      else marks.push([start, end]);
    }
    return marks;
  }

  function paragraphRow(prefix, source, index, actor, markState, extra = {}) {
    const raw = source.text;
    const marks = readableMarks(raw, source.highlights);
    // Keep speaker-only source highlights visible where the viewer renders the line.
    const retainLabel = actor && marks.some(([, end]) => end <= actor.offset);
    const offset = retainLabel ? 0 : actor?.offset ?? 0;
    const text = raw.slice(offset);
    let cursor = 0;
    let html = '';
    for (const [start, end] of marks) {
      const low = Math.max(0, start - offset);
      const high = end - offset;
      if (high <= low) continue;
      const markId = prefix + '-Y' + String(++markState.count).padStart(3, '0');
      html += escapeHTML(text.slice(cursor, low)) + '<mark data-required="' + markId + '">' + escapeHTML(text.slice(low, high)) + '</mark>';
      cursor = high;
    }
    html += escapeHTML(text.slice(cursor));
    return {
      id: 'P' + String(index + 1).padStart(3, '0'), raw, text, html,
      speaker: retainLabel ? '' : actor?.name ?? '',
      kind: actor ? 'dialogue' : 'action',
      ...extra,
    };
  }

  function splitDirections(text) {
    const source = text.trim();
    const leading = source.match(/^(?:\([^()]*\)|（[^（）]*）|\[[^\[\]]*\])\s*/u);
    const direction = leading?.[0].trim() || '';
    const cues = [direction];
    const speech = source.slice(leading?.[0].length || 0).replace(/[（(]([^()（）]+)[）)]/gu, (match, inner) => {
      if (!/[가-힣]/u.test(inner)) return /[가-힣][(（]/u.test(source) && /^[a-z ]+$/iu.test(inner) ? '' : match;
      cues.push(match);
      return ' ';
    }).replace(/ {2,}/gu, ' ').trim();
    if (/^[\s?？!！.…。]+$/u.test(speech)) return { speech: '', direction: source };
    return { speech, direction: cues.filter(Boolean).join(' ') };
  }

  function isNarrative(text, known) {
    if (/^[가-힣]+[이가은는]\s.+(?:려 하자|려고 하자|고 나서|는 순간)[,.]?$/u.test(text) || stageOnly.test(text) || /^(?:컷\s*\d|CUT\s*\d|(?:FADE|DISSOLVE|CUT TO)\b)/iu.test(text)) return true;
    if (/^(?:저|나|우리|너|제|내|아니|그래)[\s,.!]/u.test(text)) return false;
    const startsWithName = [...known].some(name => text.startsWith(name));
    const namedSubject = [...known].some(name => text.startsWith(name) && /^[이가은는과와]\s/u.test(text.slice(name.length)));
    const statedAction = namedSubject && /다[.。]?$/u.test(text) && !/(?:습니다|입니다|합니다)[.。]?$/u.test(text);
    const narrated = /(?:는다|했다|였다|있다|없다|보인다|인다|나온다|간다|된다|선다|본다|웃는다)[.。]?$/u;
    return statedAction || (narrated.test(text)
      && (startsWithName || /(?:카메라|화면|사진|정적|암전|장면|복도|창|문\s|소리|잠시|사람들)/u.test(text)));
  }

  function collectCast(text, known) {
    const declaration = text.match(/^[-*]?\s*(?:등장인물|출연|인물|CAST)\s*[:：]\s*(.*)$/iu);
    if (!declaration) return false;
    for (const entry of declaration[1].split(/\s*[/,·]\s*/u)) {
      const actor = speakerName(entry.replace(/\s*[（(][^）)]*[）)]\s*$/u, ''));
      if (actor) known.add(actor.name);
    }
    return true;
  }

  function inferTitle(heading) {
    const marked = heading.match(/^(?:제목|부제|TITLE|SUBTITLE)\s*[:：]\s*(.+)$/iu);
    if (marked) return marked[1];
    const conventional = heading.match(/^<\s*([^>]+?)\s*>\s*(?:[-–—·]\s*(.+))?$/u);
    if (conventional) return conventional[2]?.trim().replace(/\.$/u, '') || conventional[1].split(/\s*[:：]\s*/u)[0];
    return heading;
  }

  function parseParagraphs(prefix, paragraphs, filename) {
    const scenes = [];
    const notes = [];
    const known = new Set(projectSpeakers);
    const markState = { count: 0 };
    const namedScene = paragraphs.some(paragraph => paragraph && typeof paragraph.text === 'string' && !paragraph.footnote && identifyScene(cleanHeading(cleanView(paragraph.text))));
    const markedScenes = /\.(?:md|markdown)$/iu.test(filename);
    let scene = null;
    let actTitle = '전체 장면';
    let actNumber = 1;
    let turn = null;
    let turnCount = 0;
    let adjacent = false;
    let inNotes = false;
    let castContinuation = false;
    let sourceTitle = '';
    let detectedTitle = '';

    function registerScene(headingTitle, originalHeading) {
      const number = scenes.length + 1;
      scene = {
        id: prefix + '-S' + pad(number), title: (namedScene || originalHeading ? 'S#' + number + ' · ' : '') + headingTitle,
        shortTitle: headingTitle, sourceHeading: originalHeading, scene_number: number, rows: [],
        actNumber, actTitle, production: [],
      };
      scenes.push(scene);
      turn = null;
      adjacent = false;
      inNotes = false;
      castContinuation = false;
    }

    paragraphs.forEach((source, index) => {
      if (typeof source?.text !== 'string') return;
      const raw = source.text;
      const trimmed = cleanView(raw);
      if (!trimmed) {
        adjacent = false;
        return;
      }
      if (source.footnote) {
        const anchor = Number.isInteger(source.anchor) ? 'P' + String(source.anchor + 1).padStart(3, '0') + ' · ' : '';
        notes.push(anchor + trimmed);
        return;
      }
      const heading = cleanHeading(trimmed);
      const act = identifyAct(heading);
      if (act) {
        if (scenes.some(entry => entry.actNumber === actNumber)) actNumber += 1;
        actTitle = act;
        scene = null;
        turn = null;
        adjacent = false;
        inNotes = false;
        castContinuation = false;
        return;
      }
      const textualHeading = markedScenes && /^#{2,6}\s/u.test(trimmed) && /\s*\/\s*(?:아침|낮|오전|오후|점심|저녁|밤|새벽|DAY|NIGHT)$/iu.test(heading);
      const sceneTitle = identifyScene(heading) || (textualHeading ? heading : '');
      if (sceneTitle) {
        registerScene(sceneTitle, raw);
        if (source.highlights?.length) scene.rows.push(paragraphRow(prefix, source, index, null, markState));
        return;
      }
      if (/^(?:작성자\s*메모|작가\s*메모|작가의\s*말)(?:\s*[:：]|$)/u.test(heading)) inNotes = true;
      if (inNotes) {
        notes.push(trimmed);
        return;
      }
      if (!scene && !scenes.length && /^(?:제목|부제|TITLE|SUBTITLE)\s*[:：]\s*\S/iu.test(heading)) {
        detectedTitle = inferTitle(heading);
        sourceTitle = heading;
        notes.push(trimmed);
        return;
      }
      if (!scene && namedScene && actNumber === 1 && !scenes.length) {
        if (!sourceTitle) {
          sourceTitle = heading;
          detectedTitle = inferTitle(heading);
        }
        notes.push(trimmed);
        return;
      }
      if (!scene && /^#\s+\S/u.test(trimmed)) {
        sourceTitle ||= heading;
        detectedTitle ||= inferTitle(heading);
        notes.push(trimmed);
        return;
      }
      if (!scene) registerScene('전체 장면', '');
      if (collectCast(trimmed, known) || (castContinuation && !explicitSpeech(raw) && /\s[/·]\s/u.test(trimmed))) {
        castContinuation = true;
        scene.rows.push(paragraphRow(prefix, source, index, null, markState, { sourceKind: 'cast' }));
        turn = null;
        adjacent = false;
        return;
      }
      castContinuation = false;
      const actor = explicitSpeech(raw);
      const label = actor || (known.has(trimmed) ? speakerName(trimmed) : null);
      let spoken = null;
      let stageBetweenLines = false;
      if (label) {
        for (const name of label.names) known.add(name);
        turn = { ...label, id: prefix + '-L' + String(++turnCount).padStart(3, '0') };
        if (actor && raw.slice(actor.offset).trim()) spoken = actor;
        adjacent = true;
      } else {
        const markedAction = /^\s*[-*]\s+/u.test(trimmed);
        const isContinuation = turn && !markedAction && !isNarrative(trimmed, known)
          && (adjacent || /^[ \t\u3000]{2,}/u.test(raw));
        stageBetweenLines = Boolean(turn && adjacent && stageOnly.test(trimmed));
        if (isContinuation) spoken = { ...turn, offset: 0 };
        else if (!stageBetweenLines) {
          turn = null;
          adjacent = false;
        }
      }
      const directions = spoken && splitDirections(raw.slice(spoken.offset));
      const row = paragraphRow(prefix, source, index, directions?.speech ? spoken : null, markState);
      scene.rows.push(row);
      if (directions) {
        const { speech, direction } = directions;
        if (speech) scene.production.push({ row, speech, direction, actor: spoken, turnId: turn.id });
        else if (direction) scene.production.push({ row, action: direction, turnId: turn.id });
      } else if (!label && !/^(?:등장인물|작성자 메모|참고 이미지|원문 참고 이미지)(?:\s|[:：]|$)/u.test(trimmed)) {
        scene.production.push({ row, action: trimmed, ...(stageBetweenLines ? { turnId: turn.id } : {}) });
      }
    });
    const populated = scenes.filter(entry => entry.rows.length);
    if (!populated.length) throw new Error('장면에 표시할 대사나 지문이 없습니다. 제목 아래에 대본 본문이 있는지 확인해 주세요.');
    if (!namedScene && !populated.some(entry => entry.sourceHeading)) {
      notes.unshift('장면 제목을 찾지 못해 본문을 한 씬으로 구성했습니다. S#1. 장소 / 시간 형식으로 장면을 나눌 수 있습니다.');
    }
    return { scenes: populated, notes, requiredCount: markState.count, sourceTitle, detectedTitle };
  }

  function speechTicks(text) {
    let units = 0;
    for (const [word] of text.matchAll(wordDuration)) {
      units += /^[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)
        ? 2.7 : Math.max(3.9, word.length * 0.85);
    }
    const pauses = (text.match(/[,.!?。！？…;:]/gu) || []).length * 1.5;
    return Math.max(9, Math.ceil(units + pauses + 3));
  }

  function splitLongSentence(sentence, maxActionTicks) {
    if (speechTicks(sentence) <= maxActionTicks) return [sentence];
    const pieces = [];
    let current = '';
    for (const part of sentence.match(/\S+\s*|\s+/gu) || []) {
      if (current && speechTicks(current + part) > maxActionTicks) {
        pieces.push(current);
        current = '';
      }
      if (speechTicks(part) <= maxActionTicks) {
        current += part;
        continue;
      }
      // Long, unbroken input still needs exact source order and a usable batch length.
      for (const character of part) {
        if (speechTicks(current + character) > maxActionTicks) {
          pieces.push(current);
          current = '';
        }
        current += character;
      }
    }
    if (current) pieces.push(current);
    return pieces;
  }

  function splitSpeech(speech, maxActionTicks) {
    if (speechTicks(speech) <= 70) return [speech];
    const sentences = [];
    let cursor = 0;
    for (const ending of speech.matchAll(stop)) {
      let end = ending.index + ending[0].length;
      while (end < speech.length && /\s/u.test(speech[end])) end += 1;
      sentences.push(speech.slice(cursor, end));
      cursor = end;
    }
    if (cursor < speech.length) sentences.push(speech.slice(cursor));
    return sentences.flatMap(sentence => splitLongSentence(sentence, maxActionTicks));
  }

  function shotFor(entry, segment, firstInScene, continues, priorFrame) {
    const sourceDirection = entry.direction || entry.action || '';
    const physicalCue = /(?:사진|휴대폰|핸드폰|스마트폰|책상|편지|액자|소포|잡지|가방|컵|식판|기타|손|칠판)/u.test(sourceDirection);
    const moveCue = /(?:들어|나가|나오|지나|일어|다가|앉|걷|뛰|문을 열|출입)/u.test(sourceDirection);
    const responseCue = /(?:쳐다|바라|고개|눈길|눈을|웃|놀라|듣|끄덕|미소|대답)/u.test(sourceDirection);
    const endQuestion = /[?？]\s*$/u.test(segment);
    if (physicalCue) return { focus: 'prop', frame: '지문 속 손과 소품', camera: '소품 인서트 후보', cue: '원문에 지정된 소품이나 손동작이 보이는 시점' };
    if (firstInScene || moveCue) return { focus: 'space', frame: '인물과 공간의 관계', camera: '관계가 보이는 전체숏 후보', cue: firstInScene ? '장면 전환과 첫 행동' : '원문에 지정된 이동이나 자세 전환' };
    if (entry.actor?.outside) return { focus: 'offscreen', frame: '화면 밖 화자가 말을 건네는 상황', camera: '지문 속 상대 또는 환경을 확인한 뒤 결정', cue: '화면 밖 대사 시작' };
    if (endQuestion || responseCue) return { focus: 'reaction', frame: endQuestion ? '질문을 건네는 관계' : '지문 속 시선이나 반응', camera: '화자와 청자의 관계를 읽을 수 있는 구도 후보', cue: endQuestion ? '질문의 어구가 끝나는 시점' : '원문의 시선이나 반응이 시작되는 시점' };
    if (continues && priorFrame !== '말을 듣는 관계') return { focus: 'listener', frame: '말을 듣는 관계', camera: '청자 포함 구도 후보', cue: '같은 화자의 다음 문장 시작' };
    if (entry.actor) return { focus: 'speaker', frame: entry.actor.name + '의 발화와 관계', camera: '대화 위치와 시선축을 확인한 뒤 결정', cue: '원문에 배정된 발화 시작' };
    return { focus: 'action', frame: '지문에 지정된 행동', camera: '동작을 읽을 수 있는 구도 후보', cue: '원문에 적힌 다음 행동 시작' };
  }

  function shotItem(scene, entry, number, ticks, start, shot, lines) {
    const content = entry.direction || entry.action || (entry.actor.name + '의 대사와 같은 공간의 관계를 유지한다.');
    return {
      id: scene.id + '-C' + pad(number), parent: scene.id, kind: 'shot', kindLabel: '컷', leaf: true,
      title: '컷 ' + number + ' · ' + shot.frame, display_name: 'S#' + scene.scene_number + ' · 컷 ' + number,
      number, duration: ticks / 10, start: start / 10, end: (start + ticks) / 10,
      media: null, framing: shot.frame, angle: shot.camera, body: content, production: '대본 기반 연출 초안',
      conti: {
        frame: shot.frame, camera: shot.camera, content, transition: shot.cue, dialogue: lines,
        planning_focus: shot.focus,
        source_paragraphs: [entry.row.id],
        detail: { relationship: '앞뒤 컷의 위치·시선·손동작과 원문의 진행을 유지한다.', camera: { lens_mm: null } },
      },
    };
  }

  function planScene(scene, start, maxActionTicks) {
    const shots = [];
    const events = [];
    let now = start;
    for (const [entryIndex, entry] of scene.production.entries()) {
      const segments = entry.speech ? splitSpeech(entry.speech, maxActionTicks) : [''];
      const durations = segments.map(segment => entry.speech ? speechTicks(segment) : Math.min(65, Math.max(19, 14 + Math.ceil(entry.action.length * 0.35))));
      const paragraphEnd = now + durations.reduce((sum, ticks) => sum + ticks, 0);
      const eventId = scene.id + '-' + entry.row.id;
      const previousEvent = events.at(-1);
      if (entry.speech) events.push({ id: eventId, line_id: entry.turnId, paragraph_id: entry.row.id, scene_id: scene.id, speaker: entry.actor.name, text: entry.speech, start: now / 10, end: paragraphEnd / 10 });
      const sameTurnNext = Boolean(entry.turnId && entry.turnId === scene.production[entryIndex + 1]?.turnId);
      segments.forEach((segment, index) => {
        const continuation = index > 0 || Boolean(entry.turnId && entry.turnId === previousEvent?.line_id && now === Math.round(previousEvent.end * 10));
        const camera = shotFor(entry, segment, !shots.length, continuation, shots.at(-1)?.item.framing);
        const lines = entry.speech ? [{
          id: eventId, speaker: entry.actor.name, speakers: entry.actor.names, text: entry.speech, display_text: segment,
          continues: continuation, continues_after: index < segments.length - 1 || sameTurnNext, off_screen: entry.actor.outside,
          start: (now / 10), end: ((now + durations[index]) / 10),
        }] : [];
        const item = shotItem(scene, entry, shots.length + 1, durations[index], now, camera, lines);
        shots.push({
          item, ticks: durations[index], focus: camera.focus, sourceAction: entry.direction || entry.action || '',
          turnId: entry.turnId, eventId: entry.speech ? eventId : null, segment,
          sentenceEnd: !segment || index === segments.length - 1 || /[.!?。！？…]["'”’」』]?\s*$/u.test(segment),
        });
        now += durations[index];
      });
    }
    return { shots, events, end: now };
  }

  // Pick the fewest possible groups without breaking turns, then balance
  // their lengths so a short tail does not need its own generation.
  function planBatches(shots, maxActionTicks) {
    const best = [];
    best[shots.length] = { cuts: 0, words: 0, groups: 0, waste: 0 };
    for (let start = shots.length - 1; start >= 0; start--) {
      let ticks = 0;
      const voices = new Set();
      for (let end = start + 1; end <= shots.length; end++) {
        const shot = shots[end - 1];
        ticks += shot.ticks;
        if (ticks > maxActionTicks) break;
        for (const line of shot.item.conti.dialogue) {
          for (const speaker of line.speakers) voices.add(speaker);
        }
        if (voices.size > 10 && end > start + 1) break;
        const tail = best[end];
        const splitTurn = Boolean(shot.turnId && shot.turnId === shots[end]?.turnId);
        const next = {
          end,
          words: tail.words + Number(splitTurn && !shot.sentenceEnd),
          cuts: tail.cuts + Number(splitTurn),
          groups: tail.groups + 1,
          waste: tail.waste + (maxActionTicks - ticks) ** 2,
        };
        const current = best[start];
        if (!current || next.words < current.words ||
            (next.words === current.words && (next.cuts < current.cuts ||
            (next.cuts === current.cuts && (next.groups < current.groups ||
            (next.groups === current.groups && next.waste < current.waste)))))) best[start] = next;
      }
      if (!best[start]) throw new Error('마지막 1초를 포함해 45초 안에 들어오도록 대사와 동작을 나눠 주세요.');
    }
    return best;
  }

  function approvedReference(catalog, name, kind) {
    const entry = catalog && Object.prototype.hasOwnProperty.call(catalog, name) ? catalog[name] : null;
    if (typeof entry?.filename !== 'string' || typeof entry?.url !== 'string') return null;
    const extensions = kind === 'image' ? /\.(?:png|jpg|jpeg|webp)$/iu : /\.(?:wav|mp3)$/iu;
    const url = entry.url;
    if (!url.startsWith('media/') || !extensions.test(url)) return null;
    try {
      if (decodeURIComponent(url).split('/').some(part => !part || part === '..' || part === '.' || /[\\?#\x00-\x1f]/u.test(part))) return null;
    } catch {
      return null;
    }
    const filename = entry.filename.trim();
    if (!filename) return null;
    const { sha256, attachment_note, prompt_en } = entry;
    return { url, filename, sha256, attachment_note, prompt_en };
  }

  function promptReferences(scene, shots, number, previousId, assets) {
    const pending = (kind, label, role, status = 'pending_reference') => ({
      tag: '준비 중', kind, label, role, status, filename: '', url: null,
    });
    const base = number === 1
      ? pending('image', scene.shortTitle + ' · 장소 구조·배치 참조', 'location')
      : { ...pending('video', '같은 씬 직전 묶음의 생성 영상', 'continuity', 'pending_generation'), depends_on_group: previousId };
    if (previousId) {
      base.tag = '@VIDEO1';
      base.filename = previousId + '_채택본.mp4';
    }
    const speakers = [...new Set(shots.flatMap(shot => shot.item.conti.dialogue.flatMap(line => line.speakers)))];
    const visible = [...new Set(shots.filter(shot => shot.focus !== 'prop').flatMap(shot => shot.item.conti.dialogue.filter(line => !line.off_screen).flatMap(line => line.speakers)))]
      .filter(speaker => !/^(?:모두|다같이|학생들|사람들|나레이션|내레이션)$/u.test(speaker));
    const location = assets?.locations?.[scene.shortTitle];
    const counters = { image: 0, audio: 0 };
    if (number === 1 && location) {
      Object.assign(base, { tag: '@IMAGE1', status: 'ready', url: location.url, filename: location.filename });
      counters.image++;
    }
    const characterRef = (speaker, kind, role, description, catalog) => {
      const approved = approvedReference(catalog, speaker, kind);
      const tag = kind === 'image' ? '@IMAGE' : '@AUDIO';
      return {
        ...pending(kind, speaker + ' ' + description, role),
        character: speaker,
        ...(approved ? { ...approved, status: 'ready', tag: tag + (++counters[kind]) } : {}),
      };
    };
    return [
      base,
      ...visible.map(speaker => characterRef(speaker, 'image', 'character', '외형 참조', assets?.characters)),
      ...speakers.map(speaker => characterRef(speaker, 'audio', 'voice', '음색 참조', assets?.voices)),
    ];
  }

  const optics = {
    prop: '29° detail on the scripted prop and contact',
    space: '63° wide on the characters and their surroundings',
    offscreen: '47° medium frame on the visible subject',
    reaction: '47° medium framing on the scripted exchange',
    listener: '47° medium framing with the established listener in view',
    speaker: '47° medium on the scripted speaker',
    action: '47° medium on the scripted action',
  };

  function actingNotes(shots) {
    const notes = new Map();
    for (let index = 0; index < shots.length - 1; index += 1) {
      const question = shots[index].item.conti.dialogue[0];
      const reply = shots[index + 1].item.conti.dialogue[0];
      if (!question || !reply || question.off_screen || reply.off_screen || question.speaker === reply.speaker) continue;
      if (!/[?？]["”’']?\s*$/u.test(question.display_text)) continue;
      notes.set(shots[index].item.id, question.speaker + ' asks for the information in the spoken question. ' + reply.speaker + ' listens through its final word.');
      notes.set(shots[index + 1].item.id, reply.speaker + ' takes the next scripted turn. ' + question.speaker + ' follows the words they receive.');
    }
    return notes;
  }

  function previsPlacement(cut, opening) {
    if (!cut || cut.focus === 'prop') return '';
    const subjects = new Set(cut.camera.subjectIds || []);
    return cut.cast.filter(actor => (!subjects.size || subjects.has(actor.id)) &&
      (opening ? actor.fromVisible : actor.visible) !== false).map(actor => {
      const x = opening ? actor.fromX : actor.x;
      const y = opening ? actor.fromY : actor.y;
      const side = x < 3.34 ? 'left' : x > 6.66 ? 'right' : 'center';
      const depth = y < 2 ? 'foreground' : y > 4 ? 'background' : 'middle distance';
      return actor.name + ' at ' + side + ' in the ' + depth;
    }).join('; ');
  }

  function happyWanPrompt(scene, shots, references, notes, previsCuts, finish, leadOutTicks) {
    let ticks = 0;
    const stages = shots.map(shot => {
      const start = (ticks / 10).toFixed(2);
      ticks += shot.ticks;
      return { ...shot, start, end: (ticks / 10).toFixed(2), previs: previsCuts.get(shot.item.id) };
    });
    const total = ((ticks + leadOutTicks) / 10).toFixed(2);
    const active = references.filter(reference => reference.status === 'ready' && reference.url);
    const activeLines = active.map(reference => reference.role === 'location'
      ? reference.tag + ' = ' + reference.label + ' — use only the layout and the permanent furniture. Follow the scripted time and weather.'
      : reference.tag + ' = ' + reference.character
      + (reference.role === 'voice' ? ' — match the reference for voice timbre. Use the scripted words and timing.'
        : ' — ' + (reference.prompt_en || 'match the reference for face, hair, and build. Follow any wardrobe changes given in the script.')));
    if (references[0].role === 'continuity') {
      activeLines.unshift('@VIDEO1 = previous approved clip from the same scene. Continue from its final posture, eyelines, props and lighting. Do not repeat the previous audio or action.');
    }
    const first = stages[0];
    const firstLine = first.item.conti.dialogue[0];
    const opening = first.sourceAction && !closingBlack.test(first.sourceAction)
      ? 'Open on this visible task: “' + first.sourceAction + '”.'
      : firstLine && !firstLine.off_screen
        ? 'Begin on ' + firstLine.speaker + ' in the scripted setting, at the start of the assigned speech.'
        : 'Begin on the visible setting and its scripted occupants.';
    const acting = stages.flatMap(stage => {
      const note = notes.get(stage.item.id);
      return note ? ['At ' + stage.start + '–' + stage.end + 's: ' + note] : [];
    });
    const action = stages.map((stage, index) => {
      const line = stage.item.conti.dialogue[0];
      const voice = line && ('Spoken once by ' + line.speaker + (line.off_screen ? ', off screen' : '') + ': “' + line.display_text.trimEnd() + '”');
      const fov = stage.previs?.camera?.fov;
      const framing = fov ? optics[stage.focus].replace(/^\d+°/u, fov + '°') : optics[stage.focus];
      const isLast = index === stages.length - 1;
      const scriptedBlack = isLast && closingBlack.test(stage.sourceAction);
      const heading = stage.start + '–' + (isLast ? total : stage.end) + 's — CUT ' + pad(index + 1) + ' — ' + framing + (index ? ' — HARD CUT' : '');
      const from = previsPlacement(stage.previs, true);
      const to = previsPlacement(stage.previs, false);
      if (from || to) stage.item.conti.previs_blocking = { opening: from, closing: to };
      return [
        heading,
        index > 0 && from && 'Opening positions in the established space: ' + from + '.',
        stage.sourceAction && (scriptedBlack ? 'Post-edit cue only, after the hold: ' : 'Scripted physical cue: ') + '“' + stage.sourceAction + '”.',
        voice,
        line?.continues && 'Keep the same voice and cadence through this fragment.',
        scriptedBlack && 'Keep the image visible through the final hold. Place the scripted closing transition at the edit point immediately after it.',
        isLast && stage.end + '–' + total + 's — FINAL HOLD. Lock the camera for the final second as directed below.',
        'END STATE: ' + (to ? to + '. ' : '') + 'Retain the orientation and prop placement reached at ' + stage.end + 's.',
      ].filter(Boolean).join('\n');
    });
    const location = scene.sourceHeading
      ? 'Use this location and time from the script: “' + scene.shortTitle + '”.'
      : 'Set the action in the space established by the scripted cues.';
    const format = stages.length === 1
      ? 'One continuous shot, ' + total + 's. Hold the framing through the full interval.'
      : 'Timed multishot, ' + total + 's total. HARD CUT at the listed boundaries and hold the framing within each stage.';
    const speech = stages.some(stage => stage.item.conti.dialogue.length);
    const blocks = [
      ['Happy Wan · 16:9 · 1080p · Audio ON · ' + total + 's'],
      ['SCENE CONTEXT', scene.id.split('-S')[0].slice(1) + '화 · ' + scene.title, location,
        ...(scene.blockingNotes || [])],
      activeLines.length && ['ACTIVE REFERENCES', ...activeLines],
      ['FIRST FRAME / BLOCKING', opening,
        first.item.conti.previs_blocking?.opening && 'Opening positions in the established space: ' +
          first.item.conti.previs_blocking.opening + '.'].filter(Boolean),
      ['FORMAT MODE', format],
      ['OPTICS', 'Use the field of view specified at each timestamp.'],
      ['CAMERA', 'Hold the stage framing and focus through each interval. Establish the screen axis from the scripted positions.'],
      acting.length && ['ACTING TASK', ...acting, 'Eyes stay engaged in the scripted exchange. Keep breathing and blinking natural.'],
      ['ACTION', action.join('\n\n')],
      ['AUDIO', speech ? 'Speak only the lines marked “Spoken once”. Treat every other cue as silent direction.' : 'No spoken lines in this group.'],
      ['STYLE', 'Naturalistic live-action drama. Real-time movement.'],
      ['POSITIVE LOCKS',
        'Maintain the established screen direction, people, prop positions, and light across cuts.',
        'Keep the original scripted action and dialogue order.',
      ],
    ];
    return blocks.filter(Boolean).map(block => block.join('\n')).join('\n\n') + '\n\n' + finish.instructions + '\n';
  }

  function promptGroups(scene, shots, assets, previsCuts, finish, leadOutTicks, maxActionTicks) {
    const groups = [];
    const notes = actingNotes(shots);
    const batches = planBatches(shots, maxActionTicks);
    let start = 0;
    while (start < shots.length) {
      const end = batches[start].end;
      const segment = shots.slice(start, end);
      const batch = groups.length + 1;
      const id = scene.id + '-G' + pad(batch);
      const references = promptReferences(scene, segment, batch, groups.at(-1)?.id, assets);
      const ticks = segment.reduce((sum, shot) => sum + shot.ticks, 0);
      const text = happyWanPrompt(scene, segment, references, notes, previsCuts, finish, leadOutTicks);
      groups.push({
        id, scene_id: scene.id, scene_title: scene.title,
        display_name: 'S#' + scene.scene_number + ' · 생성 초안 ' + batch,
        shot_ids: segment.map(shot => shot.item.id), text, text_url: null,
        generation_seconds: (ticks + leadOutTicks) / 10, action_seconds: ticks / 10,
        lead_in_seconds: 0, lead_out_seconds: leadOutTicks / 10, references,
        first_shot_start: segment[0].item.start, last_shot_end: segment.at(-1).item.end,
        audio_event_ids: [...new Set(segment.map(shot => shot.eventId).filter(Boolean))],
        source_paragraph_ids: [...new Set(segment.flatMap(shot => shot.item.conti.source_paragraphs))],
        status: 'draft', generation_status: 'not_generated', dialogue_layout: 'spoken_spans_per_cut',
        requires_previous_generated_video: batch > 1, within_design_target_45_seconds: true,
      });
      start = end;
    }
    return groups;
  }

  function build({ number, title, filename, paragraphs, assets }) {
    const episode = number;
    if (!root.StudioEpisodes.validEpisode(episode)) throw new Error('과와 회차를 2-3 형식으로 입력해 주세요.');
    if (!Array.isArray(paragraphs) || !paragraphs.length) throw new Error('읽을 수 있는 대본 문단이 없습니다.');
    const finish = root.StudioPromptFinish ?? (typeof module === 'object' && module.exports
      ? require('./studio-prompt-finish.js') : null);
    if (!finish) throw new Error('프롬프트 음향·마지막 정지 규칙을 불러오지 못했습니다.');
    const leadOutTicks = Math.round(finish.holdSeconds * 10);
    const maxActionTicks = finish.maxSeconds * 10 - leadOutTicks;
    const prefix = 'E' + pad(episode);
    const sourceName = String(filename ?? '').trim();
    const parsed = parseParagraphs(prefix, paragraphs, sourceName);
    // Preserve staging instructions from the production memos of the approved lessons.
    for (const scene of parsed.scenes) {
      if (scene.shortTitle === '도서관 앞 / 저녁' && scene.rows.some(r => r.raw.includes('우산 하나'))) {
        scene.blockingNotes = ['Keep the rain visible beyond the library entrance. As they leave, 트랑 and 시우 share one umbrella. Follow the scripted reveal of the umbrella.'];
      }
      if (scene.shortTitle === '과기대 근처 카페 / 낮' && parsed.notes.some(n => n.includes('아델과 루카스와 좀 떨어져'))) {
        scene.blockingNotes = ['Keep the students at their own table. The separate table and chair they point to are across the café, beyond arm’s reach. Place the unattended laptop near the restroom, away from 아델 and 루카스.'];
      }
      if (scene.shortTitle.startsWith('에필로그') && parsed.notes.some(n => n.includes('멀리 있는 가방'))) {
        scene.blockingNotes = ['Outside the library, 트랑 and 나디아 sit side by side in the selfie frame. Keep 나디아’s bag on a distant chair in sight. 트랑 points across to it on the scripted cue.'];
      }
    }
    const episodeTitle = String(title ?? '').trim() || parsed.detectedTitle;
    const items = [];
    const scriptScenes = [];
    const audioEvents = [];
    const scenePlans = [];
    let runningTime = 0;
    let lastAct = null;

    for (const scene of parsed.scenes) {
      if (lastAct !== scene.actNumber) {
        lastAct = scene.actNumber;
        items.push({ id: prefix + '-A' + pad(lastAct), parent: null, kind: 'act', kindLabel: '액트', title: scene.actTitle, leaf: false, media: null });
      }
      const plan = planScene(scene, runningTime, maxActionTicks);
      const { id, title: sceneTitle, sourceHeading, scene_number, rows } = scene;
      items.push({
        id, kind: 'scene', kindLabel: '씬', parent: prefix + '-A' + pad(lastAct), title: sceneTitle,
        short_title: scene.shortTitle, scene_number, leaf: false, media: null, duration: (plan.end - runningTime) / 10,
      });
      items.push(...plan.shots.map(shot => shot.item));
      scenePlans.push({ scene, shots: plan.shots });
      audioEvents.push(...plan.events);
      scriptScenes.push({ id, title: sceneTitle, sourceHeading, scene_number, rows });
      runningTime = plan.end;
    }
    if (!items.some(item => item.leaf)) throw new Error('씬 제목과 인물 목록만 읽었습니다. 장면 안에 대사 또는 지문이 있는지 확인해 주세요.');
    const data = {
      number: episode, title: episodeTitle, items,
      script: {
        scenes: scriptScenes, notes: parsed.notes, required_count: parsed.requiredCount, required_label: '원문 강조',
        dialogue_count: audioEvents.length, sourceTitle: parsed.sourceTitle || episodeTitle, sourceFilename: sourceName,
      },
      prompt_candidates: [], episode_duration: runningTime / 10,
      full_movie: null, act_movies: [], scene_movies: [],
      prompt_note: 'Happy Wan · 최대 45초 · 마지막 컷 1초 포함. 원문 대사와 한국어 마무리 지시를 포함합니다. 생성 전 컷 구도와 참조 파일을 확인하세요.',
      source_files: sourceName ? [{ label: '업로드 원본 대본', path: sourceName }] : [],
      audio_events: audioEvents, external_generation_verified: false,
    };
    const previs = root.StudioPrevisPlan?.build(data);
    const previsCuts = new Map((previs?.cuts || []).map(cut => [cut.id, cut]));
    data.previs_plan = previs || null;
    data.previs_note = previs ? '대본 기반 블록 프리비즈 · 배치와 움직임 초안' : '대본을 기준으로 추정한 컷 시간과 무음 타이밍';
    data.team_prompt_groups = scenePlans.flatMap(plan => promptGroups(plan.scene, plan.shots, assets, previsCuts, finish, leadOutTicks, maxActionTicks));
    return { number: episode, title: episodeTitle, data };
  }

  const api = Object.freeze({ build });
  root.StudioEpisodeBuilder = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
