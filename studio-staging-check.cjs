// Offline submission checks. Build real default prompts without rendering or submitting jobs.
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs');
global.window=global;
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const model=JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
for(const name of ['score-21','score-22','previs-plan','prompt-finish','episodes','motion','episode-builder',
  'reference-library','cast-catalog','cast','shot-plan','legacy-groups','variants','assets','locations','previs-player',
  'legacy-stage','episode3-previs','stage-text','stage-board','direction-en','final-prompt','staging'])require('./studio-'+name+'.js');
const assets={characters:{},voices:{},locations:{}};
for (const r of StudioReferenceLibrary) {
  if (r.character) assets[r.kind==='image'?'characters':'voices'][r.character]=r;
  for(const t of r.sceneTitles||[])assets.locations[t]=r;
}
const data={'1-1':model,...model.episode_data};
for(const k of ['1-1','1-2'])data[k].review_plan=StudioLegacyStage.build(data[k],k);
data['2-3'].previs_plan=StudioEpisode3Previs.build(data['2-3']);
for(const s of model.initialSources)data[s.number]=StudioEpisodeBuilder.build({...s,assets}).data;
// Match the shared studio's episode selector, including the approved 17-clip layout.
const groups=(k,n)=>(k==='2-1'?StudioVariants.frontGroups:StudioVariants.groups)(data[k],k,n);
const make=(k,n,chosen=groups(k,n),edited=g=>g)=>StudioAssets.directions(data[k],
  StudioVariants.plans(data[k],k,groups(k,n),chosen,edited));
