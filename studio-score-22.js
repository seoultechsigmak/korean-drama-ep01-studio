// Direction for the approved 2-2 script. Each entry covers one timed line or
// action. "hold" keeps the preceding composition through a change of speaker.
(() => {
  const scores = globalThis.StudioScores ??= {};
  const { panel, dorm, libraryEntrance } = globalThis.StudioSetParts;
  // The pond boardwalk is a different location from the lawn in 2-2.
  globalThis.StudioPondSet = Object.freeze([
    panel(5, -.45, 0, 10, 1.77, .06, '#936149'),
    ...Array.from({length: 9}, (_,i)=>panel(.2 + 1.2*i, .44, .06, .11, .12, .99, '#603c2d')),
    ...[.3, .59, .89].map(z=>panel(5, .44, z, 9.65, .08, .06, '#774737'))
  ]);
  const seat = (x, y, facing) => [x, y, facing, 'seated'];
  const absent = (x, y, facing) => [x, y, facing, 'standing', false];
  const chairs = (xs, y, facing) => xs.map(x => ['chair', x, y, 0, facing, .55, .52, .72, { color: '#364e6a' }]);
  const onDesk = (x, y) => [x, y, 0.87];
  const lift = (item, actor) => ({ hand: { [item]: actor }, act: { [actor]: 'reach' } });
  const give = (item, giver, receiver) => ({
    hand: { [item]: receiver }, act: { [giver]: 'reach', [receiver]: 'reach' }
  });

  scores['2-2'] = [
    {
      title: '국제교류처 강의실', setting: 'classroom',
      layout: 'Daylight through windows behind 나디아 and 트랑, seated side by side at the long shared table. Across from them sit 장홍 and 아델. The vacant chair beside 아델 faces 트랑 and belongs to latecomer 루카스. 김 선생님 stands at the whiteboard on the short right wall. Keep the door aisle clear behind that chair.',
      cast: {
        트랑: seat(5.55, 1.98, -12), 나디아: seat(4.1, 1.98, 18),
        루카스: absent(7.56, 5.75, -155), 아델: seat(4.42, 4.02, 162),
        장홍: seat(3.07, 4.02, 154), '김 선생님': [7.52, 2.55, -77]
      },
      set: [
        ['table', 4.48, 3, 0, 0, 4.42, 1.2, .78, { color: '#dcb88b' }],
        ...chairs([4.1, 5.55], 1.98, 180), ...chairs([3.07, 4.42, 5.75], 4.02, 0),
        ['board', 8.55, 2.75, 0.86, 90, 3.88, 0.11, 1.45],
        panel(8.7, 3, 0, .17, 5.84, .81, '#bb9366'),
        panel(8.64, 3, .81, .19, 5.84, .08, '#544737'),
        ...[3.18, 6.1].flatMap(x=>[
          ['window', x, .17, .92, 0, 2.77, .11, 1.61],
          panel(x, .27, 1.63, 2.8, .05, .98, '#efe9db'),
          panel(x, .27, 1.59, 2.8, .07, .04, '#aea189')
        ]),
        ['door', 7.56, 5.86, 0, 0, 1.12]
      ],
      props: {
        필통: ['case', ...onDesk(5.52, 2.58)], 연필: ['pencil', false], 휴지: ['tissue', false],
        여분연필: ['pencil', false], 지우개: ['eraser', false], 루카스필통: ['case', false],
        아델연필: ['pencil', false], 아델볼펜: ['pen', false], 트랑지우개: ['eraser', false],
        책: ['book', false], 공책: ['notebook', false], 볼펜: ['pen', false],
        나디아공책: ['notebook', ...onDesk(4.08, 2.65)], 아델공책: ['notebook', ...onDesk(4.38, 3.34)],
        장홍공책: ['notebook', ...onDesk(3.06, 3.32)]
      },
      beats: [
        // 1–9. Catch the missing pencil, then reverse the giver and recipient.
        ['wide', ['트랑', '나디아', '장홍', '아델', '김 선생님'], 'Before class, frame four seated students diagonally across the table, the empty chair in the near row and teacher by the board. Let 트랑 lower her gaze to the case.', { yaw: -31, pitch: 22, span: 8.1 }],
        ['insert', '필통', 'Follow 트랑 opening her pencil case and searching its empty pencil slot. Let her fingers pause.', { yaw: -20, pitch: 48, span: 1.18, state: { 필통: 'open' }, act: { 트랑: 'reach' }, look: { 트랑: 0 } }],
        ['two', '트랑 나디아', '트랑 lifts her eyes from the case, turns left to 나디아 and asks. Let 나디아 register her name immediately.', { yaw: -12, pitch: 17, span: 3.05 }],
        ['ots', '나디아 트랑', 'Past the edge of 트랑’s shoulder, 나디아 raises a pencil into the space between them.', { ...lift('연필', '나디아'), yaw: 54, pitch: 13 }],
        ['two', '트랑 나디아', 'Keep both hands in frame as 트랑 accepts the pencil from 나디아 and thanks her.', { ...give('연필', '나디아', '트랑'), directionKO: '나디아가 건넨 연필을 트랑이 받아 들며 고마워한다.', yaw: -12, pitch: 17 }],
        ['close', '나디아', 'A sudden cough interrupts 나디아. Her shoulders contract and she turns aside.', { yaw: 25, pitch: 10, look: { 나디아: 4 }, act: { 나디아: 'react' }, hand: { 연필: onDesk(5.2, 2.67) } }],
        ['two', '나디아 트랑', '나디아 sneezes once and looks back to 트랑. Catch 트랑 noticing and reaching down.', { yaw: -10, pitch: 16 }],
        ['hold', '트랑 나디아', '트랑 shows a tissue to 나디아 at chest level.', { ...lift('휴지', '트랑'), directionKO: '트랑이 나디아에게 휴지를 보여준다.' }],
        ['hold', '나디아 트랑', '나디아 accepts the tissue from 트랑. Let their hands separate.', give('휴지', '트랑', '나디아')],
        // 10–18. Swing attention across the table before the door interrupts.
        ['group', '장홍 나디아 트랑', 'Reveal 장홍 opposite 나디아 leaning in. 나디아 turns from 트랑 toward his voice.', { yaw: -53, pitch: 21, look: { 나디아: '장홍', 장홍: '나디아' }, hand: { 휴지: onDesk(3.68, 2.66) } }],
        ['two', '장홍 나디아', 'Hold the diagonal across the table between 장홍 and 나디아 as he asks.', { yaw: -75, pitch: 15, span: 3.5 }],
        ['hold', '나디아 장홍', '나디아 shows 장홍 another pencil, keeping it in her hand.', lift('여분연필', '나디아')],
        ['hold', '장홍 나디아', 'Keep the pencil visible through the follow-up. 장홍 looks back at 나디아.'],
        ['medium', '나디아', '나디아 lowers that pencil onto her notebook and shows an eraser to 장홍.', { yaw: -32, pitch: 16, hand: { 여분연필: onDesk(4.1, 2.64), 지우개: '나디아' }, act: { 나디아: 'reach' }, look: { 나디아: '장홍' } }],
        ['wide', ['루카스', '김 선생님', '아델', '트랑'], 'At the interruption, reveal 루카스 hurrying in through the door. The teacher turns from the board. Keep his path to the vacant chair clear.', { yaw: -54, pitch: 20, span: 7.6, move: { 루카스: [6.95, 4.48, 163, 'standing', true] }, act: { 루카스: 'walk' }, look: { '김 선생님': '루카스', 트랑: '루카스', 아델: '루카스', 나디아: '루카스', 장홍: '루카스' }, hand: { 지우개: onDesk(4.39, 2.68) } }],
        ['two', ['김 선생님', '루카스'], 'Frame the teacher calling out and 루카스 stopping mid-stride in the same plane.', { yaw: -78, pitch: 8, span: 3.8 }],
        ['medium', '루카스', 'Still standing in the aisle, 루카스 lowers his head briefly toward the teacher.', { yaw: -157, pitch: 8, look: { 루카스: '김 선생님' } }],
        ['group', '루카스 아델 트랑', '루카스 glances around, steps to the empty chair beside 아델 and sits facing 트랑.', { yaw: -124, pitch: 20, span: 5.4, move: { 루카스: seat(5.75, 4.02, 180) }, act: { 루카스: 'walk' }, look: { 아델: '루카스', 트랑: '루카스' } }],
        // 19–28. Keep the whisper quiet until the first outburst.
        ['medium', ['김 선생님'], '김 선생님 turns toward the whiteboard and raises a hand to begin writing.', { yaw: -35, move: { '김 선생님': [7.93, 2.55] }, look: { '김 선생님': 89, 아델: '김 선생님', 장홍: '김 선생님', 나디아: '김 선생님', 트랑: '김 선생님' }, act: { '김 선생님': 'reach' } }],
        ['insert', '루카스필통', 'Below the teacher’s eyeline, 루카스 rifles through his own case at the near edge of the table.', { yaw: 156, pitch: 51, span: 1.24, state: { 루카스필통: 'open' }, hand: { 루카스필통: onDesk(6.12, 3.39) }, act: { 루카스: 'reach' } }],
        ['two', '루카스 아델', '루카스 leans cautiously toward his seated neighbor 아델. Keep the case below their faces.', { yaw: -168, pitch: 17 }],
        ['hold', '루카스 아델', '루카스 whispers. 아델 turns only enough to hear.'],
        ['medium', '아델', 'Let 아델 raise a pencil just above desk level in his direction.', { ...lift('아델연필', '아델'), yaw: 146, pitch: 17, look: { 아델: '루카스' } }],
        ['two', '루카스 아델', 'Keep 루카스 and the waiting 아델 together as he adds another request.', { yaw: -168, pitch: 17 }],
        ['hold', '아델 루카스', '아델 shows a ballpoint alongside the pencil.', lift('아델볼펜', '아델')],
        ['hold', '아델 루카스', 'In one continuous movement 아델 hands both writing tools to 루카스.', { act: { 아델: 'reach', 루카스: 'reach' }, hand: { 아델연필: '루카스', 아델볼펜: '루카스' } }],
        ['ots', '아델 루카스', 'Look past 루카스 to catch 아델’s patience running out as his next request lands. He puts the tools down.', { yaw: 119, pitch: 13, act: { 루카스: 'idle' }, hand: { 아델연필: onDesk(5.66, 3.38), 아델볼펜: onDesk(5.42, 3.42) } }],
        ['close', '아델', 'Hold on 아델 as she answers sharply, irritation visible in her eyes.', { yaw: 148, pitch: 11, look: { 아델: '루카스' }, act: { 아델: 'react' } }],
        // 29–42. A new partner, then the teacher adopts the whisper.
        ['group', '루카스 트랑 아델', '루카스 turns away from 아델 to 트랑 directly across the tabletop.', { yaw: 68, pitch: 20, look: { 루카스: '트랑', 트랑: '루카스', 아델: '김 선생님' } }],
        ['two', '루카스 트랑', 'Across the table, 루카스 asks 트랑. Keep space for her hand.', { yaw: 68, pitch: 14, span: 3.65 }],
        ['hold', '트랑 루카스', '트랑 brings out her own eraser and extends it halfway across the table.', lift('트랑지우개', '트랑')],
        ['hold', '루카스 트랑', '루카스 takes the eraser and briefly meets her eyes.', give('트랑지우개', '트랑', '루카스')],
        ['close', ['김 선생님'], 'The teacher turns from the board, sees 루카스 and slowly shakes her head.', { yaw: -67, look: { '김 선생님': '루카스' }, act: { '김 선생님': 'shake' }, hand: { 트랑지우개: onDesk(5.98, 3.47) } }],
        ['two', ['김 선생님', '루카스'], 'Hold standing teacher and seated student at different heights. The teacher lowers her voice to a whisper, catching his eye.', { yaw: -134, pitch: 12, span: 4.05 }],
        ['medium', '루카스', 'Still seated, 루카스 takes out his textbook and lifts it for the teacher to see.', { ...lift('책', '루카스'), yaw: 142, pitch: 14, look: { 루카스: '김 선생님' } }],
        ['two', ['김 선생님', '루카스'], 'Rejoin their matched eyelines as the teacher asks about the notebook. Keep his textbook visible.', { yaw: -134, pitch: 12, span: 4.05 }],
        ['hold', ['루카스', '김 선생님'], '루카스 sets down the textbook. Leave his empty hands visible.', { hand: { 책: onDesk(5.2, 3.23) } }],
        ['close', '루카스', '루카스 scratches his head and smiles sheepishly. Hold the small hesitation.', { yaw: 144, pitch: 11, act: { 루카스: 'gesture' } }],
        ['medium', '루카스', 'His gaze leaves the teacher and moves straight across to 트랑.', { yaw: 163, pitch: 13, look: { 루카스: '트랑' } }],
        ['two', '루카스 트랑', 'Return to the established cross-table angle. Catch 트랑 looking up at her name.', { yaw: 68, pitch: 14, span: 3.65 }],
        ['hold', '트랑 루카스', '트랑 shows her notebook, then extends it toward the center.', lift('공책', '트랑')],
        ['hold', '루카스 트랑', '루카스 accepts the notebook from 트랑 with both hands.', give('공책', '트랑', '루카스')],
        // 43–52. A broken tip motivates the final change of eyeline.
        ['medium', '루카스', '루카스 lays the borrowed notebook flat and begins writing with the borrowed pencil.', { yaw: 143, pitch: 27, span: 2.35, hand: { 공책: onDesk(5.72, 3.3), 아델연필: '루카스' }, act: { 루카스: 'reach' }, look: { 루카스: 180 } }],
        ['insert', '아델연필', 'Pressure bends the pencil against the notebook. Its graphite tip snaps and the stroke ends.', { yaw: 158, pitch: 56, span: 0.92, hand: { 아델연필: [5.75, 3.31, .943] }, state: { 아델연필: 'broken' } }],
        ['group', '루카스 나디아 트랑', 'Trace his new diagonal glance past 트랑 to 나디아 at the window side.', { yaw: 112, pitch: 19, span: 4.65, look: { 루카스: '나디아', 나디아: '루카스' } }],
        ['two', '루카스 나디아', 'Keep 루카스 and 나디아 on the new diagonal across the table as he asks.', { yaw: 131, pitch: 17, span: 4.1 }],
        ['medium', '나디아', '나디아 picks up the spare pencil from her notebook and shows it.', { ...lift('여분연필', '나디아'), yaw: 31, pitch: 16, look: { 나디아: '루카스' } }],
        ['two', '나디아 루카스', '나디아 starts to offer the pencil across the table but retains it.', { yaw: 131, pitch: 17, span: 4.1, act: { 나디아: 'reach' } }],
        ['hold', '루카스 나디아', 'Pause her outstretched hand as 루카스 asks about a pen.'],
        ['hold', '나디아 루카스', '나디아 draws back the pencil and shows a ballpoint pen instead.', { hand: { 여분연필: onDesk(4.08, 2.64), 볼펜: '나디아' }, act: { 나디아: 'reach' } }],
        ['hold', '루카스 나디아', '루카스 indicates the pen and reaches for it.', { act: { 루카스: 'reach' } }],
        ['two', '루카스 나디아', '나디아 passes the pen into his hand. 루카스 lowers it to the borrowed notebook and resumes writing.', { ...give('볼펜', '나디아', '루카스'), yaw: 123, pitch: 23, span: 3.95 }]
      ]
    },
    {
      title: '잔디밭', setting: 'lawn',
      layout: 'Open campus lawn with a dark russet sculpture at the tree line. Keep the grassy foreground free of railings and water. 준영 and 루카스 sit on the grass to the right. A path on the right admits the delivery scooter. The three friends arrive from screen left. After they settle, 트랑 is adjacent to 준영, 나디아 beside 트랑, 아델 across from 준영. Keep the shared food centered low.',
      cast: {
        트랑: [1.17, 2.4, 73], 나디아: [0.34, 3.54, 74], 아델: [2.17, 4.6, 72],
        루카스: [6.65, 2.86, -52, 'ground'], 준영: [5.44, 2.29, 30, 'ground'],
        배달원: absent(9.84, 1.46, -60)
      },
      set: [],
      props: {
        오토바이: ['scooter', false], 자장면: ['meal', false], 탕수육: ['meal', false],
        준영가방: ['bag', 4.99, 1.8, 0], 트랑가방: ['bag', '트랑', null, null, { holderHeight: 0.68 }],
        젓가락: ['chopsticks', false, null, null, { container: '준영가방' }],
        나무젓가락: ['chopsticks', false, null, null, { container: '준영가방' }],
        숟가락: ['spoon', false, null, null, { container: '준영가방' }],
        생수병: ['bottle', false], 휴지: ['tissue', false, null, null, { container: '트랑가방' }]
      },
      beats: [
        // 1–13. Looks travel from the arriving scooter to the two friends.
        ['wide', '아델 트랑 나디아', 'Track the three friends crossing the lawn edge after class. Leave open ground ahead of them.', { yaw: 3, pitch: 10, span: 5.2, targetZ: 0.88, move: { 트랑: [2.56, 2.6, 83], 나디아: [1.73, 3.68, 80], 아델: [3.56, 4.74, 72] }, act: { 트랑: 'walk', 아델: 'walk', 나디아: 'walk' } }],
        ['wide', '트랑 나디아 아델 배달원', 'The three stop at the sight of a delivery scooter entering along the right-hand path. Let their gaze lead across frame.', { yaw: 4, pitch: 16, span: 10.9, move: { 배달원: [8.54, 1.88, -70, 'standing', true] }, hand: { 오토바이: [8.54, 1.91, 0] }, look: { 트랑: '배달원', 아델: '배달원', 나디아: '배달원' } }],
        ['group', '준영 루카스 배달원', 'Reveal 준영 and 루카스 seated on the grass as the scooter stops beside them. Keep both faces visible.', { yaw: -19, pitch: 17, span: 5.6, move: { 배달원: [7.68, 2.32, -88] }, hand: { 오토바이: [7.98, 2.17, 0] }, look: { 준영: '배달원', 루카스: '배달원' } }],
        ['medium', '아델', '아델 recognizes 준영 first. A brightening expression follows her gaze to the right.', { yaw: 133, pitch: 8, look: { 아델: '준영' } }],
        ['two', '나디아 아델', '나디아 notices 루카스 next to him. Hold both women facing the same side, reacting differently.', { yaw: 130, pitch: 10, look: { 나디아: '루카스', 아델: '준영' } }],
        ['wide', '나디아 트랑 아델 준영 루카스', 'Bring the groups together. 아델 leads along the near edge while 트랑 and 나디아 approach on the left.', { yaw: 2, pitch: 18, span: 7.35, move: { 아델: [4.43, 4.88, 120], 트랑: [3.54, 2.59, 92], 나디아: [3.09, 3.87, 95] }, act: { 트랑: 'walk', 나디아: 'walk', 아델: 'walk' } }],
        ['two', '아델 준영', '아델 steps closer, greeting 준영. His attention shifts up to her.', { yaw: -49, pitch: 12, span: 4.8, move: { 아델: [5.46, 4.97, 178] }, act: { 아델: 'walk' } }],
        ['medium', '준영', '준영 greets 아델 from the grass. Let his eyes discover the other two.', { yaw: -9, pitch: 18, look: { 준영: '트랑' } }],
        ['group', '준영 트랑 나디아', 'Follow his greeting to 트랑 and 나디아 together. Both meet his gaze.', { yaw: -12, pitch: 15, span: 4.75, look: { 준영: '나디아', 트랑: '준영', 나디아: '준영' } }],
        ['group', '준영 루카스 배달원', 'The courier hands over the noodle and pork dishes. 준영 and 루카스 arrange them together on the grass.', { yaw: 14, pitch: 27, span: 5.1, hand: { 자장면: [5.24, 3.19, 0], 탕수육: [5.85, 3.51, 0] }, act: { 준영: 'reach', 루카스: 'reach', 배달원: 'reach' }, look: { 준영: 2, 루카스: -54 } }],
        ['medium', '준영', '준영 pantomimes eating, then opens one hand toward the dishes to invite everyone.', { yaw: -24, pitch: 14, span: 2.35, move: { 배달원: [9.81, 1.23, 119, 'standing', false] }, hand: { 오토바이: false }, act: { 준영: 'gesture' }, look: { 준영: '아델' } }],
        ['medium', '아델', 'Catch 아델 smiling broadly as she accepts.', { yaw: -152, pitch: 6, look: { 아델: '준영' } }],
        ['wide', '트랑 나디아 아델 준영 루카스', 'The three close the remaining gap and settle on the grass in an open circle around the food.', { yaw: -8, pitch: 28, span: 6.1, move: { 트랑: [4.18, 2.71, 59, 'ground'], 나디아: [3.99, 4.02, 123, 'ground'], 아델: [6.22, 4.4, -144, 'ground'] }, hand: { 트랑가방: [3.65, 2.32, 0] } }],
        // 14–26. Allow the language exchange and the failed grip to play.
        ['two', '트랑 준영', '트랑 turns to 준영 beside her and searches for the utensil word. Keep both faces in view.', { yaw: -9, pitch: 18, span: 3.04 }],
        ['hold', '준영 트랑', '준영 gives the Korean term slowly. 트랑 listens all the way through.'],
        ['medium', '트랑', '트랑 tries the word, pauses and repeats the request. Preserve her tentative rhythm.', { yaw: 39, pitch: 13, look: { 트랑: '준영' } }],
        ['two', '준영 트랑', '준영 nods toward the bag beside him, keeping 트랑 in view.', { yaw: -9, pitch: 18, span: 3.04, act: { 준영: 'gesture' } }],
        ['group', '준영 트랑 루카스', '준영 draws spare pairs of wooden chopsticks from his bag and passes them around the circle.', { yaw: -11, pitch: 27, span: 4.65, hand: { 젓가락: '루카스', 나무젓가락: '트랑' }, act: { 준영: 'reach', 트랑: 'reach', 루카스: 'reach' }, look: { 준영: '루카스', 루카스: '준영' } }],
        ['wide', '준영 루카스 트랑 나디아 아델', 'All five share the noodles and sweet-and-sour pork. Keep the dishes between their reaching hands.', { yaw: 3, pitch: 29, span: 5.3, act: { 준영: 'reach', 트랑: 'reach', 아델: 'reach', 나디아: 'reach', 루카스: 'reach' }, look: { 트랑: 58, 준영: 0, 루카스: -58, 아델: -142, 나디아: 120 } }],
        ['two', '아델 나디아', 'Across the dishes, 아델 enjoys her first bite while 나디아 reacts beside her.', { yaw: -175, pitch: 18, span: 3.66, look: { 아델: '준영', 나디아: '아델' } }],
        ['hold', '나디아 아델', '나디아 lifts a thumb into the same frame.', { act: { 나디아: 'gesture' }, look: { 나디아: '준영' } }],
        ['medium', '루카스', 'Contrast 루카스 struggling to grip noodles with his chopsticks. Let the sticks slip and his shoulders fall with a sigh.', { yaw: -64, pitch: 19, span: 2.14, look: { 루카스: -65 }, act: { 루카스: 'reach' } }],
        ['two', '루카스 준영', '루카스 turns his failed grip toward 준영 and asks for a fork. Keep the sticks in view.', { yaw: 7, pitch: 16, span: 3.1 }],
        ['hold', '준영 루카스', '준영 shakes his head while 루카스 waits.', { act: { 준영: 'shake' } }],
        ['hold', '준영 루카스', '준영 offers a spoon across the gap. 루카스 puts the chopsticks down.', { hand: { 젓가락: [6.27, 3.24, 0.02], 숟가락: '준영' }, act: { 준영: 'reach' } }],
        ['hold', '루카스 준영', '루카스 accepts the spoon, visibly relieved.', give('숟가락', '준영', '루카스')],
        // 27–37. One reaction redirects the group to the next request.
        ['group', '아델 나디아 준영', '아델 jolts up from the grass after a bite of hot pork. Leave headroom for her sudden rise.', { yaw: -111, pitch: 17, span: 5.05, move: { 아델: [6.26, 4.56, -155, 'standing'] }, look: { 나디아: '아델', 준영: '아델' }, act: { 아델: 'react' } }],
        ['medium', '아델', '아델 fans her mouth and looks urgently down toward 준영.', { yaw: -132, pitch: 6, act: { 아델: 'gesture' }, look: { 아델: '준영' } }],
        ['two', '준영 아델', '준영 raises a water bottle toward 아델. Include the height difference and her waiting hand.', { yaw: -65, pitch: 16, span: 4.3, ...lift('생수병', '준영') }],
        ['hold', '아델 준영', '아델 reaches down and takes the bottle from 준영.', give('생수병', '준영', '아델')],
        ['close', '나디아', 'Find sauce around 나디아’s lips as her gaze searches for tissues.', { yaw: 142, pitch: 11, look: { 나디아: 121 }, hand: { 생수병: [6.18, 4.34, 0] } }],
        ['two', '나디아 준영', '나디아 looks across the food to 준영, waiting for help.', { yaw: 40, pitch: 16, span: 3.75 }],
        ['hold', '준영 나디아', '준영 shakes his head. Keep 나디아’s immediate reaction in frame.', { act: { 준영: 'shake' } }],
        ['two', '나디아 트랑', '나디아 redirects her question to 트랑 beside her, turning away from 준영.', { yaw: 75, pitch: 19, span: 3 }],
        ['hold', '트랑 나디아', '트랑 shows tissues at her open bag.', { ...lift('휴지', '트랑'), directionKO: '트랑이 나디아에게 휴지를 보여준다.' }],
        ['hold', '트랑 나디아', '트랑 draws one tissue from the bag and passes it to 나디아.', give('휴지', '트랑', '나디아')],
        ['medium', '나디아', '나디아 wipes the sauce from her lips while thanking 트랑.', { yaw: 151, pitch: 12, look: { 나디아: '트랑' }, act: { 나디아: 'gesture' } }]
      ]
    },
    {
      title: '올리브영', setting: 'store',
      layout: 'Bright cosmetics store with two parallel rows of white shelves on a pale grey floor. The tester mirror and lipstick stand are on the left. The eye pencils are one display to the right. A clear aisle connects both displays to the register at far right. The clerk is the single employee.',
      cast: { 트랑: [1.34, 4.01, 119], 아델: [2.87, 2.32, 146], 나디아: [4.69, 3.1, -110], 점원: [4.96, 2.05, -87] },
      set: [
        // The tester ledge faces the sales aisle. Both display rows end at
        // x=5.82, leaving a clear cross aisle to the checkout at x=7.92.
        ['counter', 3.36, 1.26, 0, 0, 4.92, .76, .82, { color: '#e0e3e4' }],
        ['mirror', 3.31, 1.44, 1.14, -18, .71, .09, .87],
        ['shelf', 3.36, .31, 0, 0, 4.92, .48, 2.15, { color: '#fafbf9' }],
        ['shelf', 3.36, 5.35, 0, 180, 4.92, .48, 1.5, { color: '#fafbf9' }],
        ['counter', 7.92, 2.03, 0, 0, 3.16, .76, .84, { color: '#e0e3e4' }]
      ],
      props: {
        립스틱: ['lipstick', 2.78, 1.52, 0.91], 스펀지: ['sponge', 4.07, 1.5, 0.91],
        아이펜슬: ['pencil', 5.38, 1.48, 0.91], 나디아가방: ['bag', '나디아', null, null, { holderHeight: 0.68 }], 트랑가방: ['bag', '트랑', null, null, { holderHeight: .86, attachPoint:'right shoulder',forwardOffset:.14 }],
        지갑: ['wallet', false, null, null, { container: '트랑가방', height: .06 }], 현금: ['cash', false, null, null, { container: '지갑' }]
      },
      beats: [
        // 1–11. Mirror, reaction and intervention in the same aisle.
        ['wide', '트랑 아델 나디아', 'Frame the three browsing at the testers, with 아델 beside the mirror and 나디아 to the right.', { yaw: -36, pitch: 16, span: 6.4 }],
        ['medium', '아델', '아델 takes the sample lipstick from the stand and applies it while facing the mirror.', { ...lift('립스틱', '아델'), yaw: 85, pitch: 10, look: { 아델: 154 } }],
        ['close', '아델', 'Take the mirror’s point of view. 아델 studies the result and frowns at the saturated color.', { yaw: 161, pitch: 5, act: { 아델: 'react' } }],
        ['hold', '아델', 'Stay with the frown as 아델 judges the shade.'],
        ['two', '아델 나디아', '아델 lowers the tester, turns from her reflection and appeals to 나디아 for help.', { yaw: -9, pitch: 8, hand: { 립스틱: [2.78, 1.52, 0.91] } }],
        ['hold', '나디아 아델', '나디아 shakes her head while 아델 waits with her lips pressed together.', { act: { 나디아: 'shake' } }],
        ['group', '점원 아델 나디아', 'Widen for the clerk approaching from the right. 나디아 makes room for the clerk beside the mirror.', { yaw: -31, pitch: 16, span: 5.41, move: { 점원: [4.08, 2.25, -74], 나디아: [5.09, 3.48, -126] }, act: { 점원: 'walk', 나디아: 'walk' }, look: { 아델: '점원' } }],
        ['two', '점원 아델', 'The clerk notices 아델’s lipstick and indicates the makeup-removal sponge.', { yaw: -21, pitch: 12, span: 2.98, act: { 점원: 'gesture' } }],
        ['hold', '점원 아델', 'The clerk picks up a clean sponge from the display and offers it to 아델.', lift('스펀지', '점원')],
        ['hold', '아델 점원', '아델 accepts it and thanks the clerk.', give('스펀지', '점원', '아델')],
        ['close', '아델', '아델 turns back to the mirror and wipes the red from her lips with the sponge.', { yaw: 151, pitch: 8, look: { 아델: 154 }, act: { 아델: 'gesture' } }],
        // 12–17. Her companion picks up the exchange and leads the move.
        ['group', '나디아 점원 아델', 'Shift attention to 나디아 as she turns away from the display to address the clerk.', { yaw: 5, pitch: 13, look: { 나디아: '점원', 점원: '나디아' }, hand: { 스펀지: false } }],
        ['two', '나디아 점원', 'Keep 나디아 and the attentive clerk together for the question.', { yaw: -22, pitch: 11, span: 3.12 }],
        ['group', '점원 나디아', 'The clerk points to the eye pencils one display to the right. 나디아 follows the direction of the hand.', { yaw: -15, pitch: 18, span: 4.45, act: { 점원: 'point' }, look: { 점원: 116, 나디아: 165 } }],
        ['medium', '나디아', '나디아 steps up to the display, selects one eye pencil and breaks into a broad smile.', { yaw: 74, pitch: 9, span: 3.48, move: { 나디아: [5.44, 2.36, 108] }, ...lift('아이펜슬', '나디아') }],
        ['close', '나디아', 'Catch the choice and the delighted smile together as she turns back to her friends.', { yaw: -62, pitch: 5, look: { 나디아: '아델' } }],
        ['wide', '트랑 아델 나디아', 'Follow all three carrying their choices along the aisle to the register. Settle with 나디아 between 아델 and 트랑.', { yaw: -8, pitch: 17, span: 10.85, move: { 아델: [6.17, 3.27, 111], 나디아: [7.49, 2.98, -167], 트랑: [8.77, 4.19, -119], 점원: [4.09, 1.95, 157] }, act: { 트랑: 'walk', 나디아: 'walk', 아델: 'walk' } }],
        // 18–28. The missing wallet is never shown. Only 트랑 finds one.
        ['insert', '나디아가방', 'At the register 나디아 opens her bag and searches through its contents for her wallet.', { yaw: 152, pitch: 48, span: 1.38, hand: { 나디아가방: [7.45, 2.17, 0.93], 아이펜슬: [7.08, 2.19, 0.93] }, act: { 나디아: 'reach' } }],
        ['close', '나디아', '나디아 stops searching. Her eyes lift from the bag, suddenly worried.', { yaw: -148, pitch: 6, act: { 나디아: 'react' }, look: { 나디아: -151 } }],
        ['two', '아델 나디아', '아델 notices the change and leans in with two questions. Leave the open bag below their eyes.', { yaw: -177, pitch: 11, span: 3.23 }],
        ['hold', '나디아 아델', '나디아 answers anxiously, her hands still empty.'],
        ['group', '트랑 아델 나디아', 'Hold both friends reacting on opposite sides of 나디아. Their eyes go from the bag to her face.', { yaw: 174, pitch: 11, span: 4.62, look: { 트랑: '나디아', 아델: '나디아' }, act: { 트랑: 'react', 아델: 'react' } }],
        ['hold', '나디아 아델 트랑', '나디아 directs her question to both friends, glancing from one to the other.', { look: { 나디아: '트랑' } }],
        ['hold', '아델 나디아', '아델 answers first from one side, shaking her head.', { act: { 아델: 'shake' } }],
        ['hold', '트랑 나디아', '트랑 answers from the opposite side. Let 나디아 turn toward her.'],
        ['medium', '트랑', 'Keeping the bag strap over her right shoulder, 트랑 brings out her wallet with her left hand. Keep the wrist and wallet together in frame.', { yaw: -137, pitch: 16, ...lift('지갑', '트랑'), hands:{지갑:'left'}, look: { 트랑: -149 } }],
        ['two', '트랑 나디아', 'Holding the wallet steady in her left hand, 트랑 takes cash out with her right hand and offers to cover the purchase. Show 나디아 absorbing the offer.', { yaw: 174, pitch: 10, span: 3.2, ...lift('현금', '트랑'), hands:{현금:'right'} }],
        ['hold', '나디아 트랑', '나디아’s worry softens into gratitude. Hold their shared look.']
      ]
    },
    {
      title: '학교 주변 거리', setting: 'rain',
      layout: 'Street leading back to the dorm after shopping. 트랑 stays to the left of 아델, 나디아 to her right. Each carries one shopping bag. The rain begins on their way back. Preserve the forward direction of travel.',
      cast: { 트랑: [2.01, 1.45, 31], 아델: [3.39, 1.27, 31], 나디아: [4.77, 1.18, 31] },
      set: [],
      props: { 트랑쇼핑백: ['shopping', '트랑', null, null, { holderHeight: 0.66 }], 아델쇼핑백: ['shopping', '아델', null, null, { holderHeight: 0.66 }], 나디아쇼핑백: ['shopping', '나디아', null, null, { holderHeight: 0.66 }] },
      beats: [
        ['wide', '트랑 아델 나디아', 'The three walk toward the dorm, shopping bags swinging at their sides. Establish the street before the first drops.', { rain: false, yaw: -12, pitch: 9, span: 6.27, move: { 트랑: [2.95, 2.78], 아델: [4.33, 2.61], 나디아: [5.71, 2.52] } }],
        ['group', '트랑 아델 나디아', 'First drops of rain. They halt as 아델 looks up and the others follow her gaze.', { yaw: -6, pitch: 1, span: 4.85, look: { 트랑: 17, 아델: 8, 나디아: -20 }, act: { 아델: 'react' } }],
        ['two', '아델 트랑', '아델 turns left to ask 트랑 about an umbrella.', { yaw: 13, pitch: 6, span: 3.14 }],
        ['hold', '트랑 아델', '트랑 shakes her head, still holding her shopping bag.', { act: { 트랑: 'shake' } }],
        ['group', '아델 나디아 트랑', 'Follow 아델’s turn to 나디아 on the other side. Keep 트랑 listening at frame left.', { yaw: -9, pitch: 7, span: 4.53, look: { 아델: '나디아', 나디아: '아델', 트랑: '아델' } }],
        ['hold', '나디아 아델', '나디아 shakes her head too. Catch 아델’s sinking expression.', { act: { 나디아: 'shake' } }],
        ['medium', '아델', '아델 watches the rain and lets out a sigh. Let her shoulders drop.', { yaw: 19, pitch: 1, look: { 아델: 12 } }],
        ['group', '트랑 아델 나디아', '트랑 points out the shopping bags in their hands. Hold all three bags below the faces as the others look down.', { yaw: -8, pitch: 11, span: 4.81, look: { 트랑: '아델', 아델: '트랑', 나디아: '트랑' }, act: { 트랑: 'point' } }],
        ['hold', '트랑 아델 나디아', '트랑 demonstrates lifting her shopping bag over her head, then gives the signal.', { act: { 트랑: 'reach' }, state: { 트랑쇼핑백: 'overhead' }, look: { 트랑: 34 } }],
        ['wide', '트랑 아델 나디아', '아델 and 나디아 follow her example. All three run through the rain with bags held overhead in the original direction.', { yaw: -18, pitch: 11, span: 7.85, move: { 트랑: [4.49, 5.05, 34], 아델: [5.87, 4.88, 34], 나디아: [7.25, 4.79, 34] }, state: { 아델쇼핑백: 'overhead', 나디아쇼핑백: 'overhead' } }]
      ]
    },
    {
      title: '도서관 앞', setting: 'rain',
      layout: 'Rain at dusk outside the library with white-framed sliding doors, green glass and planters on both sides. 시우 stops just beyond the doors. 트랑 comes from behind, in a changed outfit with her bag. Establish her on screen left, 시우 on the right, then keep them side by side beneath one large umbrella.',
      cast: {
        트랑: absent(4.62, 0.65, -16), 시우: [5.39, 0.75, 12],
        행인1: absent(1.55, 5.54, 91), 행인2: absent(9.24, 1.51, -87)
      },
      set: libraryEntrance,
      props: {
        우산: ['umbrella', false, null, null, { forwardOffset: 0.14, holderHeight: 1.27, container: '가방' }],
        가방: ['bag', false, null, null, { attachPoint: 'back' }]
      },
      beats: [
        ['wide', '시우', 'Open on the rain at the entrance. 시우 emerges from the library with his belongings and slows at the edge of shelter.', { yaw: -26, pitch: 11, span: 6.05, move: { 시우: [5.66, 2.53, 9] } }],
        ['medium', '시우', '시우 takes in the downpour and sighs. Keep space behind his left shoulder.', { yaw: -23, pitch: 4, span: 2.52, look: { 시우: 19 } }],
        ['two', '트랑 시우', 'Reveal 트랑 approaching from behind him with her bag and a change of clothes. He has yet to see her.', { yaw: -19, pitch: 9, span: 4.35, move: { 트랑: [4.36, 2.15, 67, 'standing', true] }, hand: { 가방: '트랑' }, act: { 트랑: 'walk' }, look: { 시우: 19 } }],
        ['hold', '트랑 시우', '트랑 greets him. Let 시우 turn at the sound of his name.'],
        ['medium', '시우', '시우 returns the greeting, then tips his chin up to the rain.', { yaw: -45, pitch: 0, look: { 시우: -18 } }],
        ['two', '트랑 시우', '트랑 searches his face as she asks about an umbrella. He turns back toward her.', { yaw: -5, pitch: 5, span: 3.18 }],
        ['hold', '시우 트랑', '시우 answers softly, with a slight shake of his head.', { act: { 시우: 'shake' } }],
        ['hold', '시우 트랑', '시우 returns the question. Stay with 트랑’s anticipation in the same frame.'],
        ['close', '트랑', '트랑 meets his gaze and replies with quiet certainty.', { yaw: 41, pitch: 4, look: { 트랑: '시우' } }],
        ['two', '트랑 시우', 'Keep the top of the frame clear. 트랑 draws one large umbrella from her bag and opens it above both heads. Hold her shy smile and his response together.', { yaw: -9, pitch: 4, span: 4.51, targetZ: 1.49, move: { 트랑: [4.67, 2.74, 33] }, look: { 시우: '트랑' }, hand: { 우산: '트랑' }, state: { 우산: 'open' }, act: { 트랑: 'reach' } }],
        ['wide', '트랑 시우', 'Under the single canopy they take their first steps together, shoulders nearly touching. Match their stride.', { yaw: -17, pitch: 5, span: 5.78, targetZ: 1.31, move: { 트랑: [5.04, 3.62, 23], 시우: [5.91, 3.26, 23] } }],
        ['wide', '트랑 시우', 'Widen to show faster pedestrians crossing the wet street at different depths. Keep a gap around the couple’s faces.', { yaw: -9, pitch: 4, span: 8.14, targetZ: 1.1, move: { 트랑: [5.31, 4.26, 23], 시우: [6.18, 3.9, 23], 행인1: [3.73, 5.53, 91, 'standing', true], 행인2: [6.95, 1.51, -87, 'standing', true] } }],
        ['two', '트랑 시우', 'Move in on their shared shelter. The crowd passes quickly behind them while their small, synchronized steps and glances linger.', { yaw: 7, pitch: 4, span: 4.16, targetZ: 1.56, move: { 트랑: [5.62, 4.97, 23], 시우: [6.49, 4.61, 23], 행인1: [3.97, 5.53, 91, 'standing', false], 행인2: [4.21, 1.51, -87] } }]
      ]
    },
    {
      title: '에필로그', setting: 'room-night',
      layout: 'At night in the dorm, 트랑 sits at her desk, wet hair wrapped in a towel and wearing a shower robe. Her smartphone on the desk faces her in selfie mode. After the setup, keep its fixed lens as her direct eyeline, with her open bag within reach.',
      cast: { 트랑: seat(4.02, 3.53, -90) },
      set: dorm.map(part=>{
        if (part[0] !== 'chair' || part[1] >= 5) return part;
        const seatAtDesk = part.slice();
        seatAtDesk[2] = 3.53;
        return seatAtDesk;
      }),
      props: {
        스마트폰: ['phone', 2.94, 3.53, .91, { facing: 90, upright: true }],
        가방: ['bag', ...onDesk(3.45, 3.07)],
        공책: ['notebook', false, null, null, { container: '가방' }],
        필통: ['case', false, null, null, { container: '가방' }],
        지갑: ['wallet', false, null, null, { container: '가방' }]
      },
      beats: [
        ['medium', '트랑', 'From beside the desk, see seated 트랑 switch her phone to selfie mode.', { yaw: -38, pitch: 19, span: 2.95, act: { 트랑: 'reach' } }],
        ['medium', '트랑', 'Take the fixed phone view. Include the towel wrapped around her wet hair, robe and desk edge.', { yaw: -90, lockYaw: true, pitch: 2, fov: 88, span: 2.08, targetZ: 1.12, hand: { 스마트폰: false } }],
        ['hold', '트랑', '트랑 waves directly to the lens.', { act: { 트랑: 'wave' } }],
        ['hold', '트랑', 'She greets her viewers with warm eye contact.'],
        ['hold', '트랑', 'She introduces the bag segment, tipping her gaze toward the desk.'],
        ['hold', '트랑', '트랑 opens the bag and starts unpacking one object at a time.', { act: { 트랑: 'reach' }, look: { 트랑: -117 }, state: { 가방: 'open' } }],
        ['hold', '트랑', 'She indicates the open bag in the corner of frame and looks back into the lens.', { act: { 트랑: 'point' }, look: { 트랑: -90 } }],
        ['hold', '트랑', 'She takes out her notebook and presents it below her chin.', lift('공책', '트랑')],
        ['hold', '트랑', 'She sets down the notebook and shows her pencil case in the same spot.', { hand: { 공책: onDesk(3.19, 4.26), 필통: '트랑' } }],
        ['hold', '트랑', 'She lowers the pencil case and lifts her wallet into view.', { hand: { 필통: onDesk(3.44, 4.09), 지갑: '트랑' } }],
        ['hold', '트랑', 'She sets down the wallet and feels inside the bag. Pause at the empty space where the umbrella would be.', { hand: { 지갑: onDesk(3.28, 3.82) }, act: { 트랑: 'reach' }, look: { 트랑: -122 } }],
        ['hold', '트랑', 'She looks straight into the phone again and gives one playful wink.', { look: { 트랑: -90 }, act: { 트랑: 'wink' } }],
        ['hold', '트랑', 'Keep the lens fixed on her farewell and small smile.'],
        ['hold', '트랑', 'Her finger reaches for Stop. Keep the selfie framing for the final reaction.', { act: { 트랑: 'reach' }, blackout: true }]
      ]
    }
  ];
})();
