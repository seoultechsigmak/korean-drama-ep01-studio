// Run with node studio-shot-check.cjs. No generation, downloads or production writes.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const model = JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
global.window = global;
for (const name of ['score-21', 'score-22', 'previs-plan', 'prompt-finish', 'episodes', 'motion', 'episode-builder', 'reference-library', 'cast-catalog', 'cast', 'shot-plan']) {
  require('./studio-' + name + '.js');
}
const assets = {characters: {}, voices: {}, locations: {}};
for (const r of StudioReferenceLibrary) {
  if (r.character) assets[r.kind === 'image' ? 'characters' : 'voices'][r.character] = r;
  for (const title of r.sceneTitles || []) assets.locations[title] = r;
}
const draft = input => StudioEpisodeBuilder.build({...input, assets}).data;
const episodes = {'1-1': model, ...model.episode_data};
for (const source of model.initialSources) episodes[source.number] = draft(source);

require('./studio-legacy-stage.js');
require('./studio-episode3-previs.js');
for(const k of ['1-1','1-2'])episodes[k].review_plan=StudioLegacyStage.build(episodes[k],k);
episodes['2-3'].previs_plan=StudioEpisode3Previs.build(episodes['2-3']);
require('./studio-legacy-groups.js');
require('./studio-variants.js');
// The desk always uses Muse 30s. Keep 2-1 on its submitted front layout.
let groupCount = 0, shotCount = 0;
for (const [key, expected] of Object.entries({'1-1':62, '1-2':143, '2-1':112, '2-2':106, '2-3':62})) {
  const data = episodes[key];
  const groups = (key==='2-1'?StudioVariants.frontGroups:StudioVariants.groups)(data,key,30,2);
  const episode = {...data,team_prompt_groups:groups};
  const ids = data.items.filter(x=>x.leaf && x.id!=='S06-BC003').map(x=>x.id);
  // The title fade S06-BC003 is post-production. The long phone take S06-BC002 spans two groups.
  assert.deepEqual(groups.flatMap(g=>g.shot_ids),ids.flatMap(id=>id==='S06-BC002'?[id,id]:[id]),key);
  assert.ok(groups.every(g=>g.limit===30 && g.generation_seconds<=30 && g.promptVersion===2));
  if (key==='2-1')assert.deepEqual(groups.map(g=>g.shot_ids.length),[11,9,9,11,9,10,4,9,8,6,10,10,10,8,6,9,8]);
  // The desk phone vlogs of 1-1, 1-2 and 2-3 keep one camera.
  const staged=(data.previs_plan||data.review_plan).cuts;
  for(const scene of new Set(staged.map(c=>c.sceneId))) {
    if([key==='1-2'?'S07':'S06','S306','E2-1-S06','E2-2-S06'].includes(scene))continue;
    const setups=staged.filter(c=>c.sceneId===scene && !c.camera.held);
    for(const [i,cut] of setups.entries()) {
      const a=setups[i-1]?.camera,b=cut.camera;
      if(!a||a.mode==='insert'||b.mode==='insert')continue;
      assert.ok(Math.abs((b.yaw-a.yaw+540)%360-180)>=30 || Math.abs(b.pitch-a.pitch)>=20 ||
        Math.max(a.span/b.span,b.span/a.span)>=1.4,key+' '+cut.id+' repeats the last setup');
    }
  }
  if (key==='2-1') {
    // A cut is a change of camera. Two setups in a row must differ in angle, height or size.
    // S#6 is one fixed phone take.
    for(const [scene,n] of Object.entries({S01:24,S02:29,S03:16,S04:27,S05:14,S06:1})) {
      const setups=data.previs_plan.cuts.filter(c=>c.sceneId==='E2-1-'+scene && !c.camera.held).map(c=>c.camera);
      assert.equal(setups.length,n,scene);
      for(const [i,b] of setups.entries()) if(i) {
        const a=setups[i-1], turn=Math.abs((b.yaw-a.yaw+540)%360-180);
        assert.ok(turn>=30 || Math.abs(b.pitch-a.pitch)>=20 || Math.max(a.span/b.span,b.span/a.span)>=1.4,'2-1 '+scene+' cut '+(i+1));
      }
    }
  }
  let count = 0;
  for (const [i, group] of episode.team_prompt_groups.entries()) {
    const p = StudioShotPlan.build(episode, key, group);
    assert.deepEqual(p.errors, [], group.id);
    assert.equal(p.prompt, group.text);
    assert.match(p.prompt, /16:9 · 720p · (?:오디오 켬|Audio ON)/);
    assert.equal(p.shots[0].start, group.lead_in_seconds);
    assert.ok(Math.abs(p.shots.at(-1).end + group.lead_out_seconds - p.duration) < .001);
    const shots = group.shot_ids.filter((id, index) => index === 0 ||
      !episode.previs_plan?.cuts?.find(c => c.id === id)?.camera.held);
    assert.equal(p.shots.length, shots.length, p.id);
    assert.deepEqual(p.refs.map(r => r.tag).sort(), [...new Set(group.text.match(/@\w+\d+/g))].sort());
    assert.equal(p.previousId, p.sequence === 1 ? '' : episode.team_prompt_groups[i - 1].id);
    assert.equal(p.refs.filter(r => r.previous).length, p.sequence === 1 ? 0 : 1);
    for (const r of p.refs) {
      if (r.url) assert.ok(fs.existsSync(path.join(__dirname, decodeURIComponent(r.url))), r.url);
      if (r.previous) assert.equal(r.role, 'video');
    }
    groupCount++;
    count += p.shots.length;
  }
  assert.equal(count, expected, key);
  shotCount += count;
}
assert.equal(groupCount, 86);
assert.equal(shotCount, 485);