const copy=p=>JSON.parse(JSON.stringify(p,(k,v)=>k==='board'?undefined:v));
const crypto=require('node:crypto'), path=require('node:path');
// Revised drafts retain their dialogue and custom inputs, but not retired scene collages.
{
  const limit=30;
  for(const k of Object.keys(data))for(const g of groups(k,limit)){
    assert.ok(!g.text.includes('소품 시트 · '));
    const upgraded=StudioVariants.migrateSheet(g,old=>old.text+'\n수동 연출 유지');
    if(upgraded!==null)assert.equal(upgraded,g.text+'\n수동 연출 유지');
  }
  const p=make('2-1',limit);
  const props=n=>p.filter(x=>x.scene===n).flatMap(x=>x.refs.filter(r=>r.category==='prop'));
  const names=n=>new Set(props(n).map(x=>x.assetKey));
  assert.equal(names(1).size,1);
  assert.deepEqual(names(1),names(4));
  assert.ok(props(1)[0].label.includes('동물 모양 필통'));
  assert.ok(props(2)[0].label.includes('“김 선생님”'));
  assert.ok(props(3)[0].label.includes('“張弘”'));
  assert.equal(props(5).length+props(6).length,0);
  assert.equal(new Set(p.flatMap(x=>x.refs.filter(r=>r.category==='prop').map(x=>x.assetKey))).size,3);
  assert.ok(p.every(x=>x.prompt.includes('Use unbranded objects')));
  assert.ok(p.every(x=>x.prompt.includes('Do not copy optional bags')));
  assert.ok(p.filter(x=>x.scene===1).every(x=>x.prompt.includes('The bag on the chair belongs to Trang.')));
  assert.ok(p.filter(x=>x.scene!==1).every(x=>!x.prompt.includes('The bag on the chair belongs to Trang.')));
  assert.ok(make('2-3',limit).some(x=>x.refs.some(r=>r.category==='prop'&&r.label.includes('가족사진'))));
}
const catalog=StudioCastCatalog;
assert.equal(catalog.version,1);
assert.ok(html.indexOf('src="studio-cast-catalog.js')>0);
assert.ok(html.indexOf('src="studio-cast.js')>html.indexOf('src="studio-cast-catalog.js'));
const library=StudioCast.library(data);
for(const [role,entries] of [['character',catalog.characters],['voice',catalog.voices]]) {
  for(const [name,entry] of Object.entries(entries)) {
    const matches=library.filter(r=>r.role===role && r.character===name);
    assert.equal(matches.length,1,name);
    const ref=matches[0];
    assert.equal(ref.castKey,name);
    assert.match(ref.castSha256,/^[a-f0-9]{64}$/);
    assert.equal(ref.filename,entry.filename);
    assert.equal(ref.url,entry.url);
    assert.equal(ref.castSha256,entry.sha256);
    if(role==='voice'){
      assert.match(ref.filename,/_v3\.wav$/i);
      assert.match(ref.label,/v3/i);
    }
    if(!ref.url){
      assert.match(entry.itemHash,/^[a-f0-9]{64}$/);
      continue;
    }
    const file=path.resolve(__dirname,decodeURIComponent(ref.url));
    assert.ok(file.startsWith(path.resolve(__dirname,'media')+path.sep));
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),ref.castSha256,name);
  }
}
const checkCast=(r,scene,prompt)=>{
  const key=StudioCast.identity(r.character,scene);
  const expected=(r.category==='voice'?catalog.voices:catalog.characters)[key];
  if(!expected){
    assert.ok(!r.url&&!r.castKey,r.character);
    return;
  }
  assert.equal(r.castKey,key);
  assert.equal(r.castSha256,expected.sha256,key);
  if(r.role==='audio'||r.role==='image')assert.equal(r.assetKey,r.role.toUpperCase()+':'+r.castSha256);
  assert.equal(r.url,expected.url,key);
  assert.equal(r.filename,expected.filename,key);
  assert.ok(!r.regenerate,key);
  const line=prompt.split('\n').find(l=>l.startsWith(r.tag+' = '));
  if(/\.(?:wav|png|jpe?g)\b/i.test(line))assert.ok(line.includes(r.filename),line);
};
for(const c of model.prompt_candidates.map(StudioCast.candidate))for(const r of c.references){
  if(r.kind==='음성')assert.match(r.filename,/_v3\.wav$/i);
  if(r.kind==='음성'||/_(?:NADIA|LUCAS|JUNYOUNG|TRANG|ADELE|MIO|TEACHER_KIM|TEACHER_JEONG|MOTHER|SIWOO|ZHANGHONG)\.png$/i.test(r.legacyFilename||r.filename)){
    assert.ok(r.castKey,r.label);
    checkCast(r,null,c.text);
  }
}
function checkMotion(p) {
  const block = p.prompt.split('\nMOTION CHECKS v1\n');
  assert.equal(block.length,2,p.id);
  const rows = block[1].split('\nEND MOTION CHECKS')[0].split('\n');
  const intervals=StudioShotPlan.timeline(p.prompt,[]).ranges;
  assert.equal(rows.length,p.shots.length,p.id);
  for(const [i,s] of p.shots.entries()){
    const panels=intervals.flatMap((e,j)=>e.num===s.num?[j+1]:[]);
    assert.ok(rows[i].startsWith('SH'+String(s.num).padStart(2,'0')+' | panels '+panels.join(',')+' | '),p.id);
    assert.deepEqual([...rows[i].matchAll(/(?:\| | \/ )#(\d+) \S/g)].map(m=>Number(m[1])),panels,p.id);
  }
  assert.match(p.prompt,/Never hide, skip or replace visible action/);
  return block[1].split('\nEND MOTION CHECKS')[0];
}
{
  const n=30;
  const byScene=scene=>make('2-1',n).filter(p=>p.scene===scene).map(checkMotion).join('\n');
  assert.match(byScene(1),/release\] 트랑 left 안경케이스 .*falls freely/);
  assert.doesNotMatch(byScene(1),/필통 [^·\n]*gravity/);
  assert.match(byScene(2),/place\] 직원 left 홍차/);
  assert.match(byScene(2),/pickup\] 직원 left 홍차 .*handoff\] 직원 left 홍차 → 트랑/);
  assert.match(byScene(2),/handoff\] 직원 right 라떼 → 아델 .*release\] 직원 right 라떼/);
  for(const k of Object.keys(data))for(const build of [StudioVariants.groups,StudioVariants.oldGroups,StudioVariants.frontGroups]){
    const gs=build(data[k],k,n);
    for(const p of StudioAssets.directions(data[k],StudioVariants.plans(data[k],k,gs,gs,g=>g))){
      assert.deepEqual(p.errors,[],p.id);
      checkMotion(p);
    }
  }
}
let total=0,peak=0;
for(const k of ['1-1','1-2','2-1','2-2','2-3']){
  const n=30;
  const all=groups(k,n),plans=make(k,n);
  const seen=new Set();
  let prev;
  for(const [i,p] of plans.entries()){
    assert.deepEqual(p.errors,[],p.id);
    checkMotion(p);
    assert.deepEqual(p.motion,all[i].motion,p.id);
    assert.ok(p.previsAudit.passed && p.previsAudit.version==='preflight-v1',p.id);
    assert.equal(p.previsAudit.checked,all[i].shot_ids.length);
    assert.equal(p.previsAudit.checkpoints,(p.prompt.match(/\[Beat /g)||[]).length);
    assert.ok(p.duration<=p.motion.target && !p.motion.exception,p.id);
    assert.deepEqual(p.previousCuts,p.previousId ? prev.shots : undefined,p.id);
    for(const owner of [p,all[i]])for(const r of owner.refs||owner.references){
      if(['character','voice'].includes(r.category))checkCast(r,p.sceneTitle,owner.prompt||owner.text);
    }
    assert.equal(p.stageVersion,'previs-v1');
    assert.ok(p.prompt.includes('PREVIS / '+p.id));
    const direction=p.prompt.split('PREVIS / '+p.id).at(-1).split('END PREVIS')[0];
    assert.match(direction,/right-hand close-up.*only that portrait for facial identity.*left full-body views/);
    assert.match(direction,/Never reproduce face masks from a sheet/);
    assert.ok(!/NaN|undefined|Infinity/.test(p.prompt));
    const boards=p.refs.filter(r=>r.previsSheet),current=boards.at(-1);
    assert.equal(boards.length,1);
    assert.equal(current.boardId,p.id);
    assert.deepEqual([current.tag],p.stageTags);
    assert.ok(p.refs.some(r=>r.realLocation&&(r.url||r.locationPhoto||r.lookupTitle)));
    const images=p.refs.filter(r=>r.role==='image');
    const scene=current.board.scene;
    const views=images.filter(r=>r.realLocation);
    const site=StudioLocations.site(scene);
    if(['cafe','library-front','concert'].includes(site)){
      const cards=StudioLocations.cardReferences(scene,all[i].references);
      assert.deepEqual(cards.filter(r=>r.role==='location'||r.locationPhoto).map(r=>r.url||r.locationPhoto),
        views.map(r=>r.url||r.locationPhoto),p.id);
      assert.ok(!cards.some(r=>r.url?.includes('9e76716a2e0d')),p.id);
      assert.ok(!p.prompt.includes('첨부: 카페.png.'),p.id);
      if(site==='concert')assert.deepEqual(views.map(r=>r.locationPhoto),['카페 공연']);
      else{
        assert.deepEqual(views.map(r=>path.basename(r.url).replace(/-[a-f0-9]{12}\.png$/,'')),
          site==='cafe'?['street-cafe']:['library-entrance','library-exterior']);
        for(const r of views){
          const sha=crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,r.url))).digest('hex');
          assert.ok(r.url.endsWith('-'+sha.slice(0,12)+'.png'));
          assert.ok(r.guide&&p.prompt.includes(r.guide));
        }
      }
    }
    peak=Math.max(peak,images.length);
    assert.ok(images.length<=20);
    assert.deepEqual(images.map(r=>r.tag),images.map((r,i)=>'@IMAGE'+(i+1)));
    const used=new Set(p.prompt.match(/@(?:IMAGE|AUDIO|VIDEO)\d+/g));
    assert.deepEqual(used,new Set(p.refs.map(r=>r.tag)),p.id);
    if(p.sequence>1){
      assert.equal(p.previousId,prev.id);
      for(const r of prev.refs.filter(r=>r.role==='image'&&!r.previsSheet)){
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
      assert.match(p.prompt,/yaw 0° pitch 7° FOV 56°/);
      assert.equal(entries[5].cut.number,6);
      assert.match(p.prompt,/^#6 .*라떼 직원 right hand .*→아델 right hand/m);
      assert.match(p.prompt,/직원 \(3.56,4.93\)→\(4.54,4.49\)/);
      assert.match(p.prompt,/홍차 직원 left hand .*→\(4.34,3.78,0.87\)/);
    }
    if(k==='2-1'&&p.scene===2&&p.sequence===2){
      assert.doesNotMatch(p.prompt,/라떼 직원 right hand .*→아델 right hand/);
      assert.doesNotMatch(p.prompt,/Place the unattended laptop near the restroom/);
    }
    if(k==='2-1'&&p.scene===2){
      const revealed=entries.at(-1).cut.number>=28;
      assert.equal(images.some(r=>r.category==='prop'&&r.label.includes('김 선생님')),revealed);
      assert.equal(p.prompt.includes('김 선생님'),revealed);
    }
    if(k==='2-1'&&p.scene===5)assert.ok(images.some(r=>r.locationPhoto==='운동장벤치'));
    if(k==='1-2'&&p.scene===5)assert.ok(images.some(r=>r.lookupTitle==='생활관 앞'));
    if(k==='2-2'&&p.scene===2)assert.ok(images.some(r=>r.locationPhoto==='붕어방 잔디'));
    if(k==='1-1'&&p.scene===6){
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
assert.equal(total,86);
{
  const n=30;
  const all=make('2-1',n);
  const boardFor=(scene,no)=>all.filter(x=>x.scene===scene).map(p=>p.refs.find(r=>r.previsSheet&&!r.inherited).board)
    .find(b=>b.entries.some(e=>e.cut.number===no));
  assert.equal(all.length,17);
  assert.deepEqual(boardFor(3,5).entries.map(e=>e.cut.number),[1,2,3,4,5,6,7,8,9]);
  const pitch=boardFor(5,9);
  assert.deepEqual(pitch.entries.map(e=>e.cut.number),[9,10,11,12,13,14]);
  assert.equal(pitch.entries[0].end,6.5);
  assert.deepEqual(pitch.entries[0].cut.events.map(e=>e.kind),
    ['pickup','place','release','contact','contact','contact','stop']);
  const atGate=boardFor(6,17);
  assert.equal(atGate.entries.at(-1).cut.blackout,true);
  assert.ok(!StudioStageBoard.panels(atGate.scene,atGate.entries).some(f=>f.cut.blackout));
  assert.ok(all.filter(p=>p.scene===6).every(p=>!/distant chair|add the scripted|cut to black/i.test(p.prompt)));
  for(const [board,breakIt,why] of [
    [pitch,b=>b.entries[0].end=2.5,/시간/],
    [pitch,b=>b.entries[0].cut.camera.targetX+=100,/화면 밖/],
    [pitch,b=>b.entries[0].cut.events[0].actor='unknown',/누락/],
    [pitch,b=>b.entries[0].cut.events[0].at=1.5,/누락/],
    [pitch,b=>b.entries[1].cut.cast.splice(0),/누락/],
    [pitch,b=>b.entries[0].cut.joinPrevious=true,/연속 동작/],
    [boardFor(2,6),b=>{
      const cut=b.entries.find(e=>e.cut.number===6).cut;
      const cup=cut.props.find(p=>p.label==='라떼');
      Object.assign(cut.props.find(p=>p.label==='홍차'),{holderId:cup.holderId,hand:cup.hand});
    },/중복/]
  ]){
    const bad=structuredClone(board);breakIt(bad);
    const a=StudioStageText.audit(bad);
    assert.equal(a.passed,false,String(why));
    assert.match(a.errors.join(' '),why);
  }
}
// Both shot boundaries and the timed boards must follow the selected layout,
// even when the user requests just the second job of a scene.
{
  const limit=30;
  const ep=data['2-1'];
  const previous=StudioVariants.oldGroups(ep,'2-1',limit);
  const jobs=StudioVariants.plans(ep,'2-1',previous,previous,g=>g);
  const [first,second]=jobs.filter(p=>p.scene===6);
  assert.deepEqual(first.shots,[{num:1,start:0,end:26.2}]);
  assert.deepEqual(second.previousCuts,first.shots);
  const selected=previous.find(g=>g.id===second.id);
  const [single]=StudioVariants.plans(ep,'2-1',previous,[selected],g=>g);
  assert.deepEqual(copy(single),copy(second));
  const [next]=make('2-1',limit,groups('2-1',limit).filter(g=>g.id===second.id));
  assert.deepEqual(next.previousCuts,first.shots);
  assert.deepEqual(next.errors,[]);
  const adaptive=StudioVariants.groups(ep,'2-1',limit);
  const [different]=StudioVariants.plans(ep,'2-1',adaptive,adaptive.filter(g=>g.id===second.id),g=>g);
  assert.notDeepEqual(different.previousCuts,next.previousCuts);
  assert.deepEqual(different.previousCuts,[{num:1,start:0,end:21.6}]);
  assert.deepEqual(different.errors,[]);
}
{
  const n=30;
  const k='8-1';
  data[k]=StudioEpisodeBuilder.build({number:k,title:'공통 자료',assets,paragraphs:[
    'S#1. 카페 / 낮','- 등장인물: 트랑 / 직원','트랑이 츄리닝을 입고 커피를 마신다.',
    '트랑\t한 잔이요.','직원\t네.','S#2. 올리브영 / 오후','직원\t손님.','트랑\t네.',
    'S#3. 도서관 / 밤','김선생님\t네.','김시우\t여기요.','행인\t저요?','시우\t네!'
  ].map(text=>({text}))}).data;
  const [cafe,shop,other]=make(k,n);
  for(const p of [cafe,shop,other])assert.deepEqual(p.errors,[]);
  assert.deepEqual(cafe.nativeSpeakers,['카페 직원']);
  assert.deepEqual(shop.nativeSpeakers,['올리브영 직원']);
  assert.ok(cafe.refs.some(r=>r.castKey==='카페 직원'&&r.role==='image'));
  assert.ok(shop.refs.some(r=>r.castKey==='올리브영 직원'&&r.role==='image'));
  assert.ok(cafe.refs.some(r=>r.castKey==='트랑(츄리닝)'&&r.role==='image'));
  assert.ok(shop.refs.some(r=>r.castKey==='트랑'&&r.role==='image'));
  assert.ok(cafe.refs.some(r=>r.castKey==='트랑'&&r.role==='audio'));
  assert.deepEqual(other.refs.filter(r=>r.role==='audio').map(r=>r.castKey),['김 선생님','시우']);
  assert.equal(other.refs.filter(r=>r.castKey==='시우'&&r.role==='image').length,1);
  assert.equal(other.prompt.match(/^@AUDIO\d+ = /gm).length,2);
  assert.ok(other.refs.some(r=>r.character==='행인'&&r.role==='image'&&!r.castKey&&!r.url));
  assert.deepEqual(other.nativeSpeakers,['행인']);
  assert.ok(StudioCast.library(data).find(r=>r.castKey==='카페 직원').episodes.includes(k));
}
for(const [place,expected] of [['강의실','한국어 강의실'],['운동장 벤치','운동장벤치'],
  ['학교 안 카페','교내 카페'],['학교 내부 카페','교내 카페'],['학교 앞 카페','학교 앞 카페'],
  ['중앙도서관 정문','중앙도서관 정문 정면'],['아트홀','아트홀'],['구름 마트','구름 마트'],['카라멜 로비','카라멜 로비']]){
  const k='6-1';
  data[k]=StudioEpisodeBuilder.build({number:k,title:'기록',assets,paragraphs:[
    'S#1. '+place+' / 낮','- 등장인물: 트랑 / 나디아','트랑이 컵을 들고 나디아에게 건넨다.',
    '나디아가 창가로 걸어간다.','나디아\t안녕.'].map(text=>({text}))}).data;
  {
    const clips=make(k,30);
    assert.equal(clips.length,1);
    const [p]=clips;
    assert.deepEqual(p.errors,[]);
    assert.match(checkMotion(p),/SH01 \| panels 1(?:,2)? \| #1 트랑이 컵을 들고 나디아에게 건넨다.*컵 트랑 right hand → 나디아 right hand, handoff, receiving grip before release/);
    assert.deepEqual(p.motion,{level:'handoff',target:30,exception:false});
    assert.ok(p.duration<=30);
    assert.equal(p.prompt.split('Spoken once by 나디아: “안녕.”').length,2);
    assert.ok(p.refs.some(r=>r.realLocation&&r.label.includes(expected)),place);
    if(place==='중앙도서관 정문'){
      assert.equal(p.refs.filter(r=>r.realLocation).length,2);
      assert.ok(p.prompt.includes('중앙도서관 정문 전경'));
      assert.equal(data[k].previs_plan.scenes[0].stage.setting,'library-front');
    }
    assert.equal(p.stageTags.length,1);
    assert.ok(p.prompt.includes('only that portrait for facial identity'));
    assert.ok(p.prompt.includes('컵')&&p.prompt.includes('yaw'));
  }
}
// There is room for the approach but not the entire transfer in the first clip.
{
  const steps=[{ms:24000},{ms:3000},{ms:3000,locked:true},{ms:2000}];
  const batches=StudioMotion.partition(steps,30);
  assert.equal(batches[0].end,1,'split inside a protected action');
  assert.equal(batches[1].end,4);
  assert.deepEqual([batches[0].duration,batches[1].duration],[25000,9000]);
}
console.log('Passed',total,'staged video groups plus nine new location cases. Max images:',peak);
