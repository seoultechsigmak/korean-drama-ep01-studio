// The three earlier episodes contain authored CUT cues rather than a generated shot plan.
// Keep their direction, dialogue, and in-shot cues. Only generation boundaries move.
(function (root) {
  'use strict';
  const ms = value => Math.round(Number(value) * 1000);
  const stamp = ticks => (ticks / 1000).toFixed(3);
  const pad = value => String(value).padStart(2, '0');
  const hold = 1000;
  const cue = /^CUT \d+ \[([\d.]+)–([\d.]+)초\] · (\S+)(.*)$/gm;
  const timing = /\[([\d.]+)(?:–([\d.]+))?초\]/;
  const boundary = /\n\n(?=스타일·음향·후반 작업\n|소리와 연기\n|음성·연기 규칙\n)/;

  function source(group, items) {
    const [main, ending] = group.text.replace(/\r\n?/g, '\n').trim().split(boundary);
    const matches = [...main.matchAll(cue)];
    const [header, block] = main.slice(0, matches[0]?.index).trim().split('\n\n참조\n');
    const [references, context] = (block || '').split('\n\n장면과 연속성\n');
    if (!ending || !context || !matches.length || matches.length !== group.shot_ids.length) {
      throw Error(group.id + '의 참조 목록 또는 컷별 시간 표기를 확인하세요.');
    }
    const src = { group, title: header.split('\n')[1], context, ending,
      descriptions: new Map(references.split('\n').map(line => {
        const sep = line.indexOf(' = ');
        return [line.slice(0, sep), line.slice(sep + 3)];
      })) };
    src.cuts = matches.map((match, i) => {
      const [, start, end, id, title] = match;
      const conti = items.get(id)?.conti;
      if (!conti || id !== group.shot_ids[i]) throw Error(group.id + '의 콘티와 컷 번호가 다릅니다.');
      return { src, id, start: ms(start), end: ms(end), title,
        direction:conti.content||'', speaking:Boolean(conti.dialogue.length),
        body: main.slice(match.index + match[0].length, matches[i + 1]?.index).trim(),
        paragraphs: conti.source_paragraphs || [],
        joined: conti.dialogue.some(line => line.continues),
        joinsNext: conti.dialogue.some(line => line.continues_after) };
    });
    return src;
  }

  // S06-BC002 is one 29.8 s phone shot. It cannot fit with the mandatory final second.
  // Join at the still frame between Trang's question and Nadia's reply. No jump cut.
  function selfie(cut) {
    const [framing, ...speech] = cut.body.split(/\n(?=발화 S06-L\d+ )/);
    const reply = speech.findIndex(line => line.startsWith('발화 S06-L04 '));
    const at = 14300;
    if (reply < 1 || ms(speech[reply - 1].match(timing)[2]) >= at || ms(speech[reply].match(timing)[1]) <= at) {
      throw Error('S06-BC002에서 소개 요청과 응답 사이의 무대사 구간을 확인하세요.');
    }
    return [1, 2].map(part => {
      const first = part === 1;
      const start = first ? cut.start : at, end = first ? at : cut.end;
      const instructions = framing.split('\n').filter(line => {
        const t = line.match(timing);
        if (t) return ms(t[1]) >= start && ms(t[2] || t[1]) <= end;
        return /^(렌즈와 높이|참조|구도·앵글):/.test(line);
      });
      const body = [
        first ? '공간 배치: 트랑의 폰으로 트랑의 얼굴에서 책상과 방을 거쳐 오른쪽 침대의 나디아까지 이어간다.'
              : '공간 배치: @VIDEO1 마지막 프레임의 폰 시점과 나디아의 위치·시선을 그대로 잇는다. 새 편집 컷은 없다.',
        first ? '첫 화면 인물: 트랑 중앙、나디아 오른쪽.' : '첫 화면 인물: 나디아 중앙.',
        '카메라 이동: 트랑이 든 폰의 셀카 시점을 유지한다. 폰을 순간이동시키거나 별도 카메라로 바꾸지 않는다.',
        ...instructions,
        first ? '행동: 트랑이 셀카로 자신을 소개하고 폰을 돌려 나디아에게 자기소개를 청한다. 나디아는 아직 대답하지 않는다.'
              : '행동: 나디아가 소개하는 동안 폰을 유지한다. 트랑이 폰을 되돌리고 V를 그리며 끝인사·구독 요청을 한 뒤 녹화를 멈춘다.',
        first ? '끝 화면: 폰 화면 중앙의 나디아를 그대로 유지한다. 아직 폰을 트랑 쪽으로 돌리지 않는다.'
              : '끝 화면: 트랑 중앙, 나디아 오른쪽.',
        ...(first ? speech.slice(0, reply) : speech.slice(reply))
      ].join('\n');
      return { ...cut, start, end, body, part, title: ' · 연속 셀카 ' + part + '/2',
        paragraphs: cut.paragraphs.filter(id => (Number(id.slice(1)) < 240) === first) };
    });
  }

  // A cue extending into another shot is indivisible. Among the shortest
  // paths, avoid a tail under five seconds of action, then fill earlier
  // groups first. Preserve the old sum-of-squares rule for approved runs.
  function partition(cuts, lead, limit, previous) {
    const n = cuts.length;
    const best = Array(n + 1);
    best[n] = { count: 0, cost: 0 };
    for (let i = n - 1; i >= 0; i--) {
      if (cuts[i].joined || cuts[i - 1]?.joinsNext) continue;
      let duration = (i === 0 ? lead : 0) + hold;
      for (let j = i; j < n; j++) {
        duration += cuts[j].end - cuts[j].start;
        if (duration > limit * 1000) break;
        const tail = best[j + 1];
        if (!tail || duration < 2000 || cuts[j].joinsNext) continue;
        const count = 1 + tail.count;
        const cost = previous ? duration ** 2 + tail.cost :
          (j + 1 === n ? Math.max(0, 5000 - (duration - hold)) : tail.cost);
        if (!best[i] || count < best[i].count || (count === best[i].count &&
            (cost < best[i].cost || (!previous && cost === best[i].cost)))) {
          best[i] = { count, cost, next: j + 1 };
        }
      }
    }
    if (!best[0]) throw Error(cuts[0].id + '부터 대사를 끊지 않고 ' + limit + '초 이내로 묶을 수 없습니다.');
    const batches = [];
    for (let i = 0; i < n; i = best[i].next) batches.push(cuts.slice(i, best[i].next));
    return batches;
  }

  function material(cuts, previous, first) {
    const refs = [], lines = [], lookup = new Map(), tags = new Map();
    const counts = { IMAGE: 0, AUDIO: 0 };
    if (previous) {
      refs.push({ kind: 'video', role: 'continuity', tag: '@VIDEO1', filename: previous + '_채택본.mp4',
        label: '같은 씬 직전 묶음의 실제 생성 영상', url: null, status: 'pending_generation', depends_on_group: previous });
      lines.push('@VIDEO1 = ' + previous + ' 채택본. 마지막 공간·인물 위치·시선·소품과 조명을 이어간다. 직전 대사와 동작은 반복하지 않는다.');
    }
    // A new batch can straddle two original groups with conflicting tag numbers.
    // Translate each cut through its own original tag table, never via string cascades.
    function add(src, ref) {
      const type = /^@(IMAGE|AUDIO)\d+$/.exec(ref.tag)?.[1];
      if (!type) {
        if (!ref.depends_on_group) refs.push({ ...ref });
        return;
      }
      const key = type + ':' + (ref.sha256 || ref.url || ref.filename || ref.label);
      if (!lookup.has(key)) {
        const tag = '@' + type + (++counts[type]);
        const photo = previous && ref.kind === '스타트 프레임';
        const desc = photo ? '같은 씬의 공간·가구·재질·조명 참조. 직전 영상의 마지막 상태에서 시작한다.'
                           : src.descriptions.get(ref.tag);
        if (!desc) throw Error(src.group.id + '의 ' + ref.tag + ' 설명을 확인하세요.');
        refs.push({ ...ref, tag, ...(photo ? { kind: 'image', role: 'location', label: '씬 공통 공간 참조' } : {}) });
        lines.push(tag + ' = ' + desc);
        lookup.set(key, tag);
      }
      return lookup.get(key);
    }
    if (previous) {
      const start = first.group.references.find(r => r.kind === '스타트 프레임');
      if (start) add(first, start);
    }
    for (const src of new Set(cuts.map(c => c.src))) {
      tags.set(src, new Map(src.group.references.map(r => [r.tag, add(src, r)])));
    }
    return { refs, lines, tags };
  }

  function rebase(cut, offset, number, tags) {
    const adjust = value => stamp(ms(value) - cut.start + offset);
    const body = cut.body
      .replace(/@(IMAGE|AUDIO)\d+/g, tag => {
        if (!tags.get(tag)) throw Error(cut.id + '의 ' + tag + ' 참조가 없습니다.');
        return tags.get(tag);
      })
      .replace(/\[([\d.]+)(?:–([\d.]+))?초\]/g, (_, start, end) =>
        '[' + adjust(start) + (end ? '–' + adjust(end) : '') + '초]')
      .replace(/\d+\.\d+(?=초까지)/g, adjust);
    return 'CUT ' + pad(number) + ' [' + stamp(offset) + '–' + stamp(offset + cut.end - cut.start) + '초] · '
      + cut.id + cut.title + '\n' + body;
  }

  function makeGroup(cuts, first, lead, batch, limit) {
    const base = first.group;
    const prefix = base.id.replace(/-G\d+$/, '-G'), id = prefix + pad(batch);
    const previous = batch > 1 ? prefix + pad(batch - 1) : '';
    const { refs, lines, tags } = material(cuts, previous, first);
    const before = previous ? 0 : lead;
    let offset = before;
    const body = cuts.map((cut, i) => {
      const block = rebase(cut, offset, i + 1, tags.get(cut.src));
      offset += cut.end - cut.start;
      return block;
    });
    const total = offset + hold;
    const display = base.display_name.replace(/생성 \d+$/, '생성 ' + batch);
    const context = before ? first.context : first.context.replace(/^0\.000–1\.000초는 스타트 프레임.*$/m, '0.000초에 첫 컷을 바로 시작한다.');
    const ending = first.ending.replace(/^[\d.]+–[\d.]+초 · 마지막 컷/m, stamp(offset) + '–' + stamp(total) + '초 · 마지막 컷');
    const text = [
      base.text.split('\n')[0].split('S#')[0].replace(/^Happy Wan/, limit === 30 ? 'Muse Video 2.0' : 'Happy Wan') + display + ' · ' + id + '\n' + first.title + '\n'
        + '16:9 · 720p · 오디오 켬 · 총 ' + stamp(total) + '초 · ' + cuts.length + '컷 · 마지막 1초 포함',
      '참조\n' + lines.join('\n'), '장면과 연속성\n' + context, ...body, ending
    ].join('\n\n') + '\n';
    const part = cuts.find(c => c.part);
    return { ...base, id, display_name: display, text, text_url: null, shot_ids: cuts.map(c => c.id),
      generation_seconds: total / 1000, action_seconds: (offset - before) / 1000, lead_in_seconds: before / 1000,
      lead_out_seconds: hold / 1000, references: refs, requires_previous_generated_video: Boolean(previous),
      source_paragraph_ids: [...new Set(cuts.flatMap(c => c.paragraphs))],
      ...(part ? { continuation_part: part.part, continuation_shot_id: part.id } : {}) };
  }

  function build(data, episode, limit, previous = false) {
    limit = Number(limit);
    if (previous===true && limit === 45) return data.team_prompt_groups;
    if (![30,45].includes(limit)) throw Error('생성 길이는 30초 또는 45초를 선택하세요.');
    const motion=root.StudioMotion || (typeof require==='function' && require('./studio-motion.js'));
    if(!motion)throw Error('동작별 묶음 기준을 불러올 수 없습니다. 제작실을 다시 열어 주세요.');
    const items = new Map(data.items.map(x => [x.id, x]));
    const scenes = new Map();
    const staged=new Map((data.previs_plan||data.review_plan)?.cuts.map(c=>[c.id,c]));
    for (const group of data.team_prompt_groups) {
      if (!group.id.startsWith('E' + episode + '-')) throw Error('회차와 생성 묶음 번호가 맞지 않습니다.');
      if (!scenes.has(group.scene_id)) scenes.set(group.scene_id, []);
      scenes.get(group.scene_id).push(source(group, items));
    }
    return [...scenes.values()].flatMap(sources => {
      const first = sources[0], lead = ms(first.group.lead_in_seconds || 0);
      const cuts = sources.flatMap(s => s.cuts).flatMap(c =>
        episode === '1-1' && c.id === 'S06-BC002' && c.end - c.start + hold > limit * 1000 ? selfie(c) : [c]);
      const intervals=cuts.map((cut,i)=>{
        const action=cut.body.split('\n').filter(line=>/^(?:행동:|동작·연기 \[|화면 · )/.test(line)).join(' ');
        return {ms:cut.end-cut.start,level:motion.classify(cut.direction+' '+action,cut.speaking,staged.get(cut.id)),
          locked:cut.joined||cuts[i-1]?.joinsNext};
      });
      let batches=[];
      if(previous)batches=partition(cuts,lead,limit,previous===true);
      else{
        const path=motion.partition(intervals,limit,lead,hold);
        if(!path[0]) throw Error(cuts[0].id+'부터 대사와 동작을 유지한 채 묶을 수 없습니다.');
        for(let i=0;i<cuts.length;i=path[i].end)batches.push(cuts.slice(i,path[i].end));
      }
      let start=0;
      return batches.map((batch, i) => {
        const original = sources[i]?.group;
        const group=limit===45 && original?.shot_ids.length===batch.length &&
          batch.every((cut,n)=>cut.id===original.shot_ids[n]) ? original : makeGroup(batch,first,lead,i+1,limit);
        const segment=intervals.slice(start,start+batch.length);
        start+=batch.length;
        return {...group,motion:motion.describe(segment,limit,group.generation_seconds,!previous)};
      });
    });
  }

  root.StudioLegacyGroups = { build };
})(typeof window !== 'undefined' ? window : globalThis);