const legacy = episodes['1-1'];
const original = StudioShotPlan.build(legacy, '1-1', legacy.team_prompt_groups[0]);
assert.equal(original.refs[0].role, 'start_image');
assert.equal(original.refs[0].url, '');
assert.deepEqual(original.shots[0], {num:1, start:1, end:2.8});
assert.deepEqual(original.shots.at(-1), {num:5, start:26.067, end:32.467});
assert.equal(original.duration, 33.467);

// Keep the exact original timings used in the existing editor migration checks.
const ep = {...episodes['2-2'],team_prompt_groups:StudioEpisodeBuilder.frontGroups(episodes['2-2'],45)};
const [first, second] = ep.team_prompt_groups;
const review = (text, group = first) => StudioShotPlan.build(ep, '2-2', group, text);
assert.deepEqual(review().shots[4], {num:5, start:10.5, end:14.1});
assert.equal(review().shots.length, 12);
assert.equal(review().duration, 40.7);
assert.equal(review(undefined, second).previousId, first.id);
assert.ok(review(second.text.replaceAll('@VIDEO1', ''), second).errors.length);
const changed = review(first.text.replace('0.00–2.30s', '0.00–2.10s').replace('2.30–4.70s', '2.10–4.70s'));
assert.deepEqual(changed.errors, []);
assert.ok(changed.warnings.length);
assert.equal(changed.shots[0].end, 2.1);
assert.equal(changed.shots[1].start, 2.1);
assert.equal(review().shots[0].end, 2.3);
assert.ok(review(first.text.replace('0.00–2.30s', '0.00–2.10s')).errors.length);
assert.ok(review(first.text.replace('CONTINUE SHOT 05', 'CONTINUE SHOT 06')).errors.length);
assert.ok(review(first.text.replace('40.70s', '39.90s')).errors.length);
assert.ok(review(first.text.replace('39.70–40.70s', '38.70–40.70s')).errors.length);
assert.ok(review(first.text + '\n@VIDEO3').errors.length);
assert.ok(review('').errors.length);
const untimed = review('카메라 고정, 같은 구도 유지.');
assert.ok(untimed.warnings.length);
assert.deepEqual(untimed.shots, review().shots);

const fresh = draft({number:'4-1', title:'리허설', paragraphs:[
  '## ACT 1. 도입', 'S#1. 강의실 / 낮', '- 등장인물: 트랑 / 나디아',
  '트랑이 나디아를 바라본다.', '트랑\t안녕하세요?', '나디아\t네.',
  '제2막. 전개', 'S#2. 카페 / 낮', '트랑\t안녕하세요?',
].map(text => ({text}))});
const plans = fresh.team_prompt_groups.map(g => StudioShotPlan.build(fresh, '4-1', g));
assert.deepEqual(plans.map(p => p.id), ['E4-1-S01-G01', 'E4-1-S02-G01']);
assert.deepEqual(plans.map(p => p.errors), [[], []]);
assert.ok(plans.every(p => p.prompt.includes('16:9 · 720p · Audio ON')));
assert.ok(plans[0].warnings.some(w => w.includes('@IMAGE3')));
const manual = StudioShotPlan.build(fresh, '4-1', fresh.team_prompt_groups[0], plans[0].prompt + '\n@IMAGE3 = 강의실');
assert.deepEqual(manual.errors, []);
assert.equal(manual.refs.find(r => r.tag === '@IMAGE3').url, '');
assert.match(manual.refs.find(r => r.tag === '@IMAGE3').label, /강의실/);
console.log('Passed ' + groupCount + ' groups, ' + shotCount + ' shots, edited timings, reference mapping and new script import.');

