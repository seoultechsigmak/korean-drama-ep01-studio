// Offline check for the authored CUT format. Run with node studio-legacy-check.cjs.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const model = JSON.parse(html.split('id="studio-data">')[1].split('</script>')[0]);
global.window=global;
for(const name of ['score-21','score-22','previs-plan','legacy-stage','episode3-previs'])require('./studio-'+name+'.js');
model.review_plan=StudioLegacyStage.build(model,'1-1');
model.episode_data['1-2'].review_plan=StudioLegacyStage.build(model.episode_data['1-2'],'1-2');
model.episode_data['2-3'].previs_plan=StudioEpisode3Previs.build(model.episode_data['2-3']);
require('./studio-motion.js');
require('./studio-legacy-groups.js');
require('./studio-shot-plan.js');
require('./studio-variants.js');

const ms = t => Math.round(1000 * t);
const unique = list => [...new Set(list)];
const asset = r => r.sha256 || r.url || r.filename;
const resources = groups => unique(groups.flatMap(g => g.references.filter(r => !r.depends_on_group && asset(r)).map(asset))).sort();
const dialogue = groups => groups.flatMap(g => g.text.split(/\r?\n/).filter(l => /^(“|대사 · |트랑의 화면 밖 현장 음성)/.test(l)));

// Express every shot, sub-cue, gesture and spoken span in scene-relative
// milliseconds so changing the group boundaries cannot hide timing drift.
function timeline(groups) {
  const cuts = [];
  let offset = 0;
  for (const g of groups) {
    const cues = g.text.split(/\n\n(?:스타일·음향·후반 작업|소리와 연기|음성·연기 규칙)\n/)[0]
      .split(/^CUT /m).slice(1);
    assert.equal(cues.length, g.shot_ids.length);
    const refs = new Map(g.references.map(r => [r.tag, asset(r)]));
    const shift = value => ms(value) - ms(g.lead_in_seconds) + offset;
    cues.forEach((cue, i) => {
      const [, sequence, a, b, id, body] = cue.match(/^(\d+) \[([\d.]+)–([\d.]+)초\] · (\S+)([\s\S]*)/);
      assert.equal(+sequence, i + 1);
      assert.equal(id, g.shot_ids[i]);
      const text = body.trim()
        .replace(/@(?:IMAGE|AUDIO)\d+/g, tag => {
          assert.ok(refs.get(tag), g.id + ' ' + tag);
          return refs.get(tag);
        })
        .replace(/\[([\d.]+)(?:–([\d.]+))?초\]/g, (_, t, u) => {
          assert.ok(+t >= +a && +(u || t) <= +b, g.id + ' ' + id + ' ' + t);
          return '[' + shift(t) + (u ? '-' + shift(u) : '') + ']';
        })
        .replace(/\d+\.\d+(?=초까지)/g, shift);
      cuts.push({id, start:shift(a), end:shift(b), text});
    });
    offset += ms(g.generation_seconds) - ms(g.lead_in_seconds) - ms(g.lead_out_seconds);
  }
  return cuts;
}

const expected = {'1-1': [11, 17], '1-2': [13, 20], '2-3': [10, 15]};
// Historical 45s source is retained to compare every time cue against the 30s cut list.
const current = {'1-1':17, '1-2':20, '2-3':15};
for (const [episode, data] of Object.entries({'1-1': model, ...model.episode_data})) {
  const source = data.team_prompt_groups;
  const original = JSON.stringify(source);
  assert.equal(StudioLegacyGroups.build(data, episode, 45, true), source);
  const items = new Map(data.items.map(item => [item.id, item]));
  for (const limit of [45, 30]) {
    const groups = StudioVariants.groups(data, episode, limit);
    const plans = StudioVariants.plans(data, episode, groups, groups, g => g);
    const previous = StudioVariants.oldGroups(data, episode, limit);
    assert.equal(previous.length, expected[episode][limit === 45 ? 0 : 1]);
    const front=StudioVariants.frontGroups(data,episode,limit);
    assert.ok(front.some((g,i)=>g.generation_seconds>previous[i].generation_seconds));
    assert.equal(front.length, expected[episode][limit === 45 ? 0 : 1]);
    assert.equal(groups.length, limit === 30 ? current[episode] : expected[episode][0]);
    assert.deepEqual([...new Set(groups.flatMap(g=>g.shot_ids))], source.flatMap(g=>g.shot_ids));
    for (const [i, g] of groups.entries()) {
      const plan = plans[i];
      assert.deepEqual(plan.errors, [], g.id);
      assert.ok(plan.duration <= limit && plan.duration >= 2, g.id);
      assert.match(g.text.split('\n')[0], new RegExp(g.id + '$'));
      assert.equal(g.lead_out_seconds, 1);
      const first = g.scene_id !== groups[i-1]?.scene_id;
      assert.equal(g.lead_in_seconds, first && episode === '1-1' ? 1 : 0);
      assert.equal(plan.previousId, first ? '' : groups[i-1].id);
      assert.deepEqual(plan.previousCuts,first ? undefined : plans[i-1].shots);
      assert.equal(plan.refs.filter(r => r.tag === '@VIDEO1').length, first ? 0 : 1);
      if (!first) {
        assert.ok(!items.get(g.shot_ids[0]).conti.dialogue.some(l => l.continues), g.id);
        assert.ok(!items.get(groups[i-1].shot_ids.at(-1)).conti.dialogue.some(l => l.continues_after), g.id);
        for (const r of plans[i-1].refs.filter(r => r.role === 'image')) {
          assert.ok(plan.refs.some(s => s.tag === r.tag && s.assetKey === r.assetKey), g.id + ' ' + r.tag);
        }
      }
    }
    for (const id of unique(source.map(g => g.scene_id))) {
      const before = source.filter(g => g.scene_id === id);
      const after = groups.filter(g => g.scene_id === id);
      assert.deepEqual(resources(after), resources(before));
      assert.deepEqual(dialogue(after), dialogue(before));
      assert.deepEqual(unique(after.flatMap(g => g.source_paragraph_ids)).sort(), unique(before.flatMap(g => g.source_paragraph_ids)).sort());
      const old = timeline(before), next = timeline(after);
      if (limit === 30 && episode === '1-1' && id === 'S06') {
        const phone = old.pop(), parts = next.splice(-2);
        assert.equal(phone.id, 'S06-BC002');
        assert.deepEqual(parts.map(c => c.id), [phone.id, phone.id]);
        assert.deepEqual(after.map(g => g.continuation_part), [1, 2]);
        assert.deepEqual(after.map(g => g.continuation_shot_id), [phone.id, phone.id]);
        assert.equal(parts[0].start, phone.start);
        assert.equal(parts[0].end, parts[1].start);
        assert.equal(parts[1].end, phone.end);
        const timed = shots => shots.flatMap(c => c.text.split('\n').filter(l => /\[\d/.test(l))).sort();
        assert.deepEqual(timed(parts), timed([phone]));
      }
      assert.deepEqual(next, old);
    }
  }
  assert.equal(JSON.stringify(source), original);
}
console.log('Legacy variants passed. All 266 shots preserved, one continuous selfie shot carried across two 30s groups.');
