// Run with node studio-happywan-check.cjs. Build the actual prompts offline, without media calls.
'use strict';
const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(__dirname + '/index.html', 'utf8');
const model = JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
global.window = global;
for (const name of ['score-21','score-22','previs-plan','prompt-finish','episodes','motion',
  'episode-builder','reference-library','cast-catalog','cast','shot-plan','legacy-groups',
  'performance','direction','variants','assets','locations','previs-player','legacy-stage',
  'episode3-previs','stage-text','stage-board','direction-en','final-prompt','staging']) require('./studio-' + name + '.js');

const assets = {characters:{}, voices:{}, locations:{}};
for (const r of StudioReferenceLibrary) {
  if (r.character) assets[r.kind === 'image' ? 'characters' : 'voices'][r.character] = r;
  for (const title of r.sceneTitles || []) assets.locations[title] = r;
}
const data = {'1-1':model, ...model.episode_data};
for (const k of ['1-1','1-2']) data[k].review_plan = StudioLegacyStage.build(data[k],k);
data['2-3'].previs_plan = StudioEpisode3Previs.build(data['2-3']);
for (const s of model.initialSources) data[s.number] = StudioEpisodeBuilder.build({...s,assets}).data;

function plans(k, groups, selection = groups, edited = g => g) {
  return StudioAssets.directions(data[k], StudioVariants.plans(data[k],k,groups,selection,edited));
}
const spoken = prompts => prompts.flatMap(x => x.prompt.match(/^(?:Spoken once by |대사 · |“).*$/gm) || []);
const refs = (p,role) => p.refs.filter(r => r.role === role);
const images = p => refs(p,'image').map(r => r.assetKey);
const shared = p => refs(p,'image').filter(r => !r.board).map(r => r.assetKey);
const voices = p => refs(p,'audio').map(r => r.character);
const pad = n => String(n).padStart(2,'0');

function check(k) {
  const groups = StudioVariants.groups(data[k],k,45,2);
  const muse = (k === '2-1' ? StudioVariants.frontGroups : StudioVariants.groups)(data[k],k,30,2);
  const before = muse.map(g => g.text);
  const base = plans(k,muse);
  const results = plans(k,groups);
  assert.equal(results.length,groups.length,k);
  assert.ok(base.every(x => x.limit === 30 && x.model === 'muse_video_2_0' && !x.errors.length),k);
  assert.deepEqual(muse.map(g => g.text),before,k + ' Muse drafts changed');
  assert.ok(spoken(base).length,k);
  assert.deepEqual(spoken(results),spoken(base),k + ' dialogue changed');
  // A long take may continue across several groups, but no new cut may appear or disappear.
  const panels = all => all.flatMap(g => g.shot_ids).filter((id,i,ids) => !i || ids[i-1] !== id);
  assert.deepEqual(panels(groups),panels(muse),k + ' cut order');

  const counts = new Map();
  for (const p of results) for (const speaker of new Set(p.speakers))
    counts.set(speaker,(counts.get(speaker) || 0) + 1);
  for (const [i,p] of results.entries()) {
    const g = groups[i], id = p.id;
    const prev = results[i-1]?.scene === p.scene ? results[i-1] : null;
    assert.deepEqual(p.errors,[],id);
    assert.equal(id,'E' + k + '-S' + pad(p.scene) + '-45s-G' + pad(p.sequence));
    assert.deepEqual([p.limit,p.promptVersion,p.model],[45,2,'happy_wan'],id);
    assert.match(p.prompt,/^Happy Wan · /,id);
    assert.equal((p.prompt.match(/^SCENE TASK \/ /gm)||[]).length,1,id);
    assert.ok(p.prompt.includes('PLAYBACK / '+Math.ceil(p.duration)+'s at natural speed.'),id);
    if(k!=='8-4')assert.equal(g.wanAuthored,true,id+' needs its own acting task');
    else assert.equal(g.wanAuthored,false,id+' should never borrow cast or beats');
    assert.match(p.prompt,/16:9 · 720p · (?:Audio ON|오디오 켬)/,id);
    assert.doesNotMatch(p.prompt,/Muse Video|-30s-G\d|30초 버전|1080p/,id);
    assert.ok(p.duration >= 2 && Math.ceil(p.duration) <= 45,id);
    assert.equal(p.shots[0].start,g.lead_in_seconds,id);
    assert.ok(Math.abs(p.shots.at(-1).end + 1 - p.duration) < .001,id);
    for (const [j,s] of p.shots.entries()) {
      assert.ok(s.end > s.start,id);
      if (j) assert.equal(s.start,p.shots[j-1].end,id);
    }
    assert.equal(p.previsAudit.passed,true,id);
    assert.ok(p.refs.some(r => r.realLocation),id);
    const board = p.refs.find(r => r.board && !r.inherited).board.entries;
    const timeline = StudioShotPlan.timeline(p.prompt,[]).ranges;
    assert.deepEqual(board.map(e => e.cut.id),g.shot_ids,id);
    assert.deepEqual(board.map(e => [e.num,e.start,e.end]),timeline.map(e => [e.num,e.start,e.end]),id);
    assert.equal((p.prompt.match(/^DIRECTION V2$/gm) || []).length,1,id);
    assert.equal((p.prompt.match(/^P\d+ · SH\d+ · /gm) || []).length,board.length,id);
    const motion = p.prompt.split('\nMOTION CHECKS v1\n')[1].split('\nEND MOTION CHECKS')[0];
    assert.equal(motion.split('\n').length,p.shots.length,id);
    assert.match(p.prompt,/Never hide, skip or replace visible action/,id);
    assert.equal(p.previousId,prev?.id || '',id);
    assert.deepEqual(p.previousCuts,prev?.shots,id);
    assert.deepEqual(refs(p,'video').map(r => r.tag),prev && p.previousLinked!==false ? ['@VIDEO1'] : [],id);
    if (prev) {
      const carried = new Set(images(p));
      assert.ok(shared(prev).every(key => carried.has(key)),id + ' inherited images');
    }
    assert.deepEqual([...(new Set(p.prompt.match(/@(?:IMAGE|AUDIO|VIDEO)\d+/g)))].sort(),
      p.refs.map(r => r.tag).sort(),id + ' unbound tags');
    assert.ok(images(p).length <= 50 && voices(p).length <= 10,id);
    const native = p.speakers.filter(s => !StudioVariants.regularVoice(s) && counts.get(s) === 1);
    assert.deepEqual(p.nativeSpeakers,native,id);
    assert.deepEqual(voices(p),p.speakers.filter(s => !native.includes(s)),id);
    assert.ok(refs(p,'audio').every(r => !r.castKey || /_v3\.wav$/i.test(r.filename)),id);
  }
  return results;
}