const incoming = draft({number:'5-1', title:'새 대본', paragraphs:[
  'S#1. 강의실 / 낮', '- 등장인물: 트랑 / 나디아 / 루카스',
  ...Array.from({length:36}, (_,i) => ['트랑','나디아','루카스'][Math.floor(i/12)]+'\t같이 도서관에 가요.'),
  'S#2. 카페 / 오후', '나디아\t커피 주세요.'
].map(text=>({text}))});
const allIds = new Set();
const stats = {};
const regulars = new Set([...Object.keys(assets.voices),'엄마']);
for (const [episode, data] of Object.entries({...episodes, '5-1':incoming})) {
  let words;
  for (const limit of [45,30]) {
    const groups = StudioVariants.groups(data,episode,limit);
    const jobs = StudioVariants.plans(data,episode,groups,groups,g=>g);
    const old = StudioVariants.oldGroups({...data},episode,limit);
    const front = StudioVariants.frontGroups({...data},episode,limit);
    const previousJobs=StudioVariants.plans(data,episode,front,front,g=>g);
    assert.deepEqual(front.flatMap(g=>g.shot_ids),groups.flatMap(g=>g.shot_ids));
    for(const [i,p] of previousJobs.entries()){
      assert.deepEqual(p.errors,[],p.id);
      assert.deepEqual(p.motion,front[i].motion);
      assert.deepEqual(p.previousCuts,p.previousId ? previousJobs[i-1].shots : undefined);
    }
    const approved = StudioVariants.plans(data,episode,old,old,g=>g);
    if(episode==='2-1'){
      assert.equal(approved.flatMap(p=>p.shots).length,112);
      assert.equal(previousJobs.flatMap(p=>p.shots).length,limit===30?112:112);
      assert.equal(jobs.flatMap(p=>p.shots).length,limit===30?114:112);
    }
    assert.deepEqual(old.flatMap(g=>g.shot_ids),groups.flatMap(g=>g.shot_ids));
    assert.deepEqual(old.flatMap(g=>g.text.match(/^Spoken once by .*$/gm)||[]),
      groups.flatMap(g=>g.text.match(/^Spoken once by .*$/gm)||[]));
    for(const [i,p] of approved.entries()){
      assert.deepEqual(p.errors,[],p.id);
      assert.deepEqual(p.previousCuts,p.previousId ? approved[i-1].shots : undefined);
    }
    const counts = new Map();
    for (const g of groups) {
      for (const name of new Set(g.speakers)) counts.set(name,(counts.get(name)||0)+1);
    }
    assert.deepEqual([...new Set(groups.flatMap(g => g.shot_ids))],data.team_prompt_groups.flatMap(g => g.shot_ids));
    const narration = jobs.flatMap(p=>p.prompt.match(/Spoken once by [^\n]*/g) || []);
    if (words) assert.deepEqual(narration,words,episode);
    words = narration;
    if (data === incoming) assert.ok(jobs.length>2);
    else {
      stats[limit] ??= {groups:0,shots:0,linked:0};
      stats[limit].groups += jobs.length;
      stats[limit].shots += jobs.reduce((n,p)=>n+p.shots.length,0);
      stats[limit].linked += jobs.filter(p=>p.previousId).length;
    }
    let previous, keep = new Map();
    for (const [i,p] of jobs.entries()) {
      assert.deepEqual(p.errors,[],p.id);
      assert.deepEqual(p.motion,groups[i].motion);
      assert.equal(p.motion.target,limit);
      assert.ok(!p.motion.exception && p.duration<=p.motion.target,p.id);
      assert.equal(p.prompt,groups[i].text);
      const old = groups[i].previousTemplate;
      assert.equal(StudioVariants.migrate(groups[i],old.text,old),p.prompt,p.id+' dual-length migration');
      if (limit===45) assert.equal(StudioVariants.migrate(groups[i],groups[i].sourceGroup.text),p.prompt,p.id+' migration');
      assert.equal(p.limit,limit);
      assert.ok(p.id.includes('-'+limit+'s-') && !allIds.has(p.id));
      allIds.add(p.id);
      assert.ok(p.duration>=2 && Math.ceil(p.duration)<=limit,p.id);
      assert.equal(groups[i].lead_out_seconds,1);
      const first = !previous || p.scene!==previous.scene;
      if (first) keep.clear();
      assert.equal(p.previousId,first ? '' : previous.id);
      assert.deepEqual(p.previousCuts,first ? undefined : previous.shots);
      assert.deepEqual(p.refs.filter(r=>r.previous).map(r=>r.tag),first?[]:['@VIDEO1']);
      assert.ok(p.sceneTitle && p.sceneTitle===groups[i].scene_title);
      assert.equal(p.model,limit===30?'muse_video_2_0':'happy_wan');
      assert.ok(p.prompt.startsWith(limit===30?'Muse Video 2.0 ·':'Happy Wan ·'));
      const images = p.refs.filter(r=>r.role==='image');
      const audio = p.refs.filter(r=>r.role==='audio');
      assert.ok(images.length<=(limit===30?20:50));
      assert.ok(audio.length<=(limit===30?5:10));
      const expectedCounts = Object.fromEntries(p.speakers.map(name=>[name,counts.get(name)]));
      const native = p.speakers.filter(name=>!regulars.has(name) && counts.get(name)===1);
      const voiced = p.speakers.filter(name=>!native.includes(name));
      assert.deepEqual(p.speakers,groups[i].speakers,p.id);
      for (const plan of [groups[i],p]) {
        assert.deepEqual(plan.nativeSpeakers,native,p.id);
        assert.deepEqual(plan.speakerGroups,expectedCounts,p.id);
      }
      assert.deepEqual(audio.map(r=>r.character),voiced,p.id);
      assert.deepEqual(groups[i].references.filter(r=>r.category==='voice').map(r=>r.character),voiced,p.id);
      assert.deepEqual([...new Set(p.prompt.match(/@AUDIO\d+/g)||[])].sort(),audio.map(r=>r.tag).sort(),p.id);
      assert.ok(audio.every((r,i)=>r.tag==='@AUDIO'+(i+1) && r.category==='voice' && r.character && r.assetKey));
      assert.ok(images.every(r=>r.category && (r.category!=='character'||r.character) && r.assetKey));
      assert.deepEqual([...p.prompt.matchAll(/^(@IMAGE\d+) = /gm)].map(m=>m[1]),images.map(r=>r.tag));
      const current = new Map(images.map(r=>[r.tag,r.assetKey]));
      for (const [t,k] of keep) assert.equal(current.get(t),k,p.id+' '+t);
      for (const r of groups[i].sourceGroup.references.filter(r=>/^@IMAGE/.test(r.tag))) {
        const legacy=StudioVariants.refKey(r);
        const slot=groups[i].references.find(a=>a.legacyKey===legacy);
        const expected=slot ? 'IMAGE:'+StudioCastCatalog.characters[slot.castKey].sha256 : legacy;
        assert.ok([...current.values()].includes(expected),p.id+' '+r.tag);
      }
      assert.equal(new Set(current.values()).size,current.size);
      const tags = Array.from(p.prompt.matchAll(/^(@\w+\d+) = /gm),m=>m[1]);
      assert.deepEqual(tags.sort(),p.refs.map(r=>r.tag).sort());
      keep = current;
      previous = p;
    }
  }
}
// These totals compare the alternate layouts for migration, independent of the active desk above.
assert.deepEqual(stats[45],{groups:57, shots:478, linked:26});
assert.deepEqual(stats[30],{groups:87, shots:487, linked:56});
const durations = (ep,limit,scene,api=StudioVariants.groups) => api(episodes[ep],ep,limit)
  .filter(g=>g.scene_id.endsWith('-S'+scene)).map(g=>g.generation_seconds);
