// Offline. Check the physical camera and marks in every episode at both
// ends of each cut, independently of the scoring/angle selection algorithm.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const model = JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
global.window = global;
for (const file of ['score-21','score-22','previs-plan','prompt-finish','episodes',
  'episode-builder','reference-library','locations','legacy-stage','episode3-previs']) require('./studio-'+file+'.js');
const assets={characters:{},voices:{},locations:{}};
for(const ref of StudioReferenceLibrary){
  if(ref.character)assets[ref.kind==='image'?'characters':'voices'][ref.character]=ref;
  for(const title of ref.sceneTitles||[])assets.locations[title]=ref;
}
const build=input=>StudioEpisodeBuilder.build({...input,assets}).data;
const episodes={'1-1':model,...model.episode_data};
for(const input of model.initialSources)episodes[input.number]=build(input);

const places={
  '1-1':'classroom lobby dorm pond library dorm',
  '1-2':'classroom canteen pond dorm dorm-front concert dorm',
  '2-1':'dorm cafe canteen library field library-front',
  '2-2':'classroom lawn store rain library-front dorm',
  '2-3':'dorm classroom institute avenue field dorm'
};
const rad=degrees=>degrees*Math.PI/180;
const turn=(a,b)=>Math.abs(((a-b+540)%360)-180);
const mark=(a,start)=>[start?a.fromX:a.x,start?a.fromY:a.y];
const counts={scenes:0,cuts:0,held:0,projections:0,pairs:0,propJoins:0};

function screen(a,cam,start){
  const [x,y]=mark(a,start);
  const pose=start?a.fromPose:a.pose;
  const z=a.name?({standing:1.57,seated:1.17,ground:.75})[pose]:
    (start?a.fromZ:a.z)+(a.height||0)/2;
  const yaw=rad(cam.yaw),pitch=rad(cam.pitch);
  const lens=1/(2*Math.tan(rad(cam.fov)/2)),distance=cam.distance??cam.span*lens;
  const dx=x-cam.targetX-distance*Math.sin(yaw)*Math.cos(pitch);
  const dy=y-cam.targetY-distance*Math.cos(yaw)*Math.cos(pitch);
  const dz=z-cam.targetZ-distance*Math.sin(pitch);
  const along=dx*Math.sin(yaw)+dy*Math.cos(yaw);
  const depth=-along*Math.cos(pitch)-dz*Math.sin(pitch);
  return {id:a.id,x,y,depth,u:lens*(dx*Math.cos(yaw)-dy*Math.sin(yaw))/depth,
    v:lens*(dz*Math.cos(pitch)-along*Math.sin(pitch))/depth*16/9};
}

function checkFrame(cut,start,order){
  const cam=cut.camera,targets=[...cut.cast,...cut.props];
  const projected=[];
  assert.ok(cam.subjectIds.length,cut.id);
  for(const [i,id] of cam.subjectIds.entries()){
    const a=targets.find(p=>p.id===id);
    assert.ok(a&&(a.visible||a.fromVisible),cut.id+' missing subject '+id);
    if(!(start?a.fromVisible:a.visible))continue;
    const p=screen(a,cam,start);
    assert.ok(p.depth>0&&Math.abs(p.u)<=.5&&Math.abs(p.v)<=.5,
      cut.id+' off screen '+(a.name||a.label)+' '+JSON.stringify(p));
    if(!start && !i && a.name && ['close','medium','ots'].includes(cam.mode))
      assert.ok(turn(a.facing,cam.yaw)<100,cut.id+' portrait turned away from camera');
    if(a.name)projected.push(p);
    counts.projections++;
  }
  // Preserve order through inserts and reaction shots as well as at a hard
  // cut. A person crossing to a new mark in a visible move is allowed.
  projected.sort((a,b)=>a.id.localeCompare(b.id));
  for(const [i,p] of projected.entries())for(const q of projected.slice(i+1)){
    const key=[p.id,p.x,p.y,q.id,q.x,q.y].join('/');
    const gap=p.u-q.u;
    if(Math.abs(gap)<.015)continue;
    const old=order.get(key);
    if(old){
      assert.ok(old.gap*gap>0,old.id+' -> '+cut.id+' reversed '+key);
      counts.pairs++;
    }
    order.set(key,{id:cut.id,gap});
  }
}

