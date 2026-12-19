// Offline submission checks. Build real default prompts without rendering or submitting jobs.
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs');
global.window=global;
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const model=JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
for(const name of ['score-21','score-22','previs-plan','prompt-finish','episodes','episode-builder',
  'reference-library','shot-plan','legacy-groups','variants','assets','locations','previs-player',
  'legacy-stage','episode3-previs','stage-text','stage-board','staging'])require('./studio-'+name+'.js');
const assets={characters:{},voices:{},locations:{}};
for (const r of StudioReferenceLibrary) {
  if (r.character) assets[r.kind==='image'?'characters':'voices'][r.character]=r;
  for(const t of r.sceneTitles||[])assets.locations[t]=r;
}
const data={'1-1':model,...model.episode_data};
for(const k of ['1-1','1-2'])data[k].review_plan=StudioLegacyStage.build(data[k],k);
data['2-3'].previs_plan=StudioEpisode3Previs.build(data['2-3']);
for(const s of model.initialSources)data[s.number]=StudioEpisodeBuilder.build({...s,assets}).data;
const groups=(k,n)=>StudioVariants.groups(data[k],k,n);
const make=(k,n,chosen=groups(k,n),edited=g=>g)=>StudioAssets.directions(data[k],
  StudioVariants.plans(data[k],k,groups(k,n),chosen,edited));
const copy=p=>JSON.parse(JSON.stringify(p,(k,v)=>k==='board'?undefined:v));
let total=0,peak=0;
for(const k of ['1-1','1-2','2-1','2-2','2-3'])for(const n of [30,45]){
  const all=groups(k,n),plans=make(k,n);
  const seen=new Set();
  let prev;
  for(const [i,p] of plans.entries()){
    assert.deepEqual(p.errors,[],p.id);
    assert.equal(p.stageVersion,'previs-v1');
    assert.ok(p.prompt.includes('PREVIS / '+p.id));
    assert.ok(!/NaN|undefined|Infinity/.test(p.prompt));
    const boards=p.refs.filter(r=>r.previsSheet),current=boards.at(-1);
    assert.equal(boards.length,p.sequence);
    assert.equal(current.boardId,p.id);
    assert.deepEqual([current.tag],p.stageTags);
    assert.ok(p.refs.some(r=>r.realLocation&&(r.url||r.locationPhoto||r.lookupTitle)));
    const images=p.refs.filter(r=>r.role==='image');
    peak=Math.max(peak,images.length);
    assert.ok(images.length<=(n===30?20:50));
    assert.deepEqual(images.map(r=>r.tag),images.map((r,i)=>'@IMAGE'+(i+1)));
    const used=new Set(p.prompt.match(/@(?:IMAGE|AUDIO|VIDEO)\d+/g));
    assert.deepEqual(used,new Set(p.refs.map(r=>r.tag)),p.id);
    if(p.sequence>1){
      assert.equal(p.previousId,prev.id);
      for(const r of prev.refs.filter(r=>r.role==='image')){
        assert.equal(images.find(x=>x.tag===r.tag).assetKey,r.assetKey);
      }
    }
    const {entries}=current.board;
    assert.deepEqual(entries.map(e=>e.cut.id),all[i].shot_ids);
    assert.equal(entries[0].start,p.shots[0].start);
    assert.equal(entries.at(-1).end,p.shots.at(-1).end);
    for(const e of entries){
      seen.add(e.cut.id);
      const note=p.prompt.split('PREVIS / ').at(-1).split('\n').find(s=>s.startsWith('#'+e.index+' '));
      assert.ok(note, p.id+' #'+e.index);
      const camera=e.cut.camera;
      if(!note.includes('hold camera')&&!camera.path)assert.ok(note.includes('yaw '+camera.yaw+'°'),note);
    }
    if(k==='2-1'&&p.scene===2&&p.sequence===1){
      assert.match(p.prompt,/yaw 72° pitch 5° FOV 39°/);
      assert.match(p.prompt,/직원 \(2.15,5.19\)→\(4.92,4.74\)/);
      assert.match(p.prompt,/라떼 직원 right hand .*→아델 right hand/);
      assert.doesNotMatch(p.prompt,/Place the unattended laptop near the restroom/);
    }
    if(k==='2-1'&&p.scene===5)assert.ok(images.some(r=>r.locationPhoto==='운동장벤치'));
    if(k==='1-2'&&p.scene===5)assert.ok(images.some(r=>r.lookupTitle==='생활관 앞'));
    if(k==='2-2'&&p.scene===2)assert.ok(images.some(r=>r.locationPhoto==='붕어방 잔디'));
    if(k==='1-1'&&p.scene===6&&n===30){
      const s=entries.find(e=>e.cut.id==='S06-BC002');
      assert.ok(s.from===0?s.to>0&&s.to<1:s.from===prev.refs.find(r=>r.boardId===prev.id).board.entries.at(-1).to);
    }
    prev=p;total++;
  }
  const post=(data[k].previs_plan||data[k].review_plan).cuts.filter(c=>!seen.has(c.id));
  assert.deepEqual(post.map(c=>[c.id,c.blackout]),k==='1-1'?[['S06-BC003',true]]:[]);
  for(const g of all.filter((g,i)=>all[i+1]?.scene_id!==g.scene_id)){
    assert.deepEqual(copy(make(k,n,[g])[0]),copy(plans.find(p=>p.id===g.id)));
  }
  const first=all[0];
  const edit=make(k,n,[first],g=>({...g,text:g.text+'\n유지할 연기 지시'}))[0];
  assert.ok(edit.prompt.includes('유지할 연기 지시'));
  const c=(data[k].previs_plan||data[k].review_plan).cuts[0];
  const yaw=c.camera.yaw;c.camera.yaw+=.25;
  assert.notEqual(make(k,n,[first])[0].prompt,plans[0].prompt);c.camera.yaw=yaw;
}
assert.equal(total,142);
for(const [place,expected] of [['강의실','한국어 강의실'],['운동장 벤치','운동장벤치'],
  ['아트홀','아트홀'],['구름 마트','구름 마트'],['카라멜 로비','카라멜 로비']]){
  const k='6-1';
  data[k]=StudioEpisodeBuilder.build({number:k,title:'기록',assets,paragraphs:[
    'S#1. '+place+' / 낮','- 등장인물: 트랑 / 나디아','트랑이 컵을 들고 나디아에게 건넨다.',
    '나디아가 창가로 걸어간다.','나디아\t안녕.'].map(text=>({text}))}).data;
  for(const n of [30,45]){
    const p=make(k,n)[0];assert.deepEqual(p.errors,[]);
    assert.ok(p.refs.some(r=>r.realLocation&&r.label.includes(expected)),place);
    assert.equal(p.stageTags.length,1);
    assert.ok(p.prompt.includes('컵')&&p.prompt.includes('yaw'));
  }
}
console.log('Passed',total,'staged video groups plus ten new location cases. Max images:',peak);