assert.deepEqual(durations('2-1',45,'01',StudioVariants.frontGroups),[44.4,35.1]);
assert.deepEqual(durations('2-1',45,'06'),[42.2,12.6]);
assert.deepEqual(durations('2-1',30,'06'),[22.6,27.3,5.9]);
{
  const limit=30;
  assert.deepEqual(durations('2-1',limit,'06',StudioVariants.oldGroups),[27.2,27.6]);
  assert.deepEqual(durations('2-1',limit,'06',StudioVariants.frontGroups),[27.2,27.6]);
  const current=StudioVariants.frontGroups(episodes['2-1'],'2-1',limit);
  const exit=current.at(-1);
  assert.equal(exit.continues_camera,true);
  const glasses=current.find(g=>g.shot_ids.includes('E2-1-S01-C09'));
  assert.deepEqual(glasses.shot_ids,Array.from({length:11},(_,i)=>'E2-1-S01-C'+String(i+1).padStart(2,'0')));
  assert.deepEqual(glasses.motion,{level:'complex',target:30,exception:false});
  assert.equal(glasses.generation_seconds,28.7);
  const cafe=current.filter(g=>g.scene_id==='E2-1-S02');
  assert.deepEqual(cafe.map(g=>g.motion.level),['complex','complex','movement','complex']);
  assert.ok(cafe[0].shot_ids.includes('E2-1-S02-C06'));
  assert.ok(cafe[0].shot_ids.includes('E2-1-S02-C11'));
  assert.ok(cafe[2].shot_ids.includes('E2-1-S02-C28')&&cafe[3].shot_ids.includes('E2-1-S02-C31'));
  assert.deepEqual(cafe.flatMap(g=>g.nativeSpeakers),['직원']);
  assert.equal(cafe[0].text.match(/^Spoken once by 직원: /gm).length,2);
  const shop=StudioVariants.groups(episodes['2-2'],'2-2',limit).filter(g=>g.speakers.includes('점원'));
  assert.equal(shop.length,2);
  for(const g of shop)assert.equal(g.nativeSpeakers.includes('점원'),shop.length===1);
}
// Stage directions are authoritative. Talking about an action does not
// make it happen. Motion level is descriptive. Locked actions stay together
// and neither held nor new camera angles may exceed the model limit.
const movement=draft({number:'9-7',title:'동작',paragraphs:[
  'S#1. 생활관 / 낮','트랑이 안경케이스를 바닥에 떨어뜨린다.','트랑이 안경케이스를 주워 열고 안경을 꺼낸다.','나디아\t뭐예요?',
  'S#2. 카페 / 낮','트랑이 나디아에게 컵을 건넨다.','나디아\t고맙습니다.',
  'S#3. 정문 / 낮','두 사람이 함께 길을 건너 이동한다.',
  'S#4. 교실 / 낮','트랑\t컵을 건네고 안경케이스를 떨어뜨렸어요.',
  'S#5. 공원 / 낮','나디아가 조용히 미소를 짓는다.'
].map(text=>({text}))});
for(const n of [30,45]){
  const gs=StudioVariants.groups(movement,'9-7',n);
  const jobs=StudioVariants.plans(movement,'9-7',gs,gs,g=>g);
  assert.deepEqual(jobs.map(p=>p.motion.level),['complex','handoff','movement','dialogue','reaction']);
  assert.deepEqual(jobs.map(p=>p.motion.target),[n,n,n,n,n]);
  for(const p of jobs)assert.deepEqual(p.errors,[]);
  const held=[{ms:9000,level:'complex'},{ms:8000,level:'dialogue',held:true}];
  assert.equal(StudioMotion.partition(held,n)[0].end,2);
  assert.deepEqual(StudioMotion.describe(held,n,18,true),{level:'complex',target:n,exception:false});
  assert.equal(StudioMotion.partition([...held,{ms:8000,level:'reaction'}],n)[0].end,3);
  assert.equal(StudioMotion.partition([held[0],{...held[1],held:false}],n)[0].end,2);
  const tooLong=[{ms:19000,level:'complex'},{ms:12000,level:'dialogue',locked:true}];
  assert.equal(StudioMotion.partition(tooLong,30)[0],undefined);
  assert.equal(StudioMotion.partition([tooLong[0],{...tooLong[1],locked:false}],30)[0].end,1);
  assert.equal(StudioMotion.partition([{ms:n*1000,level:'complex'}],n)[0],undefined);
}
for(const [text,level] of [
  ['Lucas rises and crosses the aisle.','movement'],
  ['The server passes the tea to Trang.','handoff'],
  ['Trang opens the case.','complex'],
  ['Give the second phrase room. Nadia gives a thumbs up.','reaction'],
  ['나디아가 말을 건네고 트랑이 인사를 건넨다.','reaction']
])assert.equal(StudioMotion.classify(text),level);
// New imports may continue a camera angle across jobs. Preserve the 25 cues
// and the previous video link even when the final group would be short.
const shortTail=draft({number:'7-1',title:'분할 확인',paragraphs:['S#1. 강의실 / 낮',
  ...Array.from({length:25},(_,i)=>(i%2?'나디아':'트랑')+'\t학교에 갈 거예요.')].map(text=>({text}))});
