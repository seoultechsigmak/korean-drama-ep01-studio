// Run with node studio-final-check.cjs. Checks the text that is really sent, offline.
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

const rows = [];
for (const limit of [30,45]) for (const k of ['1-1','1-2','2-1','2-2','2-3']) {
  // The page keeps the earlier split for 2-1 at 30 s because those clips are already paid for.
  const groups = (k === '2-1' && limit === 30 ? StudioVariants.frontGroups : StudioVariants.groups)(data[k],k,limit,2);
  for (const p of plans(k,groups)) {
    const text = p.finalPrompt, id = p.id;
    assert.ok(text && !p.errors.length,id);
    // Every line of the script, once, in order.
    const said = t => [...t.matchAll(/“([^”]*)”/g)].map(m => m[1]);
    const source = groups.find(g => g.id === id).text.split('END DIRECTION V2')[1]
      .split(/^(?:AUDIO|스타일|소리와 연기|음성·연기)/m)[0];
    const shots = text.slice(text.indexOf(' — SHOT 1 — '),text.indexOf('\nPHYSICS\n'));
    const lines = [...shots.matchAll(/^[^\n]{1,40}?: “([^”]*)”$/gm)].map(m => m[1]);
    assert.deepEqual(lines,said(source),id + ' dialogue');
    assert.equal([...text.matchAll(/ — SHOT \d+ — /g)].length,p.shots.length,id + ' shots');
    assert.deepEqual([...new Set(text.match(/@(?:IMAGE|AUDIO|VIDEO)\d+/g))].sort(),
      p.refs.map(r => r.tag).sort(),id + ' references');
    assert.doesNotMatch(text,/준비 필요|\.png|E0\d-S|previous approved|undefined|NaN|small smile|PREVIS|MOTION CHECKS|DIRECTION V2/,id);
    for (const r of p.refs.filter(r => r.board)) {
      const panels = StudioStageBoard.panels(r.board.scene,r.board.entries).length;
      assert.ok(panels >= 1 && panels <= 8,id + ' board has ' + panels);
    }
    if (p.previousLinked === false) assert.ok(!p.refs.some(r => r.role === 'video'),id);
    rows.push([id,text.length]);
  }
}
console.log(rows.length + ' final prompts, ' + rows.filter(r => r[1] > 3500).length + ' over 3,500 characters, longest ' + Math.max(...rows.map(r => r[1])) + '.');
