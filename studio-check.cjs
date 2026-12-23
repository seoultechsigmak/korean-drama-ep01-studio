// Run with node studio-check.cjs. No network or production writes.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const model = JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
global.window = global;
for (const name of ['score-21', 'score-22', 'previs-plan', 'prompt-finish', 'episodes', 'motion', 'episode-builder', 'reference-library', 'higgsfield', 'legacy-stage', 'episode3-previs', 'legacy-groups', 'shot-plan', 'variants']) {
  assert.ok(html.includes('src="studio-' + name + '.js'), name);
  require('./studio-' + name + '.js');
}
const assets = {characters:{},voices:{},locations:{}};
for (const r of StudioReferenceLibrary) {
  if (r.character) assets[r.kind==='image'?'characters':'voices'][r.character]=r;
  for (const title of r.sceneTitles || []) assets.locations[title]=r;
}
const build = input => StudioEpisodeBuilder.build({...input,assets}).data;
const all = {'1-1':model,...model.episode_data};
for (const source of model.initialSources) all[source.number]=build(source);

for (const key of ['1-1','1-2']) all[key].review_plan=StudioLegacyStage.build(all[key],key);
all['2-3'].previs_plan=StudioEpisode3Previs.build(all['2-3']);
// Keep 2-1 aligned with its already submitted groups (index.html episode switch).
const current = (key,e) => (key==='2-1'?StudioVariants.frontGroups:StudioVariants.groups)(e,key,30,2);

