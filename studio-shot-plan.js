// Convert a reviewed prompt into one generation and its edit points. No I/O.
(function (root) {
  'use strict';

  // Match only the two camera cue formats, never dialogue, lead-in or hold ranges.
  const cut = /^CUT\s+(\d+)\s*\[\s*(\d+(?:\.\d+)?)\s*[-–—~]\s*(\d+(?:\.\d+)?)\s*초\s*\]/i;
  const shot = /^(\d+(?:\.\d+)?)\s*[-–—~]\s*(\d+(?:\.\d+)?)\s*s\s*[-–—:]\s*(?:(HARD CUT to|CONTINUE)\s+)?SHOT\s+(\d+)\b/i;
  function timeline(text, errors) {
    const shots = [], ranges = [];
    let intervals = 0;
    for (const line of text.split(/\r?\n/).map(s => s.trim())) {
      const legacy = cut.exec(line);
      const cue = legacy ? null : shot.exec(line);
      if (!legacy && !cue) {
        if (/^CUT\s+\d|^[\d.]+.*\b(?:CONTINUE |HARD CUT to )?SHOT\s+\d/i.test(line)) {
          errors.push('샷 시간 표기를 확인하세요. ' + line.slice(0, 64));
        }
        continue;
      }
      const num = Number(legacy ? legacy[1] : cue[4]);
      const start = Number(legacy ? legacy[2] : cue[1]);
      const end = Number(legacy ? legacy[3] : cue[2]);
      const keep = cue?.[3]?.toUpperCase() === 'CONTINUE';
      const previous = shots[shots.length - 1];
      if (end <= start || (previous && start !== previous.end)) {
        errors.push('샷 ' + num + '의 시작과 끝이 순서대로 이어지지 않습니다.');
      }
      if (keep) {
        if (!previous || num !== previous.num) errors.push('CONTINUE는 직전 샷 번호와 같아야 합니다.');
        else previous.end = end;
      } else {
        if (num !== shots.length + 1 || (cue && Boolean(cue[3]) !== Boolean(previous))) {
          errors.push('샷 ' + num + '의 순번이나 HARD CUT 표기를 확인하세요.');
        }
        shots.push({ num, start, end });
      }
      ranges.push({num,start,end,keep});
      intervals++;
    }
    return { shots, intervals, ranges };
  }

  function planShots(plan, group) {
    const original = timeline(group.text, plan.errors);
    if (!original.shots.length || original.intervals !== group.shot_ids.length) {
      plan.errors.push('제작실 샷 목록과 원본 프롬프트의 구간 수가 다릅니다.');
    }
    const edited = plan.prompt !== group.text;
    const current = edited ? timeline(plan.prompt, plan.errors) : original;
    if (!current.shots.length && edited) {
      plan.warnings.push('수정본에서 샷 시간을 찾지 못해 원본 프리비즈 기준으로 나눕니다.');
      plan.shots = original.shots;
    } else {
      plan.shots = current.shots;
      if (edited && JSON.stringify(plan.shots) !== JSON.stringify(original.shots)) {
        plan.warnings.push('프리비즈와 샷 경계가 다릅니다. 수정한 프롬프트의 시간을 사용합니다.');
      }
    }
    const first = plan.shots[0], last = plan.shots[plan.shots.length - 1];
    const lead = group.lead_in_seconds || 0;
    const hold = group.lead_out_seconds || 0;
    if (!Number.isFinite(plan.duration) || !first || first.start !== lead ||
        Math.abs(last.end + hold - plan.duration) > 0.001) {
      plan.errors.push('앞 여유와 끝 여운을 제외한 본편 시간이 제작실 설정과 다릅니다.');
    }
    const padding = /^\s*(\d+(?:\.\d+)?)\s*[-–—~]\s*(\d+(?:\.\d+)?)\s*(?:(초는\s*스타트 프레임)|초\s*·\s*마지막 컷|s\s*[-–—:]\s*FINAL HOLD)/gim;
    for (const [, start, end, intro] of plan.prompt.matchAll(padding)) {
      const [from, to] = intro ? [0, lead] : [last?.end, plan.duration];
      if (Number(start) !== from || Number(end) !== to) {
        plan.errors.push('스타트 프레임 또는 마지막 여운의 시간이 본편과 맞지 않습니다.');
      }
    }
    const totals = /(?:총\s*(\d+(?:\.\d+)?)\s*초|Audio\s+ON\s*·\s*(\d+(?:\.\d+)?)\s*s|(\d+(?:\.\d+)?)s total)/gi;
    for (const match of plan.prompt.matchAll(totals)) {
      if (Math.abs(Number(match[1] || match[2] || match[3]) - plan.duration) > 0.001) {
        plan.errors.push('프롬프트의 전체 길이와 제작실 생성 시간(' + plan.duration + '초)이 다릅니다.');
        break;
      }
    }
  }

  function planRefs(plan, group, groups) {
    const known = new Map();
    const custom = new Map([...plan.prompt.matchAll(/^(@(?:IMAGE|AUDIO|VIDEO)\d+)[ \t]*=[ \t]*(.+)$/gmi)]
      .map(([,tag,line]) => [tag.toUpperCase(),line.trim()]));
    const requested = new Set((plan.prompt.match(/@(?:IMAGE|AUDIO|VIDEO)\d+/gi) || []).map(t => t.toUpperCase()));
    const counters = { IMAGE: 0, AUDIO: 0, VIDEO: 0 };
    for (const r of group.references || []) {
      const m = /^@(IMAGE|AUDIO|VIDEO)(\d+)$/.exec(r.tag);
      if (!m) continue;
      known.set(r.tag, r);
      counters[m[1]] = Math.max(counters[m[1]], Number(m[2]));
      if (!requested.has(r.tag)) {
        if (group.limit) plan.errors.push('씬 연속성에 필요한 ' + r.tag + ' ' + r.label + ' 참조를 본문에 복원하세요.');
        else plan.warnings.push('수정본에서 빠진 ' + r.tag + ' 자료는 첨부하지 않습니다.');
      }
    }
    // Untagged draft assets are suggestions, not active uploads.
    for (const r of group.references || []) {
      if (r.status !== 'pending_reference' || known.has(r.tag)) continue;
      const type = r.kind === 'audio' ? 'AUDIO' : 'IMAGE';
      const tag = '@' + type + (++counters[type]);
      known.set(tag, r);
      if (!requested.has(tag)) plan.warnings.push(r.label + ' 미등록. 첨부하려면 프롬프트에 ' + tag + '를 추가하세요.');
    }
    // Sort numerically within each type. The model binds @IMAGE2 by upload order.
    for (const type of Object.keys(counters)) {
      const tags = [...requested].filter(t => t.startsWith('@' + type));
      const number = t => Number(t.slice(type.length + 1));
      tags.sort((a, b) => number(a) - number(b));
      for (const [i, tag] of tags.entries()) {
        if (tag !== '@' + type + (i + 1)) plan.errors.push('@' + type + ' 번호는 1부터 연속이어야 합니다. ' + tag);
        const r = known.get(tag);
        const previous = Boolean(r?.depends_on_group);
        if (previous) {
          const predecessor = groups.find(g => g.id === r.depends_on_group);
          if (!predecessor || predecessor.scene_id !== group.scene_id ||
              Number(predecessor.id.split('-G').pop()) !== plan.sequence - 1) {
            plan.errors.push(tag + '에 연결된 같은 씬 직전 묶음을 확인할 수 없습니다.');
          }
          plan.previousId = r.depends_on_group;
        }
        // Start images cannot accompany the other reference roles. The legacy
        // production still has a timed opening, used as a regular image input.
        const role = !group.limit && r?.kind === '스타트 프레임' ? 'start_image' : type.toLowerCase();
        const label = r?.label || r?.filename || custom.get(tag) || tag;
        const details = group.limit ? root.StudioVariants.classify(r || {tag,label}) : {};
        if (group.limit && type === 'AUDIO' && (!plan.speakers.includes(details.character) || plan.nativeSpeakers.includes(details.character))) {
          plan.errors.push(tag + '에 해당하는 발화자를 확인하세요.');
        }
        plan.refs.push({ tag, role, url: r?.url || '', label, previous, ...details,
          ...(r?.castKey ? {castKey:r.castKey,castSha256:r.castSha256,filename:r.filename} : {}),
          inherited:!!r?.inherited,
          assetKey:group.limit && r && !previous ? root.StudioVariants.refKey({...r,tag}) : '' });
      }
    }
    if (group.requires_previous_generated_video && !plan.previousId) {
      plan.errors.push('이 묶음은 같은 씬의 직전 생성 영상을 참조합니다. @VIDEO1을 복원하세요.');
    }
  }

  function build(data, episode, group, prompt = group.text) {
    const id = group.id;
    const match = /^E(\d+(?:-\d+)?)-S(\d+)(?:-(30|45)s)?-G(\d+)$/.exec(id);
    const scene = Number(match?.[2]), sequence = Number(match?.[4]);
    const plan = {
      id, episode: String(episode), scene, sequence, limit:group.limit || 45, prompt: String(prompt || ''),
      duration: group.generation_seconds, shots: [], refs: [], previousId: '', warnings: [], errors: []
    };
    if (group.limit) {
      plan.promptVersion = group.promptVersion || 1;
      const active = root.StudioVariants.voiced(group,plan.prompt);
      plan.speakers = active.speakers;
      plan.nativeSpeakers = active.nativeSpeakers;
      plan.speakerGroups = active.speakerGroups;
      plan.sceneTitle = group.scene_title;
      plan.model = root.StudioVariants.model(group.limit);
      if (!plan.prompt.trim()) plan.errors.push('프롬프트가 비어 있습니다.');
      plan.prompt = active.text;
      group = {...group, references:active.references};
    }
    if (!scene || !sequence || match[1] !== plan.episode) plan.errors.push('회차와 생성 묶음 번호가 맞지 않습니다.');
    if ((group.limit && Number(match?.[3]) !== plan.limit) || plan.duration > plan.limit) {
      plan.errors.push('선택한 버전의 시간과 묶음 번호를 확인하세요.');
    }
    if (!plan.prompt.trim()) plan.errors.push('프롬프트가 비어 있습니다.');
    planShots(plan, group);
    const siblings = group.limit && data.team_prompt_groups?.[0]?.limit !== group.limit ?
      root.StudioVariants.groups(data, episode, group.limit, group.promptVersion||2) : data.team_prompt_groups;
    planRefs(plan, group, siblings);
    return plan;
  }

  root.StudioShotPlan = { build, timeline };
})(typeof window !== 'undefined' ? window : globalThis);
