// Both edit lists use the same screenplay and boards. Only generation boundaries vary.
(function (root) {
  'use strict';
  const cache = new WeakMap();
  const frontCache = new WeakMap();
  const previousCache = new WeakMap();
  const siblings = new WeakMap();
  const regulars = new Set(['김 선생님','나디아','루카스','미오','시우','아델','장홍','정 선생님','준영','트랑 엄마','트랑','엄마']);
  const regularVoice = name => regulars.has(root.StudioCast?.identity(name) || name);
  const isAsset = r => /^@(IMAGE|AUDIO)\d+$/.test(r.tag);
  const isVoice = r => r.tag?.startsWith('@AUDIO') || ['audio','음성'].includes(r.kind);
  const refKey = r => {
    if (r.assetKey) return r.assetKey;
    const type = isVoice(r) ? 'AUDIO' : 'IMAGE';
    return type + ':' + (r.sha256 || r.url || r.filename || r.label);
  };
  const model = limit => limit === 30 ? 'muse_video_2_0' : 'happy_wan';
  const title = limit => limit === 30 ? 'Muse Video 2.0' : 'Happy Wan';
  const heading = (text,limit) => text.replace(/^(Happy Wan|Muse Video 2\.0)(?= · )/, title(limit));
  function classify(r) {
    const character = r.character || r.label?.match(/^(.+?) (?:캐릭터시트|외형 참조|음색)/)?.[1] || '';
    const category = r.category || (isVoice(r) ? 'voice' : character ? 'character' :
      r.role?.startsWith('location') || r.kind === '스타트 프레임' || /장소|씬 공통 공간/.test(r.label) ? 'location' :
      r.depends_on_group ? 'etc' : 'prop');
    return {character,category};
  }
  const atLimit = (id, limit) => id.replace(/-G(\d+)$/, '-' + limit + 's-G$1');
  const replaceTags = (text, map) => text.replace(/@(?:IMAGE|AUDIO|VIDEO)\d+/gi, t => map.get(t.toUpperCase()) || t);
  const definitions = text => new Map([...text.matchAll(/^(@(?:IMAGE|AUDIO|VIDEO)\d+)\s*=[ \t]*(.*)$/gmi)]
    .map(([, tag, line]) => [tag.toUpperCase(), line.trim()]));

  function usage(ref) {
    if (ref.tag.startsWith('@AUDIO')) return ref.label + ' · 음색만 유지하고 지정된 대사만 발화한다.';
    if (ref.kind === '스타트 프레임' || ref.role === 'location') return ref.label + ' · 공간·배치만 참고하고 첫 위치로 되돌아가지 않는다.';
    return (ref.legacyLabel || ref.label) + ' · 화면에 나올 때만 외형과 세부 특징을 유지한다.';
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

  // Reconstruct the previous dual-length templates. Their text hash identifies
  // existing browser edits and their old tags must be translated by identity.
  function oldTemplates(raw, limit) {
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
      row.text = rebuild(row, heading(g.text,45));
      last = row;
      return row;
    });
  }

  // A voice is bound to an actual dialogue cue, including a line off camera.
  // Never infer a speaker from an actor's presence in an image or an old tag.
  function cue(line) {
    const name = line.match(/^Spoken once by (.+?)(?:,\s*off screen)?[:：]/i)?.[1] ||
      line.match(/^대사\s*·\s*(.+?)\s*\(화면/)?.[1] ||
      line.match(/^(?:발화\s+\S+\s+)?\[[\d.]+\s*[-–—~]\s*[\d.]+초\]\s*(?:—\s*)?(.+?)\s*\((?:@AUDIO|기본 음성)/i)?.[1];
    return name ? name.split(/\s*[&＆/]\s*/).map(n => n.trim()).filter(Boolean) : [];
  }

  function speakerSequence(group) {
    return JSON.stringify(group.text.split(/\r?\n/).map(line=>cue(line.trim())
      .map(name=>group.voiceNames?.get(name)||name)).filter(names=>names.length));
  }

  function voiced(group, text, source = group) {
    const lines = heading(text,group.limit).split(/\r?\n/);
    const namesIn = line=>cue(line.trim()).map(name=>group.voiceNames?.get(name)||name);
    const speakers = [...new Set(lines.flatMap(namesIn))];
    const images = group.references.filter(r => !isVoice(r));
    const defs = definitions(text);
    const catalog = new Map();
    for (const r of [...(root.StudioReferenceLibrary || []), ...(group.previousTemplate?.references || []), ...source.references]) {
      if (isVoice(r)) catalog.set(classify(r).character, r);
    }
    // The first episode uses 엄마 for the registered role 트랑 엄마.
    if (!catalog.get('엄마')?.url && catalog.get('트랑 엄마')?.url) {
      catalog.set('엄마',{...catalog.get('트랑 엄마'),label:'엄마 음색 참조'});
    }
    const voiceLines = [];
    const speakerGroups = Object.fromEntries(speakers.map(n=>[n,group.voiceCounts?.get(n) || 1]));
    const nativeSpeakers = group.voiceCounts ? speakers.filter(n=>!regularVoice(n) && speakerGroups[n]===1) : [];
    const referenceNames = speakers.filter(n=>!nativeSpeakers.includes(n));
    const voices = referenceNames.map((character, index) => {
      const tag = '@AUDIO' + (index + 1);
      const base = catalog.get(character) || {kind:'audio',url:'',filename:'',status:'pending_reference'};
      const label = base.label || character + ' 음색 참조';
      const r = {...base, tag, label, character, role:'voice', category:'voice',
        assetKey:'AUDIO:' + character, inherited:false, firstGroup:group.id, used_here:true};
      const desc = defs.get(base.tag);
      const matches = v => v && (v === character || v.startsWith(character + ' ') || v.startsWith(character + '('));
      const custom = [...defs].find(([t,line])=>t.startsWith('@AUDIO') && matches(line))?.[1];
      const original = source.references.includes(base) && desc && !speakers.some(n=>n!==character && desc.startsWith(n+' '));
      voiceLines.push(tag + ' = ' + (custom || (original && desc) || usage(r)));
      return r;
    });
    const output = lines.filter(l => !/^\s*@AUDIO\d+\s*=/i.test(l)).map(line => {
      const names = namesIn(line);
      // The two earlier CUT templates identify the voice explicitly in each
      // timed cue. Joint speakers keep separate slots in their original order.
      if (!names.length) return line;
      return line.replace(/\((?:@AUDIO\d+|기본 음성)(?:\s*\+\s*(?:@AUDIO\d+|기본 음성))*(?=[,)])/i,
        '(' + names.map(name=>nativeSpeakers.includes(name) ? '기본 음성' :
          '@AUDIO'+(referenceNames.indexOf(name)+1)).join(' + '));
    });
    let start = output.findIndex(line=>/^(?:참조|ACTIVE REFERENCES)\s*$/.test(line));
    if (voiceLines.length) {
      if (start < 0) {
        start = output.length + 1;
        output.push('', '참조');
      }
      while (/^@(IMAGE|VIDEO)\d+\s*=/.test(output[start+1])) start++;
      output.splice(start+1,0,...voiceLines);
    }
    const result={text:output.join('\n'), speakers, nativeSpeakers, speakerGroups, references:images.concat(voices)};
    if(root.StudioCast){
      const bound=root.StudioCast.rebind(result.text,result.references,group);
      if(bound.text!==result.text)result.previousCastText=result.text;
      Object.assign(result,bound);
    }
    // The original performance template named the on-campus photograph.
    // Keep the old draft key while pointing reviewers to the concert set.
    if(result.text.includes('낮은 공연 자리') && result.text.includes('첨부: 카페.png.')){
      result.previousCastText ||= result.text;
      result.text=result.text.replace('첨부: 카페.png.','힉스필드 장소 사진 · 카페 공연.');
    }
    return result;
  }

  // Count distinct generation jobs across the entire episode and just this
  // length, before narrowing the list to a scene or a partial submission.
  function applyVoices(groups, read = g=>g.text) {
    const texts = groups.map(read);
    const voiceCounts = new Map();
    const cues=texts.map(text=>new Set(text.split(/\r?\n/).flatMap(line=>cue(line.trim()))));
    // A café clerk and a shop clerk may both be written simply as 직원.
    // Split their counts only when the episode actually identifies both roles.
    const roles=new Map(), spellings=new Map();
    const identify=(name,i)=>root.StudioCast?.identity(name,groups[i].scene_title)||name;
    cues.forEach((names,i)=>{
      for(const n of names){
        const canonical=identify(n,i);
        if(!spellings.has(canonical))spellings.set(canonical,new Set());
        spellings.get(canonical).add(n);
        if(n!==canonical){
          if(!roles.has(n))roles.set(n,new Set());
          roles.get(n).add(canonical);
        }
      }
    });
    const aliases=cues.map((names,i)=>{
      const map=new Map();
      for(const n of names){
        const canonical=identify(n,i);
        if(roles.get(n)?.size>1 || spellings.get(canonical).size>1)map.set(n,canonical);
      }
      for(const n of new Set([...names].map(name=>map.get(name)||name)))voiceCounts.set(n,(voiceCounts.get(n)||0)+1);
      return map;
    });
    return groups.map((g,i)=>{
      const row = {...g,voiceCounts,voiceNames:aliases[i]};
      return {...row,...voiced(row,texts[i])};
    });
  }

  function upgrade(group, text, old) {
    const previous = old || group.previousTemplate;
    const src = old ? text : rebuild(previous, text, true);
    const used = new Map(group.references.filter(r=>r.tag.startsWith('@IMAGE')).map(r=>[r.legacyKey || r.assetKey,r]));
    const map = new Map(previous.references.filter(r=>r.tag.startsWith('@IMAGE'))
      .map(r=>[r.tag,used.get(refKey(r))?.tag || r.tag]));
    const extra = [...new Set(src.match(/@IMAGE\d+/g) || [])].filter(t=>!map.has(t))
      .sort((a,b)=>Number(a.slice(6))-Number(b.slice(6)));
    extra.forEach((t,i)=>map.set(t,'@IMAGE'+(used.size+i+1)));
    const remapped = replaceTags(src,map);
    const seen = definitions(remapped);
    const additions = [...used.values()].filter(r=>!seen.has(r.tag)).map(r=>r.tag+' = '+usage(r));
    const header = /^(참조|ACTIVE REFERENCES)[ \t]*\r?\n(?:@(?:IMAGE|VIDEO)\d+[ \t]*=[^\n]*\n)*/m;
    let next = remapped;
    if (additions.length) {
      next = header.test(next) ? next.replace(header,s=>s+additions.join('\n')+'\n') :
        next + '\n\n참조\n' + additions.join('\n');
    }
    // A newly enabled location or prop can precede an actor who appears
    // later. Keep the printed attachment order numerically aligned as well.
    next = next.replace(/(?:^@IMAGE\d+[ \t]*=[^\n]*\n)+/gm, block =>
      block.trimEnd().split('\n').sort((a,b)=>parseInt(a.slice(6),10)-parseInt(b.slice(6),10)).join('\n')+'\n');
    return voiced(group,next,previous);
  }

  const migrate = (group,text,old) => upgrade(group,text,old).text;

  // A visible object is a blocking instruction. Only an identified design
  // needs an extra image. A recurring prop keeps its identity across scenes.
  const pencilCase='트랑의 동물 모양 필통 · 부드러운 천으로 된 동물 모양 지퍼 필통 한 개. 지퍼는 닫힌 상태.';
  const heroProps={
    'E2-1-S01':['필통',pencilCase],
    'E2-1-S02':['선생님노트북','김 선생님 노트북 · 무광 회색 노트북 한 대. 닫힌 윗덮개에 작은 흰 이름표 하나. 검은 글씨로 정확히 “김 선생님”만 선명하게 표시.'],
    'E2-1-S03':['책','장홍의 책 · 닫힌 책 한 권. 무지 표지에 검은 잉크로 정확히 “張弘” 두 글자만 선명하게 표시.'],
    'E2-1-S04':['필통',pencilCase]
  };
  const sheetHistory=new WeakMap();
  function carry(raw, limit, cuts = [], scenes = []) {
    const current=assemble(raw,limit,cuts,scenes,false);
    // Rebuild the retired layout only to recover existing browser drafts.
    let previous;
    if(cuts.length)current.forEach((g,i)=>sheetHistory.set(g,()=>
      (previous ||= assemble(raw,limit,cuts,scenes,true))[i]));
    return current;
  }

  function migrateSheet(g,read) {
    const old=sheetHistory.get(g)?.();
    const sheet=old?.references.find(r=>r.autoSheet);
    if(!sheet)return null;
    const value=read(old);
    if(value==null)return null;
    const row=old.text.split('\n').find(l=>l.startsWith(sheet.tag+' = '));
    const draft=value.split(/\r?\n/).filter(l=>l!==row).join('\n');
    // A user-written definition remains a custom reference. Never silently
    // reinterpret its slot as a cast member if the generated sheet disappears.
    const before={...old,references:old.references.filter(r=>!r.autoSheet).map(r=>
      r.legacyKey?{...r,assetKey:r.legacyKey}:r)};
    return migrate(g,draft,before);
  }

  function assemble(raw, limit, cuts, scenes, legacy) {
    // Reserve one image slot per cast identity before numbering the carry-over
    // pool. A script may refer to the same actor as both 이준영 and 준영.
    const prepared=root.StudioCast ? raw.map(g=>({...g,references:(g.references||[]).map(r=>{
      const details=classify(r);
      if(details.category!=='character')return r;
      const name=root.StudioCast.identity(details.character,g.scene_title);
      return {...r,assetKey:'IMAGE:cast:'+name};
    })})) : raw;
    const templates = oldTemplates(prepared,limit);
    const byShot = new Map(cuts.map(c => [c.id,c]));
    const props = new Map();
    for (const g of templates) {
      if (!props.has(g.scene_id)) props.set(g.scene_id,new Set());
      for (const id of g.shot_ids) {
        for (const p of byShot.get(id)?.props || []) {
          if (p.type === 'handheld' && (p.visible || p.fromVisible)) props.get(g.scene_id).add(p.label);
        }
      }
    }
    const images = new Map();
    const templatesWithVoices = templates.map(t=>{
      if (!t.previousId) images.clear();
      const references = t.references.filter(r=>r.depends_on_group);
      const pending = [...props.get(t.scene_id)];
      const inventory = t.references.filter(r=>!r.depends_on_group && !isVoice(r));
      const hero=heroProps[t.scene_id];
      // Keep the two blank laptops independent until the restroom reveal.
      const reveal=!legacy && t.scene_id==='E2-1-S02' && byShot.get(t.shot_ids[0])?.authored;
      const introduce=reveal ? t.shot_ids.some(id=>byShot.get(id)?.number===28) : !t.previousId;
      if (introduce && pending.length) {
        const label=legacy ? '소품 시트 · '+pending.join(', ') :
          (hero && pending.includes(hero[0]) ? hero[1] : '');
        if(label)inventory.push({kind:'image', role:'prop',label,autoSheet:legacy,
          status:'pending_reference',url:'',filename:''});
      }
      for (const r of inventory) {
        const key = refKey(r);
        if (!images.has(key)) {
          images.set(key,{...r,...classify(r),assetKey:key,tag:'@IMAGE'+(images.size+1),firstGroup:t.id});
        }
      }
      for (const r of images.values()) {
        const inherited = r.firstGroup !== t.id;
        const laterStart = inherited && r.kind === '스타트 프레임';
        references.push({...r, inherited, ...(laterStart ? {kind:'image',role:'location',label:'씬 공통 스타트 이미지 · 공간과 조명 유지'} : {})});
      }
      const g = {...t, previousTemplate:t, references, model:model(limit),
        castScene:scenes.find(s=>s.id===t.scene_id)};
      return {...g,...upgrade(g,t.text,t)};
    });
    const result = applyVoices(templatesWithVoices);
    result.forEach((g,i)=>{
      const old = templatesWithVoices[i].text;
      if (old !== g.text) g.previousVoiceText = old;
      siblings.set(g,result);
    });
    return result;
  }

  function layout(data, episode, limit, mode, version=2) {
    if (![1,2].includes(version)) throw Error('지원하지 않는 프롬프트 버전입니다.');
    const key=version+':'+limit;
    if (limit !== 30 && limit !== 45) throw Error('지원하지 않는 생성 길이입니다.');
    if (!data?.team_prompt_groups?.length) return [];
    const store = mode==='previous' ? previousCache : mode==='front' ? frontCache : cache;
    if (!store.has(data)) store.set(data, new Map());
    const variants = store.get(data);
    if (!variants.has(key)) {
      const raw = data.prompt_variants?.[limit]
        ? (mode==='motion' ? data.prompt_variants[limit] : root.StudioEpisodeBuilder?.[mode+'Groups']?.(data,limit))
        : root.StudioLegacyGroups.build(data, episode, limit, mode==='previous' ? true : mode==='front' ? 'front' : false);
      if (!raw) throw Error('이전 묶음의 분할 기준을 확인할 수 없습니다. 원래 대본으로 제작실을 다시 여세요.');
      // Do not annotate the authored 45 s originals in place.
      let annotated=raw;
      if(raw.some(g=>!g.motion)){
        const items=new Map(data.items.map(item=>[item.id,item.conti]));
        const motion=root.StudioMotion || (typeof require==='function' && require('./studio-motion.js'));
        annotated=raw.map(g=>({...g,motion:g.motion||motion.describe(g.shot_ids.map(id=>{
          const c=items.get(id);
          return {level:motion.classify(c.content||'',Boolean(c.dialogue.length))};
        }),limit,g.generation_seconds,false)}));
      }
      const staged=version===2 ? (root.StudioDirection || require('./studio-direction.js')).develop(data,episode,annotated,limit)
        : annotated.map(g=>({...g,promptVersion:1}));
      variants.set(key, carry(staged, limit, data.previs_plan?.cuts, data.script?.scenes));
    }
    return variants.get(key);
  }

  const groups = (data, episode, limit, version=2) => layout(data, episode, limit, 'motion', version);
  const frontGroups = (data, episode, limit, version=2) => layout(data, episode, limit, 'front', version);
  const oldGroups = (data, episode, limit, version=2) => layout(data, episode, limit, 'previous', version);

  // Include supplemental files added in the editor, even when only the next
  // generation is selected. Reserve the old slots before allocating new ones.
  function plans(data, episode, all, chosen, edited) {
    const original = all;
    all = applyVoices(all,g=>edited(g).text);
    const selected = new Set(chosen.map(g => g.id));
    const scenes = new Set(chosen.map(g => g.scene_id));
    const result = [];
    let scene, pool, previousPlan;
    for (const g of all) {
      if (!scenes.has(g.scene_id)) continue;
      if (scene !== g.scene_id) {
        scene = g.scene_id;
        previousPlan = null;
        pool = {IMAGE:new Map()};
      }
      pool.AUDIO = new Map();
      const p = root.StudioShotPlan.build({team_prompt_groups:all}, episode, g, g.text);
      p.motion=g.motion;
      p.promptVersion=g.promptVersion||1;
      const issue=(root.StudioDirection || require('./studio-direction.js')).validate(p.prompt,p.promptVersion);
      if (issue) p.errors.push(issue);
      if (p.promptVersion===2 && speakerSequence(g)!==speakerSequence(original.find(item=>item.id===g.id)))
        p.warnings.push('화자가 변경되었습니다. 대사와 시선·반응 위치를 함께 확인하세요.');
      if (previousPlan && p.previousId === previousPlan.id) {
        p.previousCuts = previousPlan.shots.map(({num,start,end})=>({num,start,end}));
      }
      previousPlan = p;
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
      if (!root.StudioStaging && !selected.has(g.id)) continue;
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
      const [imageMax,audioMax] = p.limit === 30 ? [20,5] : [50,10];
      if (pool.IMAGE.size > imageMax || pool.AUDIO.size > audioMax) {
        p.errors.push(title(p.limit)+'의 이미지 '+imageMax+'개 또는 음성 '+audioMax+'개 한도를 넘었습니다. 묶음을 나눠 주세요.');
      }
      result.push(p);
    }
    return root.StudioStaging ? root.StudioStaging.compile(data,original,result,selected) : result;
  }

  root.StudioVariants = {groups, frontGroups, oldGroups, plans, carry, refKey, migrate, migrateSheet, voiced, classify, model,
    regularVoice, applyVoices, siblings:g=>siblings.get(g)};
})(typeof window !== 'undefined' ? window : globalThis);