for(const [limit,expected] of [[30,[29.8,27.4,5.8]],[45,[44.2,17.8]]]){
  const groups=StudioVariants.groups(shortTail,'7-1',limit);
  assert.deepEqual(groups.map(g=>g.generation_seconds),expected);
  const plans=StudioVariants.plans(shortTail,'7-1',groups,groups,g=>g);
  for (const [i,g] of groups.entries()){
    const cut=shortTail.previs_plan.cuts.find(c=>c.id===g.shot_ids[0]);
    assert.equal(g.continues_camera,i>0 && cut.camera.held,g.id);
    assert.equal(plans[i].previousId,i ? groups[i-1].id : '',g.id);
    assert.deepEqual(plans[i].errors,[],g.id);
  }
  assert.deepEqual(groups.flatMap(g=>Array.from(g.text.matchAll(/^Spoken once by (.+?): “(.+)”$/gm),m=>[m[1],m[2]])),
    shortTail.audio_events.map(e=>[e.speaker,e.text]));
  assert.deepEqual(groups.flatMap(g=>g.shot_ids),shortTail.previs_plan.cuts.map(c=>c.id));
}
for (const limit of [30,45]) {
  const timed = StudioVariants.frontGroups(episodes['1-1'],'1-1',limit);
  const [mixed] = StudioVariants.plans(episodes['1-1'],'1-1',timed,[timed[0]],g=>g===timed[0]
    ? {...g,text:g.text.replace('김 선생님 (@AUDIO1)','행인&김 선생님 (@AUDIO5 + @AUDIO1)')} : g);
  assert.deepEqual(mixed.errors,[]);
  assert.deepEqual(mixed.nativeSpeakers,['행인']);
  assert.ok(mixed.prompt.includes('행인&김 선생님 (기본 음성 + @AUDIO1)'));
  const [restored] = StudioVariants.plans(episodes['1-1'],'1-1',timed,[timed[0]],g=>g===timed[0]
    ? {...g,text:mixed.prompt} : g===timed[1] ? {...g,text:g.text+'\n대사 · 행인 (화면 밖) “네!”'} : g);
  assert.deepEqual(restored.errors,[]);
  assert.deepEqual(restored.nativeSpeakers,[]);
  assert.ok(restored.prompt.includes('행인&김 선생님 (@AUDIO1 + @AUDIO2)'));

  const cafe = StudioVariants.frontGroups(episodes['2-1'],'2-1',limit);
  const worker = cafe.find(g=>g.speakers.includes('직원'));
  assert.deepEqual(worker.nativeSpeakers,['직원']);
  assert.equal(worker.speakerGroups['직원'],1);
  assert.deepEqual(worker.text.match(/^Spoken once by 직원: .*/gm),
    ['Spoken once by 직원: “카페라떼예요.”','Spoken once by 직원: “Black tea예요!”']);
  assert.match(worker.text,/@IMAGE\d+ = 직원/);
  assert.doesNotMatch(worker.text,/@AUDIO\d+ = 직원/);
  assert.match(worker.text,/@AUDIO2 = 나디아/);
  assert.match(worker.text,/@AUDIO3 = 트랑/);
  assert.match(worker.previousVoiceText,/@AUDIO2 = 직원/);
  const [saved] = StudioVariants.plans(episodes['2-1'],'2-1',cafe,[worker],g=>g===worker
    ? {...g,text:g.previousVoiceText+'\n추가 지시'} : g);
  assert.deepEqual(saved.errors,[]);
  assert.equal(saved.prompt,worker.text+'\n추가 지시');
  const otherScene = cafe.find(g=>g.scene_id!==worker.scene_id);
  const [promoted] = StudioVariants.plans(episodes['2-1'],'2-1',cafe,[worker],g=>g===otherScene
    ? {...g,text:g.text+'\nSpoken once by 직원, off screen: “다음 손님이요.”'} : g);
  assert.deepEqual(promoted.errors,[]);
  assert.equal(promoted.speakerGroups['직원'],2);
  assert.deepEqual(promoted.nativeSpeakers,[]);
  assert.match(promoted.prompt,/@AUDIO2 = 직원/);
  assert.match(promoted.prompt,/@AUDIO3 = 나디아/);
  assert.deepEqual(worker.nativeSpeakers,['직원']);

  // At 45s all three shop clerk cues now fit before the first break. The
  // old 45s request and both 30s layouts still require a shared voice.
  const updated = StudioVariants.frontGroups(episodes['2-2'],'2-2',limit);
  if (limit === 45) {
    const jobs = StudioVariants.plans(episodes['2-2'],'2-2',updated,updated,g=>g)
      .filter(p=>p.speakers.includes('점원'));
    assert.equal(jobs.length,1);
    assert.equal(jobs[0].prompt.match(/^Spoken once by 점원: .*$/gm).length,3);
    assert.deepEqual(jobs[0].nativeSpeakers,['점원']);
    assert.ok(!jobs[0].refs.some(r=>r.role==='audio' && r.character==='점원'));
  }
  const shop = limit === 30 ? updated : StudioVariants.oldGroups(episodes['2-2'],'2-2',limit);
  const clerk = shop.filter(g=>g.speakers.includes('점원'));
  assert.equal(clerk.length,2);
  for (const selected of clerk) {
    const [single] = StudioVariants.plans(episodes['2-2'],'2-2',shop,[selected],g=>g);
    assert.equal(single.speakerGroups['점원'],2);
    assert.ok(single.refs.some(r=>r.role==='audio' && r.character==='점원'));
  }
  const [demoted] = StudioVariants.plans(episodes['2-2'],'2-2',shop,[clerk[0]],g=>g===clerk[1]
    ? {...g,text:g.text.replace(/^Spoken once by 점원: .*$/gm,'')} : g);
  assert.deepEqual(demoted.errors,[]);
  assert.deepEqual(demoted.nativeSpeakers,['점원']);
  assert.doesNotMatch(demoted.prompt,/@AUDIO\d+ = 점원/);
  assert.equal(demoted.prompt.match(/^Spoken once by 점원: .*/gm).length,2);

  const school = StudioVariants.groups(episodes['2-3'],'2-3',limit);
  assert.deepEqual(school.flatMap(g=>g.nativeSpeakers),['학생들','화면 밖']);
  assert.ok(school.some(g=>g.text.includes('대사 · 학생들 (화면 안) “우와~~”')));
  assert.ok(school.some(g=>g.text.includes('대사 · 화면 밖 (화면 밖) “조심해요!”')));
}
const source = StudioVariants.frontGroups(ep,'2-2',45);
const priorEdit = g=>g===source[0]?{...g,text:g.text+'\n@IMAGE8 = 펜\n@AUDIO5 = 보조 음색'}:g;
const [later] = StudioVariants.plans(ep,'2-2',source,[source[1]],priorEdit);
const [editedCuts] = StudioVariants.plans(ep,'2-2',source,[source[1]],g=>g===source[0]
  ? {...g,text:g.text.replace('0.00–2.30s','0.00–2.10s').replace('2.30–4.70s','2.10–4.70s')} : g);
