// Run with node studio-shot-check.cjs. No generation, downloads or production writes.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const model = JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
global.window = global;
for (const name of ['score-21', 'score-22', 'previs-plan', 'prompt-finish', 'episodes', 'episode-builder', 'reference-library', 'shot-plan']) {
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

let groupCount = 0, shotCount = 0;
for (const [key, expected] of Object.entries({'1-1':61, '1-2':143, '2-1':98, '2-2':103, '2-3':62})) {
  const episode = episodes[key];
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
assert.equal(groupCount, 56);
assert.equal(shotCount, 467);

const legacy = episodes['1-1'];
const original = StudioShotPlan.build(legacy, '1-1', legacy.team_prompt_groups[0]);
assert.equal(original.refs[0].role, 'start_image');
assert.equal(original.refs[0].url, '');
assert.deepEqual(original.shots[0], {num:1, start:1, end:2.8});
assert.deepEqual(original.shots.at(-1), {num:5, start:26.067, end:32.467});
assert.equal(original.duration, 33.467);

const ep = episodes['2-2'];
const [first, second] = ep.team_prompt_groups;
const review = (text, group = first) => StudioShotPlan.build(ep, '2-2', group, text);
assert.deepEqual(review().shots[6], {num:7, start:14.1, end:22});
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
assert.ok(review(first.text.replace('CONTINUE SHOT 07', 'CONTINUE SHOT 08')).errors.length);
assert.ok(review(first.text.replace('40.70s', '42.70s')).errors.length);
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

require('./studio-legacy-groups.js');
require('./studio-variants.js');
const incoming = draft({number:'5-1', title:'새 대본', paragraphs:[
  'S#1. 강의실 / 낮', '- 등장인물: 트랑 / 나디아 / 루카스',
  ...Array.from({length:36}, (_,i) => ['트랑','나디아','루카스'][Math.floor(i/12)]+'\t같이 도서관에 가요.'),
  'S#2. 카페 / 오후', '나디아\t커피 주세요.'
].map(text=>({text}))});
const allIds = new Set();
const stats = {};
for (const [episode, data] of Object.entries({...episodes, '5-1':incoming})) {
  let words;
  for (const limit of [45,30]) {
    const groups = StudioVariants.groups(data,episode,limit);
    const jobs = StudioVariants.plans(data,episode,groups,groups,g=>g);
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
      assert.equal(p.prompt,groups[i].text);
      assert.equal(p.limit,limit);
      assert.ok(p.id.includes('-'+limit+'s-') && !allIds.has(p.id));
      allIds.add(p.id);
      assert.ok(p.duration>=2 && Math.ceil(p.duration)<=limit,p.id);
      assert.equal(groups[i].lead_out_seconds,1);
      const first = !previous || p.scene!==previous.scene;
      if (first) keep.clear();
      assert.equal(p.previousId,first ? '' : previous.id);
      assert.deepEqual(p.refs.filter(r=>r.previous).map(r=>r.tag),first?[]:['@VIDEO1']);
      const current = new Map(p.refs.filter(r=>!r.previous).map(r=>[r.tag,r.assetKey]));
      for (const [t,k] of keep) assert.equal(current.get(t),k,p.id+' '+t);
      for (const r of groups[i].sourceGroup.references.filter(r=>/^@(IMAGE|AUDIO)/.test(r.tag))) {
        assert.ok([...current.values()].includes(StudioVariants.refKey(r)),p.id+' '+r.tag);
      }
      assert.equal(new Set(current.values()).size,current.size);
      const tags = Array.from(p.prompt.matchAll(/^(@\w+\d+) = /gm),m=>m[1]);
      assert.deepEqual(tags.sort(),p.refs.map(r=>r.tag).sort());
      keep = current;
      previous = p;
    }
  }
}
assert.deepEqual(stats[45],{groups:56, shots:467, linked:25});
assert.deepEqual(stats[30],{groups:86, shots:469, linked:55});
const source = StudioVariants.groups(ep,'2-2',45);
const priorEdit = g=>g===source[0]?{...g,text:g.text+'\n@IMAGE8 = 펜\n@AUDIO5 = 보조 음색'}:g;
const [later] = StudioVariants.plans(ep,'2-2',source,[source[1]],priorEdit);
assert.deepEqual(later.errors,[]);
assert.ok(later.refs.find(r=>r.tag==='@AUDIO5' && !r.url));
assert.ok(later.refs.find(r=>r.tag==='@AUDIO6' && r.url && r.label.includes('루카스')));
assert.ok(later.refs.find(r=>r.tag==='@IMAGE8' && !r.url));
assert.match(later.prompt,/@AUDIO6 = 루카스/);
assert.match(later.prompt,/@IMAGE8 = /);
assert.ok(StudioShotPlan.build(ep,'2-2',source[1],source[1].text.replaceAll('@IMAGE1','')).errors.length);
assert.equal(StudioVariants.migrate(source[1],source[1].sourceGroup.text+'\n추가 지시'),source[1].text+'\n추가 지시');
console.log('Two limits, unique ids, cumulative references, manual slots, imported episode and legacy edits passed.',stats);
