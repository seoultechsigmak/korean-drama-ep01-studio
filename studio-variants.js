// Both edit lists use the same screenplay and boards. Only generation boundaries vary.
(function (root) {
  'use strict';
  const cache = new WeakMap();
  const isAsset = r => /^@(IMAGE|AUDIO)\d+$/.test(r.tag);
  const refKey = r => {
    const type = r.tag.startsWith('@AUDIO') || ['audio','음성'].includes(r.kind) ? 'AUDIO' : 'IMAGE';
    return type + ':' + (r.sha256 || r.url || r.filename || r.label);
  };
  const atLimit = (id, limit) => id.replace(/-G(\d+)$/, '-' + limit + 's-G$1');
  const replaceTags = (text, map) => text.replace(/@(?:IMAGE|AUDIO|VIDEO)\d+/gi, t => map.get(t.toUpperCase()) || t);
  const definitions = text => new Map([...text.matchAll(/^(@(?:IMAGE|AUDIO|VIDEO)\d+)\s*=[ \t]*(.*)$/gmi)]
    .map(([, tag, line]) => [tag.toUpperCase(), line.trim()]));

  function usage(ref) {
    if (ref.tag.startsWith('@AUDIO')) return ref.label + ' · 음색만 유지하고 지정된 대사만 발화한다.';
    if (ref.kind === '스타트 프레임' || ref.role === 'location') return ref.label + ' · 공간·배치만 참고하고 첫 위치로 되돌아가지 않는다.';
    return ref.label + ' · 화면에 나올 때만 외형과 세부 특징을 유지한다.';
  }

  function rebuild(group, text, migrating = false) {
    const defs = definitions(text);
    const mapping = new Map(group.tagMap);
    // Old custom slots must follow all of the carried references.
    if (migrating) {
      for (const type of ['IMAGE','AUDIO']) {
        const offset = group.references.filter(r => r.tag.startsWith('@' + type)).length;
        const extra = [...new Set(text.match(new RegExp('@'+type+'\\d+', 'g')) || [])]
          .filter(t => !mapping.has(t)).sort((a,b) => +a.slice(6) - +b.slice(6));
        extra.forEach((tag,i) => mapping.set(tag, '@' + type + (offset+i+1)));
      }
    }
    const remap = value => replaceTags(value, mapping)
      .replace(/\bE\d+-\d+-S\d+-G\d+\b/g, id => atLimit(id, group.limit));
    const lines = [];
    const seen = new Set();
    for (const [tag, line] of defs) {
      const t = mapping.get(tag) || tag;
      if (seen.has(t)) continue;
      seen.add(t);
      lines.push(t + ' = ' + remap(line));
    }
    for (const r of group.references) {
      if (!isAsset(r) || seen.has(r.tag)) continue;
      lines.push(r.tag + ' = ' + usage(r));
    }
    if (group.requires_previous_generated_video && !seen.has('@VIDEO1')) {
      lines.unshift('@VIDEO1 = ' + group.previousId + ' 마지막 구도·동선·표정과 소품 상태를 잇고 직전 대사를 반복하지 않는다.');
    }
    const order = line => {
      const [,kind,n] = /^@(VIDEO|IMAGE|AUDIO)(\d+)/.exec(line);
      return ['VIDEO','IMAGE','AUDIO'].indexOf(kind)*1000 + Number(n);
    };
    lines.sort((a,b) => order(a) - order(b));
    if (group.continues_camera && group.limit === 45) {
      lines.push('Match the exact camera position and framing of the last frame of @VIDEO1. Continue the same shot.');
    }
    const header = /^(참조|ACTIVE REFERENCES)[ \t]*\r?\n(?:@(?:IMAGE|AUDIO|VIDEO)\d+[ \t]*=[^\n]*(?:\n|$))+/m;
    const match = header.exec(text);
    if (match) {
      return remap(text.slice(0, match.index)) + match[1] + '\n' + lines.join('\n') + '\n' +
        remap(text.slice(match.index + match[0].length));
    }
    // A custom edit may have removed the standard reference block.
    const add = lines.filter(line => ![...defs.keys()].some(tag => line.startsWith((mapping.get(tag) || tag)+' = ')));
    return remap(text) + (add.length ? '\n\n참조\n' + add.join('\n') : '');
  }

  function carry(raw, limit) {
    let last;
    const pool = new Map(), optional = new Map();
    const counters = {IMAGE:0, AUDIO:0};
    return raw.map(g => {
      const prev = last?.scene_id === g.scene_id ? last : null;
      if (!prev) {
        pool.clear();
        optional.clear();
        counters.IMAGE = counters.AUDIO = 0;
      }
      const id = atLimit(g.id, limit);
      const tagMap = [], local = new Map();
      for (const r of g.references || []) {
        if (r.depends_on_group || r.tag === '@VIDEO1') continue;
        const key = refKey(r);
        if (!isAsset(r)) {
          if (!pool.has(key)) optional.set(key, r);
          continue;
        }
        optional.delete(key);
        if (!pool.has(key)) {
          const type = key.split(':',1)[0];
          pool.set(key, {...r, tag:'@' + type + (++counters[type]), firstGroup:id});
        }
        tagMap.push([r.tag, pool.get(key).tag]);
        local.set(key, r);
      }
      const refs = [];
      if (prev) {
        refs.push({kind:'video', tag:'@VIDEO1', role:'continuity', status:'pending_generation',
          label:'같은 씬 · 직전 ' + limit + '초 버전 생성 영상', filename:prev.id + '_채택본.mp4',
          url:'', depends_on_group:prev.id});
      }
      for (const [key, base] of pool) {
        const r = {...base, inherited:base.firstGroup !== id, used_here:local.has(key)};
        if (r.inherited && r.kind === '스타트 프레임') {
          r.kind = 'image';
          r.label = '씬 공통 스타트 이미지 · 공간과 조명 유지';
          r.role = 'location';
        }
        refs.push(r);
      }
      refs.push(...optional.values());
      const row = {...g, id, limit, previousId:prev?.id || '', references:refs,
        requires_previous_generated_video:!!prev, tagMap, sourceGroup:g, text_url:null};
      row.text = rebuild(row, g.text);
      last = row;
      return row;
    });
  }

  function groups(data, episode, limit) {
    if (limit !== 30 && limit !== 45) throw Error('지원하지 않는 생성 길이입니다.');
    if (!data?.team_prompt_groups?.length) return [];
    if (!cache.has(data)) cache.set(data, new Map());
    const variants = cache.get(data);
    if (!variants.has(limit)) {
      const raw = data.prompt_variants?.[limit] ?? (limit === 45 ? data.team_prompt_groups :
        root.StudioLegacyGroups.build(data, episode, limit));
      variants.set(limit, carry(raw, limit));
    }
    return variants.get(limit);
  }

  // Include supplemental files added in the editor, even when only the next
  // generation is selected. Reserve the old slots before allocating new ones.
  function plans(data, episode, all, chosen, edited) {
    const selected = new Set(chosen.map(g => g.id));
    const scenes = new Set(chosen.map(g => g.scene_id));
    const result = [];
    let scene, pool;
    for (const g of all) {
      if (!scenes.has(g.scene_id)) continue;
      if (scene !== g.scene_id) {
        scene = g.scene_id;
        pool = {IMAGE:new Map(), AUDIO:new Map()};
      }
      const p = root.StudioShotPlan.build({team_prompt_groups:all}, episode, g, edited(g).text);
      const aliases = new Map(), active = new Set();
      for (const r of p.refs.filter(isAsset)) {
        const type = r.tag.startsWith('@AUDIO') ? 'AUDIO' : 'IMAGE';
        const key = r.assetKey || 'manual:' + type + ':' + r.label;
        if (!pool[type].has(key)) {
          pool[type].set(key, {...r, tag:'@'+type+(pool[type].size+1), assetKey:key});
        }
        const ref = pool[type].get(key);
        aliases.set(r.tag, ref.tag);
        active.add(ref.tag);
      }
      if (!selected.has(g.id)) continue;
      p.prompt = replaceTags(p.prompt, aliases);
      const assets = [...pool.IMAGE.values(),...pool.AUDIO.values()];
      const missing = assets.filter(r => !active.has(r.tag));
      if (missing.length) {
        p.prompt += '\n\n앞 묶음에서 추가된 참조\n' + missing.map(r => r.tag + ' = ' + usage(r)).join('\n');
      }
      if (missing.length || [...aliases].some(([a,b]) => a !== b)) {
        p.warnings.push('앞 묶음에 직접 추가한 자료를 유지합니다. 최종 본문의 태그 순서를 확인하세요.');
      }
      p.refs = [...assets.map(r => ({...r})), ...p.refs.filter(r => !isAsset(r))];
      if (pool.IMAGE.size > 50 || pool.AUDIO.size > 10) p.errors.push('참조 이미지 50개 또는 음성 10개 한도를 넘었습니다. 자료를 확인하세요.');
      result.push(p);
    }
    return result;
  }

  root.StudioVariants = {groups, plans, carry, refKey, migrate:(group, text) => rebuild(group, text, true)};
})(typeof window !== 'undefined' ? window : globalThis);
