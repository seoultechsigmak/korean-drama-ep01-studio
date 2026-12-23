'use strict';
const assert=require('node:assert/strict');
global.window=global;
for(const name of ['score-21','score-22','previs-plan','prompt-finish','episodes','motion','episode-builder',
  'reference-library','cast-catalog','cast','shot-plan','legacy-groups','variants','assets','locations','previs-player',
  'legacy-stage','episode3-previs','stage-text','stage-board','staging'])require('./studio-'+name+'.js');
function build(...lines){
 const paragraphs=['S#1. 학교 앞 카페 / 낮',...lines].map(text=>({text}));
 return StudioEpisodeBuilder.build({number:'8-9',title:'연속성 테스트',filename:'test.txt',paragraphs}).data;
}
function audit(data, limit) {
  const groups = StudioVariants.groups(data, data.number, limit, 2);
  const plans = StudioVariants.plans(data, data.number, groups, groups, value => value);
  return StudioAssets.directions(data, plans).map(p => p.previsAudit);
}
const entrance = '루카스가 문을 열고 들어온다. 트랑은 창가 자리에 앉아 있다.';
const coffee = '루카스가 트랑에게 커피를 건넨다.';
const drop = '트랑이 휴대전화를 떨어뜨린다.';
const pickup = '루카스가 휴대전화를 주워 준다.';
for (const limit of [30, 45]) {
  const data = build(entrance);
  const [cut] = data.previs_plan.cuts;
  assert.deepEqual(cut.scriptNeeds, {people:['루카스','트랑'], props:['문'], actions:[]});
  const lucas = cut.cast.find(p => p.name === '루카스');
  const trang = cut.cast.find(p => p.name === '트랑');
  assert.ok(lucas.visible && !lucas.fromVisible && trang.visible && trang.fromVisible && trang.pose === 'seated');
  assert.equal(audit(data, limit)[0].passed, true);
  // Remove a mark after planning. The requirements must not change with it.
  trang.visible = trang.fromVisible = false;
  const [missingPerson] = audit(data, limit);
  assert.equal(missingPerson.passed, false);
  assert.match(missingPerson.errors.join(' '), /트랑 인물 배치 누락/u);

  for (const [text, type, prop, from, to, detail] of [
    [coffee, 'handoff', '커피', '루카스', '트랑', /커피 전달/u],
    [drop, 'drop', '휴대폰', '트랑', '', /휴대전화 낙하/u],
    [pickup, 'pickup', '휴대폰', '', '루카스', /휴대전화 집기/u],
    ['루카스가 트랑에게서 커피를 건네받는다.', 'handoff', '커피', '트랑', '루카스', /커피 전달/u],
    ['트랑이 휴대폰을 떨어트린다.', 'drop', '휴대폰', '트랑', '', /휴대전화 낙하 시작 상태/u],
    ['루카스가 스마트폰을 집어 든다.', 'pickup', '휴대폰', '', '루카스', /휴대전화 집기 시작 상태/u],
  ]) {
    const test = build(text);
    const [planned] = test.previs_plan.cuts;
    assert.deepEqual(planned.scriptNeeds.actions, [{type, prop, from, to}]);
    assert.ok(planned.props.some(p => p.label === prop), text);
    if (text === coffee) {
      const drink = planned.props.find(p => p.label === '커피');
      assert.equal(drink.kind, 'cup');
      assert.equal(audit(test, limit)[0].passed, true);
    }
    if (text === coffee || text === drop || text === pickup) {
      planned.props = planned.props.filter(p => p.label !== prop);
    } else if (type !== 'pickup') {
      planned.props.find(p => p.label === prop).fromHolderId = null;
    }
    const [result] = audit(test, limit);
    assert.equal(result.passed, false, text);
    assert.match(result.errors.join(' '), detail);
  }

  const transfer = build('루카스가 트랑에게 컵을 건넨다.');
  const [hand] = transfer.previs_plan.cuts;
  const cup = hand.props.find(p => p.label === '컵');
  assert.equal(cup.fromVisible, true);
  assert.equal(cup.fromHolderId, hand.cast.find(p => p.name === '루카스').id);
  assert.equal(cup.holderId, hand.cast.find(p => p.name === '트랑').id);
  assert.equal(audit(transfer, limit)[0].passed, true);
  cup.fromVisible = false;
  assert.match(audit(transfer, limit)[0].errors.join(' '), /컵 전달 시작 상태/u);
  cup.fromVisible = true;
  cup.holderId = null;
  assert.match(audit(transfer, limit)[0].errors.join(' '), /컵 전달 도착 상태/u);

  const sequence = build(drop+' 루카스가 휴대전화를 집어 트랑에게 건넨다.');
  assert.deepEqual(sequence.previs_plan.cuts[0].scriptNeeds.actions, [
    {type:'drop', prop:'휴대폰', from:'트랑', to:''},
    {type:'pickup', prop:'휴대폰', from:'', to:'루카스'},
    {type:'handoff', prop:'휴대폰', from:'루카스', to:'트랑'},
  ]);
  assert.equal(audit(sequence, limit)[0].passed, false);
}
const needs = text => build(text).previs_plan.cuts[0].scriptNeeds;
assert.deepEqual(needs('루카스가 트랑에게 말을 건넨다.').actions, []);
assert.deepEqual(needs('루카스: 트랑이 커피를 건넸어.').props, []);
assert.deepEqual(needs('루카스: (트랑에게 커피를 건네며) 여기 있어.').actions, needs(coffee).actions);
assert.deepEqual(needs('트랑이 루카스에게 건넨다.').actions, [{type:'handoff', prop:'', from:'트랑', to:'루카스'}]);
// Everyday wording is staged for real, and anything that cannot be staged is reported.
const staged = (label, ...lines) => {
  const data = build('- 등장인물: 루카스 / 트랑', '루카스와 트랑이 앉아 있다.', ...lines);
  const [result] = audit(data, 30);
  const owner = c => id => c.cast.find(a => a.id === id)?.name ?? null;
  const marks = data.previs_plan.cuts.flatMap(c => c.props.filter(p => p.label === label && p.visible)
    .map(p => [owner(c)(p.fromHolderId), owner(c)(p.holderId), p.z]));
  return {result, marks};
};
for (const [label, line, from, to] of [
  ['우산', '루카스가 트랑에게 우산을 준다.', '루카스', '트랑'],
  ['선물', '루카스가 트랑에게 선물을 건넨다.', '루카스', '트랑'],
  ['컵', '트랑이 컵을 놓친다.', '트랑', null],
  ['휴대폰', '트랑이 휴대전화를 바닥에 떨어뜨린다.', '트랑', null],
]) {
  const {result, marks} = staged(label, line);
  assert.equal(result.passed, true, line + result.errors);
  assert.ok(marks.some(([a, b, z]) => a === from && b === to && (to || z < .1)), line);
}
assert.ok(staged('케이크', '테이블 위에 케이크가 있다.').marks.length);
const stranger = staged('식판', '직원이 식판을 들고 지나간다.').result;
assert.equal(stranger.passed, false);
assert.match(stranger.errors.join(' '), /직원 인물 배치 누락/u);
for (const text of ['루카스가 트랑에게 도움을 준다.', '트랑이 버스를 놓친다.', '루카스가 손을 들고 웃는다.'])
  assert.deepEqual([needs(text).actions, needs(text).props], [[], []], text);
for (const place of ['과기대 학생 식당', '편의점']) {
  const data = StudioEpisodeBuilder.build({number:'8-9',title:'문',filename:'test.txt',
    paragraphs:['S#1. '+place+' / 낮', entrance].map(text => ({text}))}).data;
  assert.equal(audit(data, 30)[0].passed, true, place);
}
console.log('새 대본 자동 배치 및 지문 누락 검사 통과 (30초, 45초)');
