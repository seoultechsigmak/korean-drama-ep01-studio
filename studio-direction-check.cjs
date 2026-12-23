// Run with node studio-direction-check.cjs. Offline only, no render, upload or generation.
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs');
global.window=global;
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const model=JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
for(const name of ['score-21','score-22','previs-plan','prompt-finish','episodes','motion','episode-builder',
  'reference-library','cast-catalog','cast','shot-plan','legacy-groups','performance','direction','variants','assets','locations','previs-player',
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

const episodes=['1-1','1-2','2-1','2-2','2-3'];
const draft=number=>StudioEpisodeBuilder.build({number,title:'편집 검증',assets,paragraphs:[
  'S#1. 학교 앞 카페 / 낮','- 등장인물: 트랑 / 나디아 / 직원','트랑이 컵을 들고 나디아에게 건넨다.',
  '나디아\t여기요.','직원\t따뜻해요.',
  'S#2. 중앙도서관 정문 / 저녁','- 등장인물: 트랑 / 나디아','트랑\t같이 갈까요?','나디아\t네.'
].map(text=>({text}))}).data;
data['9-1']=draft('9-1');

function plans(k,all,chosen=all,edit=g=>g) {
  return StudioAssets.directions(data[k],StudioVariants.plans(data[k],k,all,chosen,edit));
}
const current=p=>p.refs.find(r=>r.board&&!r.inherited).board.entries;
const voices=p=>p.refs.filter(r=>r.role==='audio').map(r=>r.character).sort();
const tags=text=>new Set(text.match(/@(?:IMAGE|AUDIO|VIDEO)\d+/g));
const lines=text=>text.split('\n').filter(line=>line.trim()).join('\n');
const direction=/^DIRECTION V2\n([\s\S]*?)\nEND DIRECTION V2$/gm;
const pad=n=>String(n).padStart(2,'0');

// The rest of each prompt must survive verbatim, including silent actions, timing and dialogue.
function compareText(original,revised,entries,label) {
  assert.ok(!original.includes('DIRECTION V2'),label+' V2 leaked into original');
  const blocks=[...revised.matchAll(direction)];
  assert.equal(blocks.length,1,label+' direction block');
  const [block,body]=blocks[0];
  assert.ok(lines(revised.replace(block,''))===lines(original),label+' existing lines changed');
  const rows=body.split('\n').filter(line=>/^P\d+ · /.test(line));
  assert.equal(rows.length,entries.length,label+' direction count');
  rows.forEach((row,i)=>{
    const prefix='P'+pad(i+1)+' · SH'+pad(entries[i].num)+' · ';
    assert.ok(row.startsWith(prefix)&&/ — \S/.test(row),label+' '+entries[i].cut.id+' '+prefix);
  });
  return block;
}

function compare(k,limit,layout) {
  const build=StudioVariants[layout];
  const original=build(data[k],k,limit,1);
  const revised=build(data[k],k,limit,2);
  const defaults=build(data[k],k,limit);
  const label=[k,limit,layout].join(' ');
  assert.ok(original.length,label);
  assert.deepEqual(revised.map(g=>g.id),original.map(g=>g.id),label);
  assert.ok(defaults.length===revised.length&&defaults.every((g,i)=>
    g.promptVersion===2&&g.text===revised[i].text),label+' default');
  const before=plans(k,original), after=plans(k,revised);
  assert.equal(before.length,original.length,label);
  assert.equal(after.length,revised.length,label);
  after.forEach((p,i)=>{
    const g=revised[i],a=original[i],b=before[i],id=label+' '+p.id;
    assert.deepEqual([a.promptVersion,g.promptVersion,b.promptVersion,p.promptVersion],[1,2,1,2],id);
    for(const prop of ['shot_ids','generation_seconds','action_seconds','lead_in_seconds','lead_out_seconds',
      'previousId','audio_event_ids','references','tagMap','voiceCounts'])assert.deepEqual(g[prop],a[prop],id+' '+prop);
    const raw=compareText(a.text,g.text,current(b),id+' editor');
    // Only inferred support changes may differ in the audit section. All
    // timed events, original actions, blocking and dialogue stay intact.
    const beforeChecks=StudioStageText.motionChecks(current(b),b.shots,1);
    const checks=StudioStageText.motionChecks(current(b),b.shots,2);
    assert.ok(b.prompt.includes(beforeChecks)&&p.prompt.includes(checks),id+' checks');
    const timed=text=>text.match(/\[Beat [^\]]+\][^·\n]*/g);
    assert.deepEqual(timed(checks),timed(beforeChecks),id+' explicit action cues');
    for(const {cut} of current(b)) {
      const line=checks.split('\n').find(l=>l.includes(cut.action));
      if(/^E02_S06_C3[12]$/.test(cut.id))
        assert.ok(line.includes('retain the same right-hand grip')&&!/letting go|before lift/.test(line));
      if(cut.id==='E03-S05-C06')assert.ok(line.includes('incoming flight')&&!line.includes('before lift'));
      if(cut.id==='E2-2-S01-C44')assert.ok(line.includes('writing grip')&&!line.includes('letting go'));
    }
    const block=compareText(b.prompt,p.prompt.replace(checks,()=>beforeChecks),current(b),id+' submission');
    assert.ok(raw===block,id+' editor and submission directions differ');
    if(episodes.includes(k)) {
      const scene=StudioPerformance.scene(k,p.scene);
      assert.ok(scene&&block.includes(scene),id+' scripted scene direction');
      const rows=block.split('\n').filter(line=>/^P\d+ · /.test(line));
      current(b).forEach(({cut},j)=>{
        // A pan split across two prompts has a join instruction in place of the full-length beat.
        if(g.continuation_part&&g.continuation_shot_id===cut.id)return;
        const beat=StudioPerformance.beat(k,p.scene,cut);
        if(beat)assert.ok(rows[j].includes(beat),id+' misplaced action cue for '+cut.id);
      });
    }
    const previs=p.prompt.indexOf('PREVIS / '+p.id);
    assert.ok(previs>p.prompt.indexOf(block)&&p.prompt.indexOf('\nMOTION CHECKS')>previs,id+' check order');
    for(const prop of ['id','scene','sceneTitle','sequence','limit','model','duration','shots','previousId',
      'previousCuts','speakers','nativeSpeakers','speakerGroups','motion','previsAudit','stageTags','warnings'])
      assert.deepEqual(p[prop],b[prop],id+' '+prop);
    assert.deepEqual(p.errors,[],id);
    assert.equal(p.model,'muse_video_2_0',id);
    assert.ok(p.previsAudit.passed&&p.duration<=limit,id);
    assert.deepEqual(current(p).map(e=>e.cut.id),g.shot_ids,id+' panel IDs');
    assert.deepEqual(current(p),current(b),id+' panel timing and staging');
    const refs=x=>x.refs.map(({board,...r})=>r);
    assert.deepEqual(refs(p),refs(b),id+' reference bindings');
    assert.deepEqual(tags(p.prompt),new Set(p.refs.map(r=>r.tag)),id+' tags');
    assert.ok(p.refs.some(r=>r.realLocation),id+' location');
    const previous=after[i-1];
    const continues=previous?.scene===p.scene;
    assert.equal(p.previousId,continues?previous.id:'',id+' previous group');
    assert.equal(block.includes('from the preceding clip'),continues,id+' continuity direction');
    if(k==='1-1'&&p.scene===3)current(b).forEach(({cut},j)=>{
      if(cut.camera.mode!=='insert'||!cut.dialogue.some(d=>d.speaker==='엄마'))return;
      const row=block.split('\n').find(l=>l.startsWith('P'+pad(j+1)+' · '));
      assert.ok(row.includes('caller on the phone display')&&!row.includes('mouths at rest'),id+' caller');
    });
    assert.equal(p.refs.filter(r=>r.role==='video').length,Number(continues&&p.previousLinked!==false),id+' previous film');
    assert.equal(p.refs.filter(r=>r.board).length,p.sequence,id+' continuity boards');
    if(continues) {
      const images=x=>x.refs.filter(r=>r.role==='image').map(r=>r.assetKey);
      const carried=new Set(images(p));
      assert.ok(images(previous).every(key=>carried.has(key)),id+' missing earlier image');
    }
  });
  if(layout==='groups'&&k==='2-1')assert.equal(after.reduce((n,p)=>n+p.previsAudit.checkpoints,0),105,label);
  return after;
}

function checkEdits(limit,version) {
  const all=StudioVariants.groups(data['9-1'],'9-1',limit,version);
  const [first]=all,source=first.text;
  const baseline=plans('9-1',all)[0];
  const preview=text=>plans('9-1',all,[first],g=>g.id===first.id?{...g,text}:g)[0];
  if(version===2) {
    // Reusing an episode number must not import its original staging into an unrelated script.
    const replacement=StudioVariants.groups(draft('2-1'),'2-1',limit,2);
    const blocks=groups=>groups.map(g=>g.text.match(direction));
    assert.deepEqual(blocks(replacement),blocks(all));
    assert.match(source,/^P01 .*컵.*트랑.*나디아.*grip/m);
    for(const invalid of [source.replace('P03 · SH03','P03 · SH02'),source.replace(/^P02 .+\n/m,''),
      source.replace(direction,'')])assert.ok(preview(invalid).errors.length,'missing direction accepted');
    const custom=change(source.replace(/^P01 .+$/m,'$& 손의 접촉을 유지한다.'));
    assert.ok(custom.prompt.includes('손의 접촉을 유지한다.'));
  } else assert.ok(preview(StudioVariants.groups(data['9-1'],'9-1',limit,2)[0].text).errors.length);
  function change(text) {
    assert.notEqual(text,source);
    const p=preview(text);
    assert.deepEqual(p.errors,[],p.id);
    assert.equal(p.promptVersion,version);
    assert.equal(first.text,source,'an edit mutated the source');
    assert.deepEqual(tags(p.prompt),new Set(p.refs.map(r=>r.tag)));
    if(version===2)assert.equal([...p.prompt.matchAll(direction)].length,1);
    return p;
  }
  const words=change(source.replace('따뜻해요.','미지근해요.')+'\n사용자 연출 유지');
  assert.equal(words.prompt.split('미지근해요.').length,2);
  assert.ok(!words.prompt.includes('따뜻해요.')&&words.prompt.includes('사용자 연출 유지'));
  assert.deepEqual(words.speakers,['나디아','직원']);
  assert.deepEqual(words.nativeSpeakers,['직원']);
  assert.deepEqual(voices(words),['나디아']);
  assert.deepEqual(words.shots,baseline.shots);
  assert.ok(!words.warnings.some(w=>w.includes('화자')));

  const speaker=change(source.replace('Spoken once by 직원:','Spoken once by 트랑:'));
  assert.ok(speaker.prompt.includes('Spoken once by 트랑: “따뜻해요.”'));
  assert.deepEqual(speaker.speakers,['나디아','트랑']);
  assert.deepEqual(speaker.nativeSpeakers,[]);
  assert.deepEqual(voices(speaker),['나디아','트랑']);
  assert.equal(speaker.warnings.some(w=>w.includes('화자')),version===2);

  // Move a cut point without inventing another cut.
  const timing=change(source.replace('2.10–3.40s','2.10–3.50s').replace('3.40–5.00s','3.50–5.00s'));
  assert.deepEqual(current(timing).map(e=>[e.start,e.end]),[[0,2.1],[2.1,3.5],[3.5,5]]);
  assert.deepEqual(timing.shots,[{num:1,start:0,end:2.1},{num:2,start:2.1,end:3.5},{num:3,start:3.5,end:5}]);
  assert.ok(plans('9-1',all)[0].prompt===baseline.prompt,'edited plan leaked into defaults');
}

function checkRepeatedSpeaker(limit) {
  // The pencil-case line moved into the first clip. Both speakers have earlier lines.
  const all=StudioVariants.frontGroups(data['2-1'],'2-1',limit,2);
  const cue='Spoken once by 트랑: “그건 필통이에요.”';
  const group=all.find(g=>g.text.includes(cue));
  assert.equal(group?.id,'E2-1-S01-30s-G01');
  assert.equal(all.reduce((count,g)=>count+g.text.split(cue).length-1,0),1);
  assert.deepEqual([...group.text.matchAll(/^Spoken once by (.+?):/gm)].map(m=>m[1]),
    ['나디아','트랑','나디아','트랑','나디아']);
  const edit=(line,target=group)=>plans('2-1',all,[target],g=>g.id===group.id
    ? {...g,text:g.text.replace(cue,line)} : g)[0];
  const words=edit(cue.replace('그건','이건'));
  const speaker=edit(cue.replace('트랑','나디아'));
  assert.deepEqual(words.errors,[]);
  assert.deepEqual(speaker.errors,[]);
  assert.ok(words.prompt.includes('Spoken once by 트랑: “이건 필통이에요.”'));
  assert.ok(speaker.prompt.includes('Spoken once by 나디아: “그건 필통이에요.”'));
  assert.deepEqual(words.speakers,speaker.speakers);
  assert.deepEqual(voices(words),voices(speaker));
  assert.equal(speaker.previousId,'');
  const next=edit(cue.replace('트랑','나디아'),all[1]);
  assert.deepEqual(next.errors,[]);
  assert.equal(next.previousId,group.id);
  assert.deepEqual(next.previousCuts,speaker.shots);
  assert.ok(!words.warnings.some(w=>w.includes('화자')));
  assert.ok(speaker.warnings.some(w=>w.includes('화자')));
}

{
  const limit=30;
  for(const layout of ['groups','frontGroups','oldGroups']) {
    const checked=episodes.flatMap(k=>compare(k,limit,layout));
    const fresh=compare('9-1',limit,layout);
    console.log(limit+'s '+layout,checked.length+' groups',checked.flatMap(p=>p.shots).length+' shots',
      checked.flatMap(current).length+' panels',fresh.length+' new-script groups');
  }
  for(const version of [1,2])checkEdits(limit,version);
  checkRepeatedSpeaker(limit);
}
console.log('Prompt versions and edits OK');