assert.deepEqual(editedCuts.previousCuts,changed.shots);
assert.deepEqual(later.previousCuts,review().shots);
assert.deepEqual(later.errors,[]);
assert.ok(!later.prompt.includes('보조 음색'));
assert.ok(later.refs.find(r=>r.role==='audio' && r.url && r.character==='루카스'));
assert.ok(later.refs.find(r=>r.tag==='@IMAGE8' && !r.url));
assert.match(later.prompt,/@AUDIO\d+ = 루카스/);
assert.match(later.prompt,/@IMAGE8 = /);
assert.ok(StudioShotPlan.build(ep,'2-2',source[1],source[1].text.replaceAll('@IMAGE1','')).errors.length);
assert.equal(StudioVariants.migrate(source[1],source[1].sourceGroup.text+'\n추가 지시'),source[1].text+'\n추가 지시');
// The saved four-job layout must retain the original speaker bindings on resume.
const cafe = StudioVariants.oldGroups(episodes['2-1'],'2-1',30);
const fourth = cafe.find(g=>g.id==='E2-1-S02-30s-G04');
assert.deepEqual(fourth.speakers,['아델','루카스','김 선생님']);
assert.doesNotMatch(fourth.text,/@AUDIO\d+ = (나디아|트랑|장홍)/);
const oldCopy = StudioVariants.migrate(fourth, fourth.previousTemplate.text+'\n추가 지시', fourth.previousTemplate);
assert.equal(oldCopy,fourth.text+'\n추가 지시');
const oldManual = StudioVariants.migrate(source[0],source[0].previousTemplate.text+'\n@IMAGE8 = 수첩',source[0].previousTemplate);
assert.match(oldManual,/@IMAGE8 = 수첩/);
const [edited] = StudioVariants.plans(episodes['2-1'],'2-1',cafe,[fourth],g=>({...g,
  text:g.text.replace('Spoken once by 아델:', 'Spoken once by 미오, off screen:')+'\n@AUDIO6 = 아델 음성'}));
