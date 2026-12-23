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

  const actHeading = /^(?:#{1,6}\s+)?(?:(?:ACT|액트)\s*#?\s*\d{1,3}|(?:제\s*)?\d{1,3}\s*막|막\s*\d{1,3})(?=$|[\s.．:：·)\-–])/iu;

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
        id: prefix + '-S' + pad(number), title: 'S#' + number + ' · ' + headingTitle,
        shortTitle: headingTitle, sourceHeading: originalHeading, scene_number: number, rows: [],
        production: [],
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
      // Act headings in older scripts are separators, never scene nodes or dialogue.
      if (actHeading.test(heading)) {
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
      if (!scene && namedScene && !scenes.length) {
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

  function planScene(scene, start, maxActionTicks, padReplies = false) {
    const shots = [];
    const events = [];
    let now = start;
    for (const [entryIndex, entry] of scene.production.entries()) {
      const segments = entry.speech ? splitSpeech(entry.speech, maxActionTicks) : [''];
      const durations = segments.map(segment => entry.speech
        ? Math.max(padReplies ? 10 : 0, speechTicks(segment))
        : Math.min(65, Math.max(19, 14 + Math.ceil(entry.action.length * 0.35))));
      const paragraphEnd = now + durations.reduce((sum, ticks) => sum + ticks, 0);
      const eventId = scene.id + '-' + entry.row.id;
      const previousEvent = events.at(-1);
      if (entry.speech) events.push({ id: eventId, line_id: entry.turnId, paragraph_id: entry.row.id, scene_id: scene.id, speaker: entry.actor.name, text: entry.speech, start: now / 10, end: paragraphEnd / 10 });
      const sameTurnNext = Boolean(entry.turnId && entry.turnId === scene.production[entryIndex + 1]?.turnId);
      segments.forEach((segment, index) => {
        const continuation = index > 0 || Boolean(entry.turnId && entry.turnId === previousEvent?.line_id && now === Math.round(previousEvent.end * 10));
        // This is a timing interval. The director decides whether it calls for a cut.
        const camera = {frame:'대본 구간', camera:'', cue:'', focus:'action'};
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
    // Keep approved sub-second reactions in their original timing. If a short
    // reply cannot share a clip, allow it a full second in the shared previs.
    if (!padReplies && shots.some(s => s.ticks < 10) && !planBatches(shots, maxActionTicks)[0]) {
      return planScene(scene, start, maxActionTicks, true);
    }
    return { shots, events, end: now };
  }

  // Pick a complete path through the scene. Don't cut mid-sentence to fill
  // a request. Prefer a real cut between complete sentences, even when
  // the same actor continues on the other side of that camera change.
  // The retired, balanced layout is used only to resume existing jobs.
  function planBatches(shots, maxActionTicks, maxVoices, episodeVoices, previous = false) {
    const priorities = previous ? ['words', 'cuts', 'held', 'groups', 'waste']
      : ['words', 'held', 'groups', 'cuts', 'shortfall', 'front'];
    const best = [];
    best[shots.length] = { cuts: 0, words: 0, held: 0, groups: 0, waste: 0, shortfall: 0 };
    for (let start = shots.length - 1; start >= 0; start--) {
      let ticks = 0;
      const voices = new Map();
      for (let end = start + 1; end <= shots.length; end++) {
        const shot = shots[end - 1];
        ticks += shot.ticks;
        if (ticks > maxActionTicks) break;
        for (const line of shot.item.conti.dialogue) {
          for (const speaker of line.speakers) voices.set(speaker,(voices.get(speaker)||0)+1);
        }
        // A guest needs a slot iff at least one of their cues falls outside
        // this candidate. A longer candidate can therefore need fewer slots.
        if (voices.size > maxVoices && end > start + 1) {
          const refs = [...voices].filter(([name,n])=>root.StudioVariants?.regularVoice(name) ||
            !episodeVoices || episodeVoices.get(name) > n);
          if (refs.length > maxVoices) continue;
        }
        const tail = best[end];
        // A one-second hold leaves at least one second of action in a 2s request.
        if (ticks < 10 || !tail) continue;
        const splitTurn = Boolean(shot.turnId && shot.turnId === shots[end]?.turnId);
        const next = {
          end,
          words: tail.words + Number(splitTurn && !shot.sentenceEnd),
          cuts: tail.cuts + Number(splitTurn),
          held: tail.held + Number(Boolean(shots[end]?.item.conti.same_camera)),
          groups: tail.groups + 1,
          waste: tail.waste + (maxActionTicks - ticks) ** 2,
          // Keep five seconds of action if the final request can accommodate
          // it without another job or a worse cut. Then fill this job first.
          shortfall: end === shots.length ? Math.max(0, 50 - ticks) : tail.shortfall,
          front: -ticks,
        };
        const current = best[start];
        const key = current && priorities.find(k => next[k] !== current[k]);
        if (!current || (key && next[key] < current[key])) best[start] = next;
      }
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

  function promptReferences(scene, shots, number, previousId, assets, previsCuts) {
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
    const visible = [...new Set(shots.flatMap(shot => {
      const cut = previsCuts.get(shot.item.id);
      const subjects = cut ? cut.cast.filter(a => (a.visible || a.fromVisible) &&
        (cut.camera.subjectIds.includes(a.id) || (cut.camera.mode === 'wide' && a.visible))).map(a => a.name) : [];
      return subjects.concat(shot.item.conti.dialogue.filter(l => !l.off_screen).flatMap(l => l.speakers));
    }))].filter(speaker => !/^(?:모두|다같이|학생들|사람들|나레이션|내레이션)$/u.test(speaker));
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

  const namesEN = {트랑:'Trang', 나디아:'Nadia', 아델:'Adele', 루카스:'Lucas', 장홍:'Zhang Hong', 시우:'Siu', 준영:'Jun-young', '김 선생님':'Teacher Kim'};
  function endState(cut, position) {
    const changes = cut.props.filter(p => p.type==='handheld' &&
      (p.fromHolderId!==p.holderId || p.fromVisible!==p.visible || p.fromState!==p.state));
    const states = changes.map(p=>{
      const holder = cut.cast.find(a=>a.id===p.holderId);
      return p.label + (holder?' with '+holder.name:p.visible?' in place':' out of sight')+(p.state?' ('+p.state+')':'');
    });
    return [position,...states].filter(Boolean).join(', ') || 'Maintain the established eyeline and positions';
  }

  function videoPrompt(scene, shots, references, previsCuts, finish, leadOutTicks, maxSeconds) {
    let ticks = 0;
    const stages = shots.map(shot => {
      const start = (ticks / 10).toFixed(2);
      ticks += shot.ticks;
      return { ...shot, start, end: (ticks / 10).toFixed(2), previs: previsCuts.get(shot.item.id) };
    });
    const total = ((ticks + leadOutTicks) / 10).toFixed(2);
    const active = references.filter(reference => reference.status === 'ready' && reference.url);
    const wardrobe = /다른 옷|가운|갈아입/.test(shots.map(s=>s.item.conti.content).join(' '));
    const activeLines = active.map(reference => reference.role === 'location'
      ? reference.tag + ' = ' + reference.label + ' — use only the layout and the permanent furniture. Follow the scripted time and weather.'
      : reference.tag + ' = ' + reference.character + (Object.hasOwn(namesEN, reference.character) ? ' ('+namesEN[reference.character]+')' : '')
      + (reference.role === 'voice' ? ' — match the reference for voice timbre. Use the scripted words and timing.'
        : ' — ' + (wardrobe && reference.character==='트랑' ? 'match face, hair and proportions only. Use the scripted change of clothes for this scene.' : reference.prompt_en || 'match the reference for face, hair, and build. Follow any wardrobe changes given in the script.')));
    if (references[0].role === 'continuity') {
      activeLines.unshift('@VIDEO1 = previous approved clip from the same scene, when attached. Continue from its final posture, eyelines, props and lighting. Do not repeat the previous audio or action.');
    }
    const first = stages[0];
    const continuity = references[0].role === 'continuity';
    const opening = (continuity ? 'Original geography for orientation only. Do not reset to the start. ' : '') + first.previs.layout;
    const carried = first.previs.props.filter(p=>p.fromVisible && p.fromHolderId)
      .map(p => p.label+' with '+first.previs.cast.find(a=>a.id===p.fromHolderId)?.name);
    const reset = continuity ? 'Continue at the current marks. ' + first.previs.cast.filter(a=>a.fromVisible)
      .map(a=>a.name+' '+(a.fromPose==='ground'?'seated on the ground':a.fromPose)).concat(carried).join(', ')+'.' : '';
    let shotNumber = 0;
    const action = stages.map((stage, index) => {
      const cut = stage.previs, cam = cut.camera, positions = stage.item.conti.previs_blocking;
      const line = stage.item.conti.dialogue[0];
      const onCamera = line && cut.cast.some(a => line.speakers.includes(a.name) && cam.subjectIds.includes(a.id));
      const voice = line && ('Spoken once by ' + line.speaker + (line.off_screen || !onCamera ? ', off screen' : '') +
        ': “' + line.display_text.trimEnd() + '”');
      const keep = cam.held && index>0;
      if (!keep) shotNumber++;
      const heading = stage.start + '–' + stage.end + 's — ' +
        (keep ? 'CONTINUE ' : index ? 'HARD CUT to ' : '') + 'SHOT ' + pad(shotNumber) +
        (keep ? ' · same frame' : ' · ' + cam.en + ', ' + cam.fov+'° horizontal FOV, yaw '+cam.yaw+'°, pitch '+cam.pitch+'° down');
      const last = index===stages.length-1;
      return [
        heading,
        !keep && index>0 && positions.opening && 'Frame: '+positions.opening+'.',
        cut.action,
        voice,
        line?.continues && 'Carry the original cadence across the boundary.',
        'END STATE: ' + endState(cut,positions.closing) + '.',
        last && stage.end + '–' + total + 's — FINAL HOLD. Lock the camera through the last second.',
        last && cut.blackout && 'Keep this same live framing until the end. No graphics, overlays or fade.',
        last && !cut.blackout && closingBlack.test(stage.sourceAction) && 'Post-edit only: cut to black after the hold.',
      ].filter(Boolean).join('\n');
    });
    const location = scene.sourceHeading
      ? 'Use this location and time from the script: “' + scene.shortTitle + '”.'
      : 'Set the action in the space established by the scripted cues.';
    const format = shotNumber === 1
      ? 'One continuous shot, ' + total + 's. Hold the framing through the full interval.'
      : 'Timed multishot, ' + total + 's total. Cut only where HARD CUT is marked. CONTINUE keeps the same take.';
    const speech = stages.some(stage => stage.item.conti.dialogue.length);
    const blocks = [
      [(maxSeconds === 30 ? 'Muse Video 2.0' : 'Happy Wan') + ' · 16:9 · 720p · Audio ON · ' + total + 's'],
      ['SCENE CONTEXT', scene.id.split('-S')[0].slice(1) + '화 · ' + scene.title, location,
        ...(scene.blockingNotes || [])],
      activeLines.length && ['ACTIVE REFERENCES', ...activeLines],
      ['FIRST FRAME / BLOCKING', opening, reset,
        continuity && first.previs.camera.held && maxSeconds < finish.maxSeconds &&
          'Continue the exact final camera position and framing of @VIDEO1 as one uninterrupted take. No cut or reset at the join.',
        first.item.conti.previs_blocking?.opening && 'Opening positions in the established space: ' +
          first.item.conti.previs_blocking.opening + '.'].filter(Boolean),
      ['FORMAT MODE', format],
      ['OPTICS', 'Use the field of view specified at each timestamp.'],
      ['CAMERA', 'Use the first room axis as zero. Positive yaw places the camera to its right. Preserve eyelines, furniture and direction of travel.'],
      ['ACTING TASK', 'Let the listener react to the cue as it lands. Only the visible speaker articulates the line. Keep breathing and blinking natural.'],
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

  function promptGroups(scene, shots, assets, previsCuts, finish, leadOutTicks, maxSeconds, episodeVoices, mode) {
    const groups = [];
    const motion = root.StudioMotion || (typeof require==='function' && require('./studio-motion.js'));
    if(!motion)throw Error('동작별 묶음 기준을 불러올 수 없습니다. 제작실을 다시 열어 주세요.');
    const intervals=shots.map((shot,i)=>{
      const turn=Boolean(shot.turnId && shots[i-1]?.turnId===shot.turnId);
      const lines=shot.item.conti.dialogue;
      const cut=previsCuts.get(shot.item.id);
      const direction=shot.item.conti.content+' '+(cut?.action||'');
      return {ms:shot.ticks*100,level:motion.classify(direction,lines.length>0,cut),
        locked:!!(cut?.joinPrevious || i && previsCuts.get(shots[i-1].item.id)?.joinNext),
        breakBefore:maxSeconds===45&&!!cut?.breakBefore,held:shot.item.conti.same_camera,settled:!turn,turn,word:turn&&!shots[i-1].sentenceEnd,
        voices:lines.flatMap(line=>line.speakers)};
    });
    const batches = mode==='motion'
      ? motion.partition(intervals,maxSeconds,0,leadOutTicks*100,episodeVoices)
      : planBatches(shots, maxSeconds * 10 - leadOutTicks, maxSeconds === 30 ? 5 : 10, episodeVoices, mode==='previous');
    if (!batches[0]) throw new Error('마지막 1초를 포함해 ' + maxSeconds + '초 안에 들어오도록 대사와 동작을 나눠 주세요.');
    let start = 0;
    while (start < shots.length) {
      const end = batches[start].end;
      const segment = shots.slice(start, end);
      const batch = groups.length + 1;
      const id = scene.id + '-G' + pad(batch);
      const references = promptReferences(scene, segment, batch, groups.at(-1)?.id, assets, previsCuts);
      const ticks = segment.reduce((sum, shot) => sum + shot.ticks, 0);
      const text = videoPrompt(scene, segment, references, previsCuts, finish, leadOutTicks, maxSeconds);
      groups.push({
        id, scene_id: scene.id, scene_title: scene.title, adaptive:mode==='motion',
        motion:motion.describe(intervals.slice(start,end),maxSeconds,(ticks+leadOutTicks)/10,mode==='motion'),
        display_name: 'S#' + scene.scene_number + ' · 생성 초안 ' + batch,
        shot_ids: segment.map(shot => shot.item.id), text, text_url: null,
        generation_seconds: (ticks + leadOutTicks) / 10, action_seconds: ticks / 10,
        lead_in_seconds: 0, lead_out_seconds: leadOutTicks / 10, references,
        first_shot_start: segment[0].item.start, last_shot_end: segment.at(-1).item.end,
        audio_event_ids: [...new Set(segment.map(shot => shot.eventId).filter(Boolean))],
        source_paragraph_ids: [...new Set(segment.flatMap(shot => shot.item.conti.source_paragraphs))],
        status: 'draft', generation_status: 'not_generated', dialogue_layout: 'spoken_spans_per_cut',
        requires_previous_generated_video: batch > 1, within_design_target_45_seconds: true,
        continues_camera: batch > 1 && Boolean(segment[0].item.conti.same_camera),
      });
      start = end;
    }
    return groups;
  }

  // Reuse the original script intervals and camera plan for already approved
  // runs. Keep this out of serialized episode data and browser drafts.
  const previousLayouts = new WeakMap();

  function build({ number, title, filename, paragraphs, assets }) {
    const episode = number;
    if (!root.StudioEpisodes.validEpisode(episode)) throw new Error('과와 회차를 2-3 형식으로 입력해 주세요.');
    if (!Array.isArray(paragraphs) || !paragraphs.length) throw new Error('읽을 수 있는 대본 문단이 없습니다.');
    const finish = root.StudioPromptFinish ?? (typeof module === 'object' && module.exports
      ? require('./studio-prompt-finish.js') : null);
    if (!finish) throw new Error('프롬프트 음향·마지막 정지 규칙을 불러오지 못했습니다.');
    const leadOutTicks = Math.round(finish.holdSeconds * 10);
    // Share one script, shot list and previs. Even the shortest edition must
    // be able to fit each individual interval with its final hold.
    const limits = [finish.maxSeconds, 30];
    const maxActionTicks = Math.min(...limits) * 10 - leadOutTicks;
    const prefix = 'E' + pad(episode);
    const sourceName = String(filename ?? '').trim();
    const parsed = parseParagraphs(prefix, paragraphs, sourceName);
    // Preserve staging instructions from the production memos of the approved lessons.
    for (const scene of parsed.scenes) {
      if (scene.shortTitle === '도서관 앞 / 저녁' && scene.rows.some(r => r.raw.includes('우산 하나'))) {
        scene.blockingNotes = ['Keep the rain visible beyond the library entrance. As they leave, 트랑 and 시우 share one umbrella. Follow the scripted reveal of the umbrella.'];
      }
      if (scene.shortTitle === '과기대 근처 카페 / 낮' && parsed.notes.some(n => n.includes('아델과 루카스와 좀 떨어져'))) {
        scene.blockingNotes = ['Keep the students at their own table. The separate table and chair they point to are across the café, beyond arm’s reach. The laptop on the chair and the laptop on the other table have plain blank lids. The phone stays on its own table.'];
      }
      if (scene.shortTitle.startsWith('에필로그') && parsed.notes.some(n => n.includes('멀리 있는 가방'))) {
        scene.blockingNotes = ['Outside the library, 트랑 and 나디아 sit side by side in the selfie frame. Include the chair immediately to 나디아’s right with her bag within reach from the start. Keep doorway, planters, paving and framing fixed. 트랑 points without moving seats.'];
      }
    }
    const episodeTitle = String(title ?? '').trim() || parsed.detectedTitle;
    const items = [];
    const scriptScenes = [];
    const audioEvents = [];
    const scenePlans = [];
    let runningTime = 0;

    for (const scene of parsed.scenes) {
      const plan = planScene(scene, runningTime, maxActionTicks);
      const { id, title: sceneTitle, sourceHeading, scene_number, rows } = scene;
      items.push({
        id, kind: 'scene', kindLabel: '씬', parent: null, title: sceneTitle,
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
      full_movie: null, scene_movies: [],
      source_files: sourceName ? [{ label: '업로드 원본 대본', path: sourceName }] : [],
      audio_events: audioEvents, external_generation_verified: false,
    };
    const director = root.StudioPrevisPlan ?? (typeof module === 'object' && module.exports ? require('./studio-previs-plan.js') : null);
    if (!director) throw new Error('프리비즈 연출 파일을 불러오지 못했습니다. 새로고침해 주세요.');
    const previs = director.build(data);
    const previsCuts = new Map((previs?.cuts || []).map(cut => [cut.id, cut]));
    // Retime the shared script clock once, before either edition is partitioned.
    // A contact may need more time than the line spoken during it.
    if(previs.cuts.some(c=>c.minSeconds>c.duration)){
      const events=new Map(audioEvents.map(e=>[e.id,e]));
      let now=0;
      for(const {scene,shots} of scenePlans){
        const anchor=now;
        for(const shot of shots){
          const item=shot.item, cut=previsCuts.get(item.id);
          shot.ticks=Math.max(shot.ticks,Math.ceil(10*(cut.minSeconds||0)));
          const start=now/10, end=(now+=shot.ticks)/10;
          for(const obj of [item,cut])Object.assign(obj,{start,end,duration:shot.ticks/10});
          for(const line of item.conti.dialogue){
            const event=events.get(line.id);
            if(!event.retimed){event.start=start;event.retimed=true;}
            event.end=end;
            Object.assign(line,{start,end});
          }
        }
        items.find(i=>i.id===scene.id).duration=(now-anchor)/10;
      }
      for(const e of audioEvents)delete e.retimed;
      data.episode_duration=now/10;
    }
    data.previs_plan = previs || null;
    const designed = previs.scenes.filter(s => s.authored).length;
    data.previs_note = (designed ? '씬별 연출 설계 '+designed+'개 · ' : '') +
      (designed<previs.scenes.length?'자동 배치 초안 '+(previs.scenes.length-designed)+'개 · ':'') +
      '무음 블록 프리비즈 · ‘유지’는 같은 구도에서 연속 재생됩니다.';
    data.prompt_note = '콘티와 같은 배치와 화각입니다. 요청 복사는 외부 힉스필드 스킬에 전달할 문구만 복사합니다.';
    const episodeVoices = new Map();
    for (const {shots} of scenePlans) for (const shot of shots) {
      for (const line of shot.item.conti.dialogue) {
        for (const name of line.speakers) episodeVoices.set(name,(episodeVoices.get(name)||0)+1);
      }
    }
    const layout = (limit, mode) => scenePlans.flatMap(plan =>
      promptGroups(plan.scene, plan.shots, assets, previsCuts, finish, leadOutTicks, limit, episodeVoices, mode));
    data.prompt_variants = Object.fromEntries(limits.map(limit => [limit, layout(limit, 'motion')]));
    // Publishing a draft shallow-copies its outer data object. The variants
    // container keeps the episode identity across that status change.
    previousLayouts.set(data.prompt_variants, layout);
    data.team_prompt_groups = data.prompt_variants[finish.maxSeconds];
    return { number: episode, title: episodeTitle, data };
  }

  const api = Object.freeze({ build,
    previousGroups:(data,limit)=>previousLayouts.get(data.prompt_variants)?.(limit,'previous'),
    frontGroups:(data,limit)=>previousLayouts.get(data.prompt_variants)?.(limit,'front') });
  root.StudioEpisodeBuilder = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