const existing = ['1-1','1-2','2-1','2-2','2-3'].flatMap(check);
assert.ok(existing.some(p => p.duration > 30));
assert.equal(new Set(existing.map(p=>p.prompt.match(/^SCENE TASK \/ .+$/m)[0])).size,existing.length);
assert.equal(existing.filter(p=>p.episode==='2-1').length,12);
const pencil=existing.filter(p=>p.episode==='2-2'&&p.scene===1);
assert.ok(pencil[2].prompt.includes('break the pencil tip')&&!pencil[1].prompt.includes('break the pencil tip'));
console.log('Happy Wan',existing.length,'clips,',existing.flatMap(p => p.shots).length,'shots,',
  existing.filter(p => p.previousId).length,'continuations, longest prompt',
  Math.max(...existing.map(p => p.prompt.length)),'characters including acting notes.');

// The employee speaks twice in one Happy Wan clip, but in two different Muse clips.
const k = '8-4';
data[k] = StudioEpisodeBuilder.build({number:k,title:'발화 검사',assets,paragraphs:[
  'S#1. 학교 앞 카페 / 낮','- 등장인물: 트랑 / 나디아 / 직원','직원\t모두 준비됐어요.',
  ...Array.from({length:13},(_,i) => ['트랑','나디아'][i%2] + '\t같이 도서관에 가요.'),
  '직원\t나가실 건가요?','S#2. 중앙도서관 정문 / 오후','나디아\t다녀올게요.'
].map(text => ({text}))}).data;
const fresh = check(k);
const hw = StudioVariants.groups(data[k],k,45,2);
const muse = StudioVariants.groups(data[k],k,30,2);
assert.deepEqual(fresh[0].nativeSpeakers,['직원']);
assert.ok(!voices(fresh[0]).includes('직원'));
assert.ok(voices(plans(k,muse,[muse[0]])[0]).includes('직원'));
// A speaker change outside the selected scene affects this episode's voice usage.
const edited = plans(k,hw,[hw[0]],g => ({...g,text:g.text.replace(
  'Spoken once by 나디아: “다녀올게요.”','Spoken once by 직원: “다녀올게요.”')}));
assert.deepEqual(edited[0].errors,[]);
assert.ok(voices(edited[0]).includes('직원'));
assert.deepEqual(plans(k,hw).map(voices),fresh.map(voices));
console.log('New script, model-specific speakers, scene selection and edit isolation passed.');