assert.deepEqual(edited.errors,[]);
assert.deepEqual(edited.speakers,['미오','루카스','김 선생님']);
assert.doesNotMatch(edited.prompt,/@AUDIO\d+ = 아델/);
assert.match(edited.prompt,/@AUDIO1 = 미오/);
assert.ok(edited.refs.find(r=>r.category==='voice'&&r.character==='미오'));
const testScript = draft({number:'5-2',title:'음성 선택',paragraphs:[
  'S#1. 처음 가는 연습실 / 낮', '- 등장인물: 트랑 / 루카스 / 나디아',
  '트랑&루카스\t반가워요!', '시우(화면 밖)\t네, 저도요.',
  'S#2. 안뜰 / 낮', '트랑이 걸어간다.'
].map(text=>({text}))});
for (const limit of [30,45]) {
  const voiceGroups = StudioVariants.groups(testScript,'5-2',limit);
  assert.deepEqual(voiceGroups[0].speakers,['트랑','루카스','시우']);
  assert.deepEqual(voiceGroups.at(-1).speakers,[]);
  assert.ok(voiceGroups[0].references.some(r=>r.category==='location' && !r.url && r.tag.startsWith('@IMAGE')));
  assert.doesNotMatch(voiceGroups.at(-1).text,/@AUDIO/);
  const cue = 'Spoken once by 엄마&행인, off screen: “안녕하세요.”';
  const [joint] = StudioVariants.plans(testScript,'5-2',voiceGroups,[voiceGroups[0]],g=>g===voiceGroups[0]
    ? {...g,text:g.text+'\n'+cue+'\n@AUDIO9 = 행인 음색 참조'} : g);
  assert.deepEqual(joint.errors,[]);
  assert.deepEqual(joint.speakers,['트랑','루카스','시우','엄마','행인']);
  assert.deepEqual(joint.nativeSpeakers,['행인']);
  assert.ok(joint.prompt.includes(cue));
  assert.equal(joint.refs.find(r=>r.role==='audio'&&r.character==='엄마').url,
    StudioReferenceLibrary.find(r=>r.kind==='audio'&&r.character==='트랑 엄마').url);
  assert.deepEqual(joint.refs.filter(r=>r.role==='audio').map(r=>r.character),['트랑','루카스','시우','엄마']);
  assert.doesNotMatch(joint.prompt,/@AUDIO9|@AUDIO\d+ = 행인/);
}
const crowded = draft({number:'5-3',title:'대화',paragraphs:['S#1. 합창실 / 낮',
  ...['트랑','아델','나디아','장홍','시우','루카스','미오','준영'].map(n=>n+'\t네!')].map(text=>({text}))});