function checkJoin(prev,cut){
  const {camera:cam,id}=cut;
  // The series ends by cutting from the recording selfie camera to the
  // stop button on that same phone. This is an intentional reverse insert.
  if(id==='E03-S06-C06')assert.ok(cam.mode==='insert'&&cut.blackout&&cam.overlay);
  // Hand-set reverse angles turn further. The screen order of each pair, checked above, keeps the axis.
  else if(!cam.lockFrame&&!prev.camera.lockFrame)assert.ok(turn(prev.camera.yaw,cam.yaw)<90,prev.id+' -> '+id+' camera flipped');
  if(cam.held){
    assert.deepEqual(cam,{...prev.camera,held:true},id);
    counts.held++;
  }
  const before=new Map([...prev.cast,...prev.props].map(a=>[a.id,a]));
  for(const a of [...cut.cast,...cut.props]){
    const b=before.get(a.id),label=id+' '+(a.name||a.label);
    assert.ok(b,label);
    if(a.type==='fixture'){
      assert.deepEqual([a.x,a.y,a.z,a.facing],[b.x,b.y,b.z,b.facing],label);
    }
    // A scripted time ellipsis moves two readers with their books from
    // the shelf to their desks. Furniture stays put even during the jump.
    if(id==='E2-1-S04-C03'&&['나디아','트랑','나디아책','트랑책'].includes(a.name||a.label))continue;
    assert.equal(a.fromVisible,b.visible,label+' visibility');
    if(!b.visible)continue;
    assert.deepEqual(mark(a,true),mark(b,false),label+' location');
    if(a.name){
      assert.equal(a.fromPose,b.pose,label+' pose');
      assert.equal(a.fromFacing,b.facing,label+' turn');
    }else{
      assert.equal(a.fromZ,b.z,label+' height');
      assert.equal(a.fromHolderId??null,b.holderId??null,label+' holder');
      if(a.holderId&&a.holderId===b.holderId)assert.equal(a.hand,b.hand,label+' hand changed');
      if(a.type==='handheld')counts.propJoins++;
    }
  }
}
for(const [key,n] of Object.entries({'1-1':62,'1-2':143,'2-1':147,'2-2':154,'2-3':62})){
  const data=episodes[key];
  const plan=key.startsWith('1-')?StudioLegacyStage.build(data,key):
    key==='2-3'?StudioEpisode3Previs.build(data):data.previs_plan;
  assert.equal(plan.cuts.length,n,key);
  assert.equal(plan.scenes.map(StudioLocations.site).join(' '),places[key]);
  for (const s of plan.scenes) {
    const refs=StudioLocations.references(s);
    assert.equal(Boolean(refs.length),StudioLocations.site(s)!=='dorm-front',s.title);
    for(const r of refs)assert.ok(r.private?!r.url:fs.existsSync(path.join(__dirname,r.url)),r.label);
    const assigned=assets.locations[s.title.replace(/^S#\d+[. ·]+/,'')];
    if(assigned)assert.ok(refs.some(r=>r.url===assigned.url),s.title+' location mismatch');
  }
  assert.deepEqual(plan.cuts.map(c=>c.id),data.items.filter(i=>i.leaf).map(i=>i.id),key);
  const order=new Map();
  let prev;
  for(const cut of plan.cuts){
    if(prev?.sceneId===cut.sceneId)checkJoin(prev,cut);
    else {order.clear();counts.scenes++;}
    checkFrame(cut,true,order);
    checkFrame(cut,false,order);
    counts.cuts++;
    prev=cut;
  }
}
assert.equal(counts.cuts,568);
assert.ok(counts.held>=87);

for(const [place,setting,anchor] of [
  ['생활관','room','bed'],['생활관 / 밤','room-night','window'],['학교 앞 카페','cafe','counter'],
  ['학생 식당','canteen','counter'],['열람실','library','shelf'],['강의실','classroom','board'],
  ['붕어방','pond','panel'],['붕어방 근처 잔디밭','lawn'],['운동장','field','bench'],['올리브영','store','mirror'],
  ['도서관 앞','library-front','glass-entry'],['생활관 앞','dorm-front'],['기숙사 복도','hallway','door'],
  ['연습실 / 밤','room-night','door']
]){
  const data=build({number:'5-1',title:'물건 위치',paragraphs:[
    'S#1. '+place,'- 등장인물: 트랑 / 나디아','트랑이 컵을 집어 든다.',
    '트랑이 컵을 내려놓는다.','나디아가 컵을 바라본다.'
  ].map(text=>({text}))});
  const {scenes:[scene],cuts}=data.previs_plan;
  assert.equal(scene.stage.setting,setting);
  if(anchor)assert.ok(scene.props.some(p=>p.type==='fixture'&&p.kind===anchor),place+' missing '+anchor);
  if(!setting.startsWith('room')||place.includes('연습실'))
    assert.ok(!scene.props.some(p=>p.kind==='bed'),place+' unexpected dorm furniture');
  const [held,down,seen]=cuts.map(c=>c.props.find(p=>p.kind==='cup'));
  assert.ok(held.holderId&&down.visible&&!down.holderId&&!seen.holderId,place);
  assert.deepEqual([down.x,down.y,down.z],[seen.x,seen.y,seen.z],place);
}
const arrival=build({number:'5-2',title:'입장과 전달',paragraphs:[
  'S#1. 강의실 / 낮','- 등장인물: 트랑 / 나디아','나디아가 들어와 트랑 옆에 앉는다.',
  '트랑이 컵을 나디아에게 건넨다.'
].map(text=>({text}))}).previs_plan;
const [entry,exchange]=arrival.cuts;
const [giver,receiver]=entry.cast;
assert.equal(receiver.pose,'seated');
assert.ok(entry.props.some(p=>p.kind==='chair'&&p.x===receiver.x&&p.y===receiver.y));
assert.ok(!receiver.fromVisible && receiver.visible && receiver.y!==receiver.fromY);
const cup=exchange.props.find(p=>p.kind==='cup');
assert.equal(cup.fromHolderId,giver.id);
assert.equal(cup.holderId,receiver.id);
console.log('Camera projection, eyelines, held cameras, stable props and new script sets passed.',counts);