function checkScenes(episode,groups) {
  const scenes=episode.items.filter(item=>!item.leaf);
  assert.deepEqual(scenes.map(s=>s.id),episode.script.scenes.map(s=>s.id));
  for (const scene of scenes) {
    assert.equal(scene.kind,'scene',scene.id);
    assert.equal(scene.parent,null,scene.id);
  }
  const ids=new Set(scenes.map(s=>s.id));
  const shots=episode.items.filter(item=>item.leaf);
  for (const shot of shots) assert.ok(ids.has(shot.parent),shot.id);
  const parents=new Map(shots.map(shot=>[shot.id,shot.parent]));
  for (const group of groups) {
    assert.ok(ids.has(group.scene_id),group.id);
    for (const id of group.shot_ids) assert.equal(parents.get(id),group.scene_id,id);
  }
}
for (const [key,counts] of Object.entries({
  '1-1':[6,62,17], '1-2':[7,143,20], '2-1':[6,147,17], '2-2':[6,154,17], '2-3':[6,62,15],
})) {
  const ep=all[key];
  assert.deepEqual([ep.script.scenes.length,ep.items.filter(i=>i.leaf).length,current(key,ep).length],counts,key);
}
for(const [key,e] of Object.entries(all)){
  const groups=current(key,e);
  checkScenes(e,groups);
  for(const group of groups){
    assert.match(group.text,/^Muse Video 2\.0 ·/);
    assert.ok(group.generation_seconds<=30 && group.lead_out_seconds===1,group.id);
    assert.equal(group.text.split(StudioPromptFinish.instructions).length,2,group.id);
  }
  if (!['2-1','2-2'].includes(key))continue;
  const {scenes,cuts}=e.previs_plan;
  assert.equal(scenes.length,6);
  assert.ok(scenes.every(s=>s.authored));
  assert.equal(cuts.length,key==='2-1'?147:154);
  assert.deepEqual(groups.flatMap(g=>g.shot_ids),cuts.map(c=>c.id));
  assert.ok(cuts.filter(c=>c.camera.held).length>=(key==='2-1'?36:40));
  assert.ok(new Set(cuts.map(c=>c.camera.yaw)).size>12);
  for(const [i,c] of cuts.entries()){
    const cam=c.camera;
    assert.ok([cam.yaw,cam.pitch,cam.targetX,cam.targetY,cam.targetZ,cam.span,cam.fov].every(Number.isFinite),c.id);
    assert.ok(cam.subjectIds.length,c.id);
    for(const id of cam.subjectIds)assert.ok([...c.cast,...c.props].some(p=>p.id===id && (p.visible||p.fromVisible)), c.id+' '+id);
    if(cam.held)assert.deepEqual(cam,{...cuts[i-1].camera,held:true},c.id);
    for(const p of c.props){
      assert.ok([p.x,p.y,p.z].every(Number.isFinite),p.label);
      if(p.holderId)assert.ok(c.cast.some(a=>a.id===p.holderId),p.id);
    }
  }
  const spoken=[];
  for(const g of groups){
    assert.ok(!/undefined|NaN/.test(g.text),g.id);
    const segment=cuts.filter(c=>g.shot_ids.includes(c.id));
    const duration=segment.reduce((sum,c)=>sum+c.duration,0);
    assert.equal(Math.round(duration*10),Math.round(g.action_seconds*10));
    assert.equal((g.text.match(/HARD CUT to SHOT/g)||[]).length,segment.slice(1).filter(c=>!c.camera.held).length);
    assert.equal((g.text.match(/CONTINUE SHOT/g)||[]).length,segment.slice(1).filter(c=>c.camera.held).length);
    for (const c of segment) assert.ok(g.text.includes(c.action),c.id);
    for(const m of g.text.matchAll(/^Spoken once by (.+?)(?:, off screen)?: “(.+)”$/gm))spoken.push([m[1],m[2]]);
  }
  assert.deepEqual(spoken,e.audio_events.map(l=>[l.speaker,l.text.trimEnd()]));
  console.log(key,cuts.length,'intervals,',spoken.length,'lines,',groups.length,'groups');
}
const ep=all['2-2'];
const first=ep.previs_plan.cuts[0];
assert.equal(first.cast.filter(a=>a.visible&&a.pose==='seated').length,4);
assert.equal(first.cast.find(a=>a.name==='루카스').visible,false);
assert.ok(first.props.some(p=>p.kind==='board'));
assert.ok(first.props.some(p=>p.kind==='table'||p.kind==='desk'));
const exchange=ep.previs_plan.cuts[4];
const pencil=exchange.props.find(p=>p.label==='연필');
assert.equal(pencil.fromHolderId,exchange.cast.find(a=>a.name==='나디아').id);
assert.equal(pencil.holderId,exchange.cast.find(a=>a.name==='트랑').id);
const rain=ep.previs_plan.cuts.find(c=>c.id==='E2-2-S05-C10');
assert.ok(['two','group','wide'].includes(rain.camera.mode));
assert.ok(rain.props.some(p=>p.kind==='umbrella'&&p.state==='open'));
const changed=structuredClone(model.initialSources.find(s=>s.number==='2-2'));
changed.paragraphs.find(p=>p.text.includes('시작되기 직전')).text+=' 아침.';
const revised=build(changed);
assert.equal(revised.previs_plan.scenes[0].authored,false);
assert.equal(revised.previs_plan.scenes[1].authored,true);
const fresh=build({number:'4-1',title:'리허설',paragraphs:['S#1. 강의실 / 낮','- 등장인물: 트랑 / 나디아','트랑이 나디아를 바라본다.','트랑\t안녕하세요?','나디아\t네.'].map(text=>({text}))});
checkScenes(fresh,current('4-1',fresh));
assert.ok(fresh.previs_plan.cuts[0].cast.every(a=>a.pose==='seated'));
assert.ok(fresh.previs_plan.cuts.some(c=>['wide','two','group'].includes(c.camera.mode)));
// Any script, uploaded or built in, is staged as coverage: every cut is a new camera setup.
const coverage=(plan,name)=>{
  for(const scene of plan.scenes) {
    if(/유튜브 채널|셀카|셀프 ?카메라|브이로그|라이브 방송/.test(scene.title))continue;
    const setups=plan.cuts.filter(c=>c.sceneId===scene.id && !c.camera.held);
    for(const [i,c] of setups.entries()) {
      const b=c.camera,a=setups[i-1]?.camera;
      if(b.mode==='insert')continue;
      assert.ok(b.lockFrame,name+' '+c.id+' not staged');
      if(a&&a.mode!=='insert')assert.ok(Math.abs((b.yaw-a.yaw+540)%360-180)>=30 || Math.abs(b.pitch-a.pitch)>=20 ||
        Math.max(a.span/b.span,b.span/a.span)>=1.4,name+' '+c.id+' repeats the last setup');
    }
  }
};
for(const s of model.initialSources)coverage(build(s).previs_plan,s.number);
const talk=build({number:'4-3',title:'리허설',paragraphs:['S#1. 카페 / 낮','- 등장인물: 트랑 / 나디아','두 사람이 마주 앉아 있다.',
  '트랑\t안녕하세요? 저는 트랑이에요.','나디아\t안녕하세요? 저는 나디아예요.','트랑\t커피 좋아해요?','나디아\t네. 아주 좋아해요.','트랑이 웃는다.'].map(text=>({text}))});
coverage(talk.previs_plan,'4-3');
assert.ok(new Set(talk.previs_plan.cuts.map(c=>c.camera.mode)).size>=3);
assert.ok(current('4-1',fresh)[0].text.includes('안녕하세요?'));
const withHeadings=build({number:'4-2',title:'리허설',filename:'script.md',paragraphs:[
  '## ACT 1. 도입','S#1. 강의실 / 낮','트랑\t안녕하세요?',
  '제2막. 전개','S#2. 카페 / 낮','나디아\t네.',
].map(text=>({text}))});
checkScenes(withHeadings,current('4-2',withHeadings));
assert.deepEqual(withHeadings.script.scenes.map(s=>s.id),['E4-2-S01','E4-2-S02']);
assert.deepEqual(withHeadings.script.scenes.flatMap(s=>s.rows.map(r=>r.raw)),['트랑\t안녕하세요?','나디아\t네.']);
assert.deepEqual(withHeadings.audio_events.map(e=>e.text),['안녕하세요?','네.']);
console.log('Passed episode and scene structure, classroom, continuity, umbrella, dialogue, new import and 30s Muse checks.');