const short = StudioVariants.groups(crowded,'5-3',30);
assert.ok(short.length>1 && short.every(g=>g.speakers.length<=5));
assert.equal(StudioVariants.groups(crowded,'5-3',45)[0].speakers.length,8);
const [over] = StudioVariants.plans(crowded,'5-3',short,[short[0]],g=>g===short[0]
  ? {...g,text:g.text+'\nSpoken once by 김 선생님&정 선생님&트랑 엄마: “네.”'} : g);
assert.ok(over.errors.some(e=>e.includes('음성 5개')));
// The same two lines straddle two 30s jobs, but fit in one 45s job.
const guide = draft({number:'5-4',title:'반복 단역',paragraphs:[
  'S#1. 안내소 / 낮','- 등장인물: 안내원 / 트랑','안내원\t어서 오세요.',
  ...Array(8).fill('트랑\t오늘 학교에서 수업이 있어요.'),'안내원\t조심히 가세요.'
].map(text=>({text}))});
const guests = ['안내원','경비원','손님','점원','교장선생님','행인'];
const oneOffs = draft({number:'5-5',title:'단역 모임',paragraphs:[
  'S#1. 학교 / 낮', ...guests.map(name=>name+'\t네!')
].map(text=>({text}))});
for (const limit of [30,45]) {
  const groups = StudioVariants.groups(guide,'5-4',limit);
  const jobs = StudioVariants.plans(guide,'5-4',groups,groups,g=>g);
  assert.equal(jobs.length,limit===30?2:1);
  for (const job of jobs) {
    assert.deepEqual(job.errors,[]);
    assert.equal(job.speakerGroups['안내원'],jobs.length);
    assert.deepEqual(job.nativeSpeakers,limit===30?[]:['안내원']);
    assert.equal(job.refs.some(r=>r.role==='audio' && r.character==='안내원'),limit===30);
    assert.ok(job.refs.some(r=>r.role==='audio' && r.character==='트랑'));
  }
  const everyone = StudioVariants.groups(oneOffs,'5-5',limit);
  assert.equal(everyone.length,1,'Six one-off speakers need no voice slots');
  const [together] = StudioVariants.plans(oneOffs,'5-5',everyone,everyone,g=>g);
  assert.deepEqual(together.errors,[]);
  assert.deepEqual(together.speakers,guests);
  assert.deepEqual(together.nativeSpeakers,guests);
  assert.equal(together.prompt.match(/“네!”/g).length,6);
  assert.doesNotMatch(together.prompt,/@AUDIO/);
  assert.ok(together.refs.every(r=>r.role!=='audio'));
}
const [noSpeech] = StudioVariants.plans(episodes['2-1'],'2-1',cafe,[fourth],g=>({...g,
  text:g.text.replace(/^Spoken once by .*$/gm,'')}));
assert.deepEqual(noSpeech.speakers,[]);
assert.ok(noSpeech.refs.every(r=>r.role!=='audio'));
assert.doesNotMatch(noSpeech.prompt,/@AUDIO/);
console.log('Voice and image continuity, imported episode, alternate layouts and legacy edit checks passed.');
