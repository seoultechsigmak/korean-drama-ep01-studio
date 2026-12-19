// Director's notes for 이건 뭐예요? The numbered beats follow the source paragraphs.
// One camera can cover several consecutive events. All furniture stays on the same marks.
(() => {
  'use strict';
  const T = '트랑', N = '나디아', A = '아델', L = '루카스', J = '장홍',
    K = '김 선생님', W = '직원', S = '시우', Y = '준영';
  const seat = (x, y, a = 0) => [x, y, a, 'seated'];
  const hidden = (x, y, a) => [x, y, a, 'standing', false];
  const enter = (x, y, a) => [x, y, a, 'standing', true];
  const oak = '#dbb98a', cream = '#f6f1e4';
  const chair = (x, y, a = 0, color = cream) => ['chair', x, y, 0, a + 180, .55, .52, .72, { color }];
  const atTable = (x, y) => ['table', x, y, 0, 0, 1.55, .85, .78, { color: oak }];
  const panel = (x, y, z, w, d, h, color, cutaway = true) => ['panel', x, y, z, 0, w, d, h, { color, cutaway }];

  // One physical room, viewed from the entrance toward the balcony. The same
  // wall furniture is used at night in 2-2. Only the desk chair is pulled up.
  const dorm = [
    ['window', 5, .12, .04, 0, 1.87, .12, 2.24],
    ...[-1, 1].flatMap(side => [
      panel(5 + side * 1.06, .24, .05, .26, .13, 2.39, '#a99986'),
      panel(5 + side * 1.68, .24, 0, .93, .19, 1.94, '#bc9669'),
      ['bed', 5 + side * 1.68, 1.33, 0, 180, 1.07, 1.96, .55, { color: '#7588a7' }],
      ['desk', 5 + side * 1.78, 3.53, 0, 90, 2.32, .8, .78, { color: oak }],
      panel(5 + side * 2.05, 3.53, 1.68, .46, 2.32, .10, oak),
      panel(5 + side * 2.05, 3.53, 2.12, .46, 2.32, .57, cream),
      ...[2.41, 3.16, 3.92, 4.65].map(y=>panel(5 + side * 2.05, y, 1.78, .46, .06, .34, oak)),
      panel(5 + side * 2.05, 3.53, 1.63, .07, 1.26, .05, '#fff2c6')
    ]),
    chair(4.02, 4.24, -90, '#36414a'), chair(6.04, 3.28, 90, '#36414a'),
    panel(3.13, 5.08, 0, .68, .61, 1.11, '#e2e3dd'),
    panel(3.13, 5.08, .74, .69, .62, .035, '#978e82'),
    ['door', 7.23, 5.27, 0, 90, .98]
  ];
  const libraryEntrance = [
    // White-framed double sliding doors. Keep the path from both leaves
    // clear and anchor the two louvred side lights and planters to the jambs.
    ['glass-entry', 4.96, .12, 0, 0, 4.64, .12, 2.72, { color: '#467c75', cutaway: true }],
    ...[-1, 1].flatMap(side=>{
      const x = 4.96 + side * 3.39;
      return [
        panel(x, .065, .04, 2.12, .11, 2.68, '#4a7774'),
        ...Array.from({length: 17}, (_,i)=>panel(x, .17, .09 + .155 * i, 2.12, .11, .067, '#edf1e9')),
        panel(x, .60, 0, 1.97, .56, .39, '#a0a49e'),
        panel(x, .60, .39, 2.02, .6, .065, '#d5d6ca'),
        ...[-.71, -.36, 0, .36, .71].map((offset,i)=>panel(x + offset, .60, .455, .38, .46,
          [.3,.45,.36,.49,.31][i], ['#457249','#56824c','#69924c','#386948','#55804e'][i]))
      ];
    })
  ];
  // Score 22 is loaded immediately after this file. Reuse these world coordinates
  // for return visits, without copying the temporary props from this episode.
  globalThis.StudioSetParts = Object.freeze({ panel, dorm, libraryEntrance });
  const hold = (target, note, opts) => ['hold', target, note, opts];
  const reach = name => ({ [name]: 'reach' });
  const take = (key, name) => ({ hand: { [key]: name }, act: reach(name) });

  globalThis.StudioScores ??= {};
  globalThis.StudioScores['2-1'] = [
    {
      setting: 'room', title: '생활관',
      layout: 'Look from the entrance down the narrow aisle to the balcony. Twin beds flank the window. Matching wall desks run along the aisle. Trang unpacks at the left desk. The bathroom opens on the right. Keep her chair, bag and selfie stick beside the aisle.',
      cast: { 트랑: [4.05, 2.75, -55], 나디아: hidden(6.36, 5.26, -110), 아델: hidden(5.5, 5.85, 180) },
      set: [
        ...dorm,
        panel(3.52, 4.51, .87, .18, .18, .035, '#434b55', false),
        panel(3.52, 4.51, .9, .036, .036, .15, '#434b55', false)
      ],
      props: {
        캐리어: ['bag', 4.45, 2.19, 0, { width: .74, height: .34, depth: .59 }],
        책: ['book', 3.38, 2.65, .87], 필통: ['case', 3.39, 3.04, .87],
        안경케이스: ['case', 3.44, 3.41, .87, { color: '#504658', height: .06 }], 안경: ['glasses', false, null, null, { container: '안경케이스' }],
        모자: ['hat', 3.29, 3.9, .87], 가방: ['bag', 4.02, 4.24, .53],
        휴대폰: ['phone', 3.52, 4.51, 1.04, { facing: 90 }], 시계: ['watch', false],
      },
      beats: [
        ['wide', T, 'Trang unpacks from the travel case at her feet. Leave the desk and open aisle in view.', { yaw: 0, targetX: 5, targetY: 3.38, pitch: 8, span: 5.25, act: { 트랑: 'bend' } }],
        ['insert', '필통', 'Scan the clutter in place. The book, animal pencil case, glasses case and Vietnamese conical hat sit within reach.', { yaw: 63, span: 2.65 }],
        ['two', '나디아 트랑', 'Nadia steps out of the bathroom with her hair wrapped in a towel. Her attention settles on Trang.', { move: { 나디아: enter(4.98, 3.36, -115) }, look: { 트랑: -65 }, span: 4.8, yaw: -16 }],
        ['ots', '나디아 트랑', 'Nadia points past Trang to the book on the desk. Keep the pointing hand low in frame.', { act: reach(N), look: { 나디아: -115, 트랑: -95 }, targetZ: 1.23, span: 3.15, yaw: -68 }],
        ['medium', T, 'Trang raises the book to chest level and looks back at Nadia.', { ...take('책', T), look: { 트랑: N } }],
        ['two', '나디아 트랑', 'Nadia reaches past the book and lifts the animal-shaped case. Trang lowers the book to its spot.', { hand: { 책: [3.38, 2.65, .87], 필통: N }, move: { 나디아: [4.14, 3.54, -118] }, act: reach(N), yaw: -60 }],
        hold('나디아 트랑', 'Nadia keeps the animal case raised and turns it toward Trang.'),
        hold('트랑 나디아', 'Trang identifies the case. Nadia follows her eyes back down to the desk.'),
        ['medium', T, 'As Trang resumes unpacking, a small object slips off the desk. Let it fall out of frame.', { hand: { 안경케이스: [3.83, 3.24, .02], 필통: [3.39, 3.04, .87] }, look: { 트랑: -40 }, act: reach(T), yaw: 57 }],
        ['insert', '안경케이스', 'Catch the glasses case at floor level as Trang bends to retrieve it.', { ...take('안경케이스', T), act: { 트랑: 'bend' }, yaw: 38, span: 2.34, targetX: 3.94, targetY: 3.2, targetZ: .61, pitch: 58 }],
        ['two', '나디아 트랑', 'Nadia looks from the closed case to Trang, waiting to see what is inside.', { yaw: 85 }],
        ['medium', T, 'Trang opens the case and brings out her glasses. Keep their outline clear against her jacket.', { hand: { 안경케이스: [3.44, 3.41, .87], 안경: T }, act: reach(T), yaw: 52 }],
        ['wide', '아델 나디아 트랑', 'A knock draws both looks to the entry. Adele opens the door and steps into the aisle.', { move: { 아델: enter(5.42, 4.46, -120) }, look: { 트랑: A, 나디아: A }, hand: { 안경: [3.2, 3.49, .87] }, yaw: -52 }],
        ['medium', A, 'Adele raises the wristwatch toward the roommates and waits for its owner.', { ...take('시계', A), look: { 아델: N }, yaw: -108 }],
        ['close', N, 'Nadia recognizes it with a start, eyes lifting sharply to Adele.', { look: { 나디아: A }, act: { 나디아: 'react' }, yaw: 30 }],
        ['two', '아델 나디아', 'Adele passes the watch across the aisle to Nadia. Keep both hands below their faces.', { hand: { 시계: N }, move: { 나디아: [4.69, 3.55, 40] }, act: reach(A), yaw: -40 }],
        hold('나디아 아델', 'Nadia thanks her, keeping the watch.'),
        ['group', '아델 나디아 트랑', 'Nadia clears the aisle. Adele steps up to the desk on Trang’s other side.', { move: { 나디아: [5.74, 2.49, -53], 아델: [4.39, 3.62, -90] }, yaw: -24, pitch: 23 }],
        ['medium', A, 'Follow Adele’s searching gaze down the row of objects to the conical hat.', { look: { 아델: -70 }, yaw: -25 }],
        ['insert', '모자', 'Adele lifts the Vietnamese hat by its brim. Keep its conical profile clear.', { ...take('모자', A), yaw: 54, span: 2 }],
        ['two', '아델 트랑', 'With the hat already in hand, Adele turns to Trang.', { yaw: -68 }],
        hold('트랑 아델', 'Trang identifies the hat and its origin. Give the second phrase room.'),
        ['medium', A, 'Adele lowers the hat. Her eyes move to the bag on the chair beside it.', { hand: { 모자: [3.29, 3.9, .87] }, look: { 아델: -20 }, yaw: 27 }],
        ['two', '트랑 아델', 'Trang answers while Adele continues studying the bag.', { yaw: -68, look: { 아델: -18 } }],
        hold('아델 트랑', 'Adele looks back at Trang to ask whose bag it is.'),
        hold('트랑 아델', 'Trang claims it, maintaining eye contact.'),
        ['insert', '휴대폰', 'Follow Adele’s finger to the phone on a selfie stick beside the bag. Keep part of the bag in view.', { act: reach(A), look: { 아델: -35 }, span: 1.72, yaw: 43 }],
        ['group', '아델 트랑 나디아', 'Adele holds her point and looks between the roommates.', { look: { 아델: N, 나디아: A, 트랑: N }, yaw: 53 }],
        hold('나디아 아델', 'Nadia claims the phone. Adele settles her gaze on Nadia.'),
      ],
    },
    {
      setting: 'cafe', title: '카페',
      layout: 'Five students share the long table in the foreground. Left to right around it sit Zhang Hong, Trang, Nadia, Adele and Lucas. A service aisle separates them from the far tables. Keep the watch and Trang’s laptop together, the unattended laptop and phone on two adjacent tables, and the labelled laptop by the restroom.',
      cast: {
        장홍: seat(2.46, 3.68, 90), 트랑: seat(3.36, 2.72, 15), 나디아: seat(4.51, 2.72),
        아델: seat(5.66, 2.72, -15), 루카스: seat(6.56, 3.68, -90),
        직원: [2.15, 5.19, 120], '김 선생님': hidden(9.15, 2.1, 0),
      },
      set: [
        ['table', 4.51, 3.68, 0, 0, 3.28, 1.18, .78, { color: oak }], chair(2.46, 3.68, 90), chair(3.36, 2.72), chair(4.51, 2.72),
        chair(5.66, 2.72), chair(6.56, 3.68, -90),
        atTable(7.32, .94), chair(8.49, .94, -90), atTable(1.16, .95), atTable(3.44, .95),
        atTable(8.66, 3.9), ['door', 9.89, 1.95, 0, 90],
        // Left window bar, oak booths, rear service bar and the exposed brick pier.
        ['window', .12, 3.62, .54, 90, 4.6, .1, 1.93],
        ['desk', .43, 3.38, 0, 90, 3.34, .45, .96, { color: oak }],
        ...[2.32, 3.36, 4.40].map(y=>chair(1.02, y, -90, '#bc8d61')),
        panel(1.92, 1.67, 0, .4, .4, 3, '#8d7360'),
        ['bench', 3.44, 1.68, 0, 0, 1.53, .46, .45, { color: oak }],
        ['bench', 7.32, 1.68, 0, 0, 1.53, .46, .45, { color: oak }],
        ['counter', 5.32, .53, 0, 0, 1.98, .69, .95],
        panel(5.32, .04, .99, 2.08, .08, 1.16, '#51463e'),
        panel(5.32, .44, 2.15, 2.23, .87, .32, '#be925b'),
        ...[3.33,5.66].flatMap(x=>[
          panel(x,2.4,2.24,.024,.024,.97,'#4e4439'),
          panel(x,2.4,2.16,.36,.36,.12,'#52463e'),
          panel(x,2.4,2.13,.31,.31,.036,'#ffedba')
        ])
      ],
      props: {
        라떼: ['cup', W, null, null, { color: '#bd8962' }], 홍차: ['cup', W, null, null, { color: '#903e2f' }], 음료: ['cup', 5.93, 3.85, .87, { color: '#548392' }],
        장홍음료: ['cup', 3.16, 3.77, .87, { color: '#7e5645' }],
        나디아음료: ['cup', 4.78, 3.55, .87, { color: '#78964f' }],
        시계: ['watch', 7.5, 1.02, .87], 트랑노트북: ['laptop', 8.5, .94, .53],
        노트북: ['laptop', 1.16, .95, .87], 휴대폰: ['phone', 3.44, .95, .87],
        선생님노트북: ['laptop', 8.65, 3.95, .87, { screen: '김 선생님' }],
      },
      beats: [
        ['wide', '장홍 트랑 나디아 아델 루카스', 'Establish all five seated friends and the gap across to the empty tables.', { yaw: 0, pitch: 19, span: 8.4 }],
        hold('직원', 'The server comes along the aisle with the drinks and sets the tea before Nadia.', { move: { 직원: [4.92, 4.74, 149] }, hand: { 홍차: [4.46, 3.37, .87] } }),
        ['two', '아델 직원', 'Adele singles out the latte in the server’s hand.', { act: reach(A), yaw: 66, span: 4.75 }],
        hold('직원 아델', 'The server identifies it. Adele looks up from the drink.'),
        hold('아델 직원', 'Adele claims the latte and reaches for it.'),
        hold('직원 아델', 'The server hands it across. Adele receives the cup.', { ...take('라떼', A), act: reach(W) }),
        ['medium', N, 'Nadia points at the tea in front of her. Leave the rim in the foreground.', { act: reach(N), look: { 나디아: W }, yaw: 29 }],
        ['ots', '직원 나디아', 'The server names the drink for Nadia. Hold her questioning profile at the edge.', { yaw: 142, span: 3.6 }],
        ['two', '나디아 트랑', 'Nadia objects to the tea. Let Trang register the mix-up beside her.', { look: { 나디아: W, 트랑: N }, yaw: -12 }],
        hold('트랑 나디아', 'Trang points to herself. Nadia turns to her.', { look: { 트랑: W, 나디아: T }, act: reach(T) }),
        ['group', '트랑 직원 나디아', 'The server passes the tea to Trang. She accepts and thanks the server.', { hand: { 홍차: T }, act: reach(W), move: { 직원: [3.66, 4.62, -169] }, yaw: 148, pitch: 15 }],
        ['group', '트랑 나디아 아델 루카스 장홍', 'The students start sipping their drinks as the service aisle clears.', { move: { 직원: [.4, 5.48, -80, 'standing', false] }, act: { 트랑: 'reach', 루카스: 'reach' }, hand: { 음료: L, 장홍음료: J, 나디아음료: N }, yaw: 12 }],
        ['close', A, 'Adele pauses mid-sip as her eyes catch on something across the cafe. The others set down their cups.', { look: { 아델: 135 }, hand: { 홍차: [3.46, 3.39, .87], 음료: [5.93, 3.85, .87],
          장홍음료: [3.16, 3.77, .87], 나디아음료: [4.78, 3.55, .87] }, yaw: 69 }],
        ['insert', '시계', 'Match her eyeline to the distant watch on the tabletop. Include the adjacent chair and laptop on its seat.', { hand: { 라떼: [5.56, 3.39, .87] }, span: 3.3, yaw: -10 }],
        ['two', '아델 트랑', 'Adele points across the aisle at the watch. Trang follows the direction of her hand.', { look: { 아델: 137, 트랑: 117 }, act: reach(A), yaw: 23, span: 4.55 }],
        hold('트랑 아델', 'Trang turns back to Adele to identify its owner.'),
        ['insert', '트랑노트북', 'The next question lands on the laptop on the chair beside that same table.', { span: 1.85, yaw: -10 }],
        ['medium', N, 'Nadia answers Adele with a quick glance toward Trang.', { look: { 나디아: T }, yaw: -31 }],
        ['medium', L, 'Lucas notices a different empty table beyond Zhang Hong.', { look: { 루카스: -117 }, yaw: -47 }],
        ['insert', '노트북', 'Reveal a second unattended laptop, this time directly on the bare tabletop.', { yaw: 21, span: 2.55 }],
        ['group', '루카스 장홍', 'Lucas points at that laptop and waits for Zhang Hong across the table.', { act: reach(L), yaw: -12, look: { 루카스: J, 장홍: L } }],
        hold('장홍 루카스', 'Zhang Hong gives a silent shrug. Lucas receives no answer.', { act: { 장홍: 'gesture' } }),
        ['insert', '휴대폰', 'A glance from Trang leads to the phone left alone on the next table.', { look: { 트랑: 179 }, yaw: 21 }],
        ['two', '트랑 장홍', 'Trang points across to the phone. Zhang Hong follows her gaze.', { act: reach(T), look: { 트랑: 175, 장홍: 160 }, yaw: -120 }],
        hold('장홍 트랑', 'Zhang Hong identifies the object.'),
        ['close', T, 'Stay with Trang as her concern shifts from the phone to its safety.', { look: { 트랑: J }, yaw: -18 }],
        ['two', '장홍 트랑', 'Zhang Hong reassures her. Give the answer and her listening reaction the same frame.', { yaw: 36 }],
        ['insert', '선생님노트북', 'Adele spots another laptop on a distant table beside the restroom entrance. Keep the name tag small for now.', { look: { 아델: 67 }, yaw: 21, span: 3.95 }],
        ['two', '아델 루카스', 'Adele wonders aloud. Lucas looks from her to the restroom side.', { look: { 루카스: 84, 아델: L }, yaw: 12 }],
        ['wide', '루카스 아델', 'Lucas rises and crosses the clear aisle to the restroom table. Hold both ends of the walk.', { move: { 루카스: [7.57, 3.89, 90, 'standing'] }, look: { 아델: L }, span: 5.5, yaw: 8 }],
        ['insert', '선생님노트북', 'Lucas reads the name tag on the lid. Bring 김 선생님 into focus.', { yaw: -23, span: 1.45 }],
        ['medium', L, 'Lucas turns from the labelled laptop to report back to the group.', { look: { 루카스: -89 }, yaw: -42 }],
        ['two', [K, L], 'The teacher emerges from the restroom drying hands with a handkerchief. Lucas notices.', { move: { [K]: enter(8.45, 2.83, -48) }, look: { 루카스: K }, yaw: 32 }],
        hold([K, L], 'The teacher looks past Lucas to greet the students. Let their recognition settle.', { look: { [K]: -71 } }),
      ],
    },
    {
      setting: 'canteen', title: '학생 식당',
      layout: 'Campus canteen, white chairs around a long table with serving counters in the distance. Lucas and Trang sit near the teacher at the right end. Leave the aisle on the left clear for the return of Zhang Hong’s book.',
      cast: {
        장홍: [2.14, 2.68, 65], 나디아: [3.54, 1.47, 0], 트랑: [4.76, 1.47, 0],
        루카스: [5.94, 1.47, 0], 아델: [4.24, 4.71, 180], '김 선생님': [8.62, 2.95, -90],
      },
      set: [
        ['table', 4.74, 3.08, 0, 0, 3.28, 1.18, .78, { color: '#e5c6a0' }], chair(2.67, 3.08, 90), chair(3.54, 2.12), chair(4.76, 2.12),
        chair(5.94, 2.12), chair(4.24, 4.04, 180), chair(6.82, 3.08, -90),
        // Red window wall and the perpendicular row of food stalls.
        ...[2.32, 6.32].map(x=>['window', x, .11, .73, 0, 3.11, .12, 1.69]),
        ['counter', 9.53, 3.01, 0, 90, 5.98, .78, .89],
        ...[1.1, 3.02, 4.94].map(y=>panel(9.88, y, .94, .14, 1.68, 1.23, '#263439')),
        panel(9.55, 3.01, 2.16, .85, 5.98, .52, '#805242'),
        panel(.66, 1.43, 0, .97, 2.41, .49, '#e8e3da'),
        ...[.76, 1.5, 2.17].map((y,i)=>panel(.66, y, .49, .49, .46, i === 1 ? .86 : .48, '#739a65')),
        panel(4.12, .42, 0, .52, .54, 3, '#b27f68'),
      ],
      props: {
        식판: ['tray', L], 트랑식판: ['tray', T], 나디아식판: ['tray', N], 장홍식판: ['tray', J], 아델식판: ['tray', A],
        책: ['book', 3.26, 3.18, .87, { screen: '張弘' }],
        떡볶이: ['chopsticks', false], 김밥: ['gimbap', false, null, null, { width: .086, depth: .086, height: .064, color: '#33453c' }],
      },
      beats: [
        ['medium', L, 'At lunch, Lucas carries a tray piled with tteokbokki, gimbap and a small yogurt drink. Include the others approaching.', { span: 3.55 }],
        ['wide', '루카스 장홍 트랑 나디아 아델', 'The students sit with their trays. Leave the chair at the right end vacant.', {
          move: { 장홍: seat(2.67, 3.08, 90), 나디아: seat(3.54, 2.12), 트랑: seat(4.76, 2.12, 28), 루카스: seat(5.94, 2.12, 27), 아델: seat(4.24, 4.04, 180) },
          hand: { 식판: [5.94, 2.84, .87], 트랑식판: [4.76, 2.84, .87], 나디아식판: [3.54, 2.84, .87], 장홍식판: [3.6, 3.46, .87], 아델식판: [4.24, 3.52, .87] }, yaw: -28, pitch: 19,
        }],
        ['group', [K, L, T], 'The teacher walks in from the right and sits beside Lucas.', { move: { [K]: seat(6.82, 3.08, -90) }, span: 6, yaw: 12 }],
        hold([K, L, T], 'The teacher smiles around the table.'),
        ['medium', L, 'Lucas raises a red rice cake with his chopsticks. Keep the tray and his glance toward the teacher together.', { ...take('떡볶이', L), look: { 루카스: K }, yaw: 20 }],
        ['two', [L, K], 'Lucas asks about the red piece as the teacher looks down to check.', { yaw: -36 }],
        hold([K, L], 'The teacher identifies the dish, then gestures that it is spicy.', { act: { [K]: 'gesture' } }),
        ['close', L, 'Lucas tries a tentative bite. Let the apprehension read before he tastes it.', { hand: { 떡볶이: false }, act: reach(L), yaw: 18 }],
        hold(L, 'Stay on the change in his expression as he enjoys the bite.'),
        ['two', [K, L], 'The teacher gives him the Korean expression.', { yaw: -36 }],
        hold([L, K], 'Lucas repeats it, checking the teacher’s face.'),
        ['group', [T, K, L], 'Trang points to a gimbap roll. The teacher shifts attention across Lucas.', { look: { 트랑: K, [K]: T }, act: reach(T), yaw: -12 }],
        hold([K, T, L], 'The teacher names the roll as Trang watches.'),
        ['medium', T, 'Trang repeats the word, picks up one roll by hand, tastes it and responds.', { ...take('김밥', T), yaw: 33 }],
        ['wide', '장홍 아델 루카스 나디아 트랑', 'After lunch the students rise with trays. Zhang Hong leads along the left aisle. Leave his book on the table.', {
          move: { 장홍: [1.43, 4.12, -34, 'standing'], 아델: [3.07, 4.84, -76, 'standing'], 루카스: [6.8, 1.77, 76, 'standing'] },
          hand: { 장홍식판: J, 아델식판: A, 식판: L, 김밥: false }, yaw: 0, pitch: 21, span: 10.8,
        }],
        hold('트랑 나디아', 'Trang and Nadia collect their trays and start to follow the others.', { move: { 트랑: [4.21, 1.68, -53, 'standing'], 나디아: [2.88, 1.75, -35, 'standing'], 아델: [.55, 5.14, -81], 루카스: [8.16, 2.04, 55] }, hand: { 트랑식판: T, 나디아식판: N } }),
        ['two', '트랑 나디아', 'Trang stops short at the forgotten book. Nadia looks down with her.', { look: { 트랑: -35, 나디아: 8 }, yaw: 27 }],
        ['insert', '책', 'Nadia checks the cover and finds the characters 張弘.', { act: reach(N), yaw: -29, span: 1.45 }],
        ['medium', N, 'Recognition lifts Nadia’s eyes toward Zhang Hong in the aisle.', { act: reach(N), hand: { 책: N, 나디아식판: [3.54, 2.84, .87] }, look: { 나디아: J }, yaw: -21 }],
        ['wide', '나디아 장홍', 'Nadia carries the book around the left end and catches up with Zhang Hong.', { move: { 나디아: [1.57, 3.23, -33] }, look: { 장홍: -34 }, yaw: 21 }],
        ['two', '나디아 장홍', 'On hearing his name Zhang Hong turns. Nadia extends his book.', { act: reach(N), yaw: 65 }],
        hold('장홍 나디아', 'Zhang Hong takes the book and thanks her.', take('책', J)),
        hold('장홍 나디아', 'Let his wink and her shy smile play together.', { act: { 나디아: 'react' } }),
      ],
    },
    {
      setting: 'library', title: '열람실', axisYaw: 13,
      layout: 'Reading room with shelves at left, long study desk by the window and a separate row beyond Siu. Once seated the order stays Nadia, Trang, Siu from left to right. A bag at either end and the watch one row over must read as three distinct directions.',
      cast: { 나디아: [1.56, 3.47, -90], 트랑: [1.79, 1.86, -90], 시우: hidden(8.46, .81, -35) },
      set: [
        ['door', 8.53, .17], ['shelf', .7, 2.62, 0, 90, 3.66, .51, 2.08],
        ['desk', 5.06, 3.56, 0, 0, 4.45, .88, .78, { color: cream }],
        chair(3.74, 2.76, 0, '#7faea1'), chair(5.06, 2.76, 0, '#607585'),
        chair(6.38, 2.76, 0, '#7faea1'), ['desk', 8.72, 3.56, 0, 0, 1.65, .85, .78, { color: cream }],
        chair(8.72, 2.76, 0, '#607585'),
        panel(2.36, 1.25, 0, .46, .46, 3.08, '#4181a6'),
        panel(9.41, 1.03, 0, .44, .44, 3.08, '#a7c767'),
        ...[2.22, 6.18].flatMap(x=>[
          ['window', x, .12, .78, 0, 2.95, .11, 1.64],
          panel(x, .21, 1.51, 2.96, .045, .98, '#d28c59'),
          panel(x, .21, 1.48, 2.96, .07, .035, '#a96340')
        ]),
      ],
      props: {
        나디아책: ['book', 1.07, 3.47, 1.18], 트랑책: ['book', 1.07, 1.86, 1.18],
        나디아가방: ['bag', 3.06, 2.75, 0], 필통: ['case', 4.67, 3.49, .87],
        한국어교재: ['book', 5.67, 3.55, .87, { screen: '한국어' }],
        전공서적: ['book', 6.24, 3.55, .87, { screen: '기계공학' }], 시우가방: ['bag', 7.11, 2.7, 0],
        휴대폰: ['phone', 6.86, 3.49, .87], 시계: ['watch', 8.62, 3.51, .87],
      },
      beats: [
        ['wide', '트랑 나디아', 'Establish the hushed reading room, from the shelves to the row by the window.', { span: 7.67, targetX: 3.35, yaw: 42, lockYaw: true }],
        ['two', '트랑 나디아', 'Both pull books from the shelf and examine them with interest.', { yaw: 49, lockYaw: true, hand: { 트랑책: T, 나디아책: N }, act: { 트랑: 'reach', 나디아: 'reach' }, look: { 트랑: -38, 나디아: -42 } }],
        ['wide', '나디아 트랑', 'A little later they are reading side by side at the window. Leave the seat on Trang’s right open.', { jump: true, move: { 트랑: seat(5.06, 2.76), 나디아: seat(3.74, 2.76) }, hand: { 트랑책: [5.06, 3.49, .87], 나디아책: [3.74, 3.49, .87] }, span: 5.95, targetX: 5.06, targetY: 2.76, yaw: 11 }],
        ['group', '시우 트랑 나디아', 'Siu enters, recognizes them and approaches the vacant chair with a warm smile.', { move: { 시우: enter(6.83, 2.14, -70) }, look: { 트랑: S, 나디아: S }, yaw: 12, span: 6.25 }],
        ['medium', S, 'Standing at the aisle, Siu greets both readers.', { look: { 시우: T }, yaw: -50 }],
        ['two', '트랑 나디아', 'Trang greets Siu warmly, both readers looking up to frame right.', { look: { 트랑: S, 나디아: S }, yaw: 42 }],
        hold('나디아 트랑', 'Nadia adds her greeting on the same eyeline.', { look: { 트랑: S, 나디아: S } }),
        ['group', '시우 트랑 나디아', 'Siu sits in the open chair on the right. Maintain the seat order.', { move: { 시우: seat(6.38, 2.76, -49) }, yaw: 9, span: 5.4 }],
        hold('시우 나디아', 'Siu looks along the row toward the bag beside Nadia.', { look: { 시우: -88, 나디아: -77 } }),
        hold('나디아 시우', 'Nadia identifies her bag. Siu’s attention shifts one place closer.'),
        ['two', '시우 트랑', 'Siu points to the animal pencil case beside Trang’s book.', { look: { 시우: -65, 트랑: -33 }, act: reach(S), yaw: 13 }],
        hold('트랑 시우', 'Trang names the object.'),
        ['medium', S, 'Siu takes the Korean course book between them.', { ...take('한국어교재', S), look: { 시우: -38 }, yaw: -25 }],
        ['insert', '한국어교재', 'The pages riffle past, revealing unpractised handwritten Korean.', { act: reach(S), yaw: -21 }],
        ['close', S, 'Siu keeps the book up. A small smile escapes before he looks over.', { look: { 시우: T }, yaw: -46 }],
        hold(S, 'He asks whose book he is holding.'),
        ['two', '트랑 시우', 'Trang claims the book. Preserve Siu’s response in the same frame.', { yaw: 8 }],
        hold('시우 트랑', 'Siu compliments her effort. Allow Trang to take it in.'),
        ['medium', S, 'Siu returns the language book and opens his mechanical engineering textbook.', { hand: { 한국어교재: [5.67, 3.55, .87] }, look: { 시우: 0, 트랑: 0 }, act: reach(S), yaw: -27 }],
        ['close', T, 'Trang glances up repeatedly from her reading toward Siu.', { look: { 트랑: 59 }, yaw: 32 }],
        ['two', '트랑 시우', 'Their eyes meet. Stay on both as Trang tries to look casual.', { yaw: 10 }],
        hold('트랑 시우', 'Trang redirects the look to the bag next to Siu.', { look: { 트랑: 84, 시우: 73 }, act: reach(T) }),
        hold('시우 트랑', 'Siu answers, eyes returning to Trang.'),
        ['medium', T, 'Trang points to the phone on Siu’s side of the desk.', { act: reach(T), look: { 트랑: 66 }, yaw: 42 }],
        ['medium', S, 'Siu confirms ownership while watching her.', { look: { 시우: T }, yaw: -41 }],
        ['close', T, 'Trang’s eyes brighten as she spots something past Siu on the next row.', { look: { 트랑: 78 }, yaw: 38 }],
        ['insert', '시계', 'Follow her extended finger to the watch on a different desk. Keep the gap between rows legible.', { act: reach(T), yaw: 14, span: 2.75 }],
        ['two', '시우 트랑', 'Siu names the owner and checks Trang’s reaction.', { yaw: -17 }],
        ['medium', N, 'Nadia searches the reading room for Jun-young.', { look: { 나디아: 60 }, act: { 나디아: 'turn' }, yaw: 29 }],
        ['group', '시우 트랑 나디아', 'Siu points through the window toward the sports field. The others follow that line.', { act: reach(S), look: { 시우: -149, 트랑: 160, 나디아: 147 }, yaw: 13, span: 5.86 }],
      ],
    },
    {
      setting: 'field', title: '운동장', axisYaw: -48,
      layout: 'Jun-young crosses from the open pitch on the left to Lucas on the touchline bench at right. Preserve clear ground in front of the bench for footwork. Both finish heading back toward the pitch.',
      cast: { 준영: [1.06, .22, 46], 루카스: seat(5.1, 4.58, -135) },
      set: [['bench', 5.07, 4.8, 0, 0, 3.64, .7, .46]],
      props: { 축구공: ['ball', 4.44, 4.69, .55], 물병: ['bottle', 3.74, 4.67, .55] },
      beats: [
        ['wide', Y, 'Pick up Jun-young working through midfield in daylight.', { move: { 준영: [2.46, 1.62, 45] }, act: { 준영: 'run' }, yaw: -42, span: 6 }],
        ['medium', L, 'Lucas sits watching the match, attention held to frame left.', { look: { 루카스: Y }, yaw: -88 }],
        ['wide', '준영 루카스', 'Jun-young comes to the bench for water and recognizes Lucas.', { move: { 준영: [3.85, 3.52, 51] }, yaw: -58 }],
        ['two', '준영 루카스', 'Jun-young checks Lucas’s name. Let the difference in standing and sitting height read.', { yaw: -57, span: 3.68 }],
        hold('루카스 준영', 'Lucas introduces himself. Jun-young listens.'),
        ['insert', '축구공', 'Jun-young notices the football resting on the bench beside Lucas.', { look: { 준영: '축구공' }, yaw: -65 }],
        ['two', '준영 루카스', 'He asks about the ball between them.', { yaw: -57 }],
        hold('루카스 준영', 'Lucas beams as he identifies it.'),
        ['wide', '루카스 준영', 'Lucas gets up and shows his dribble. Keep the ball, both feet and Jun-young’s reaction visible.', { move: { 루카스: [5.53, 3.93, -124, 'standing'] }, hand: { 축구공: [5.23, 3.45, 0] }, look: { 준영: L }, span: 5.3, yaw: -37 }],
        ['medium', Y, 'Jun-young calls out his name and gives him a thumbs up.', { act: { 준영: 'gesture' }, look: { 준영: L }, yaw: 21 }],
        ['two', '준영 루카스', 'Jun-young invites him to the club. Leave time for recognition.', { yaw: -32 }],
        hold('루카스 준영', 'Lucas accepts enthusiastically.'),
        hold('준영 루카스', 'Jun-young closes the gap and puts an arm over his shoulder.', { move: { 준영: [4.9, 3.65, 66] }, act: { 준영: 'embrace' } }),
        ['wide', '준영 루카스', 'Both turn back and run onto the field together. Let them travel toward frame left.', { move: { 준영: [1.47, .59, -132], 루카스: [2.66, 1.08, -135] }, act: { 준영: 'run', 루카스: 'run' }, yaw: -28, span: 8.4 }],
      ],
    },
    {
      setting: 'campus', title: '에필로그',
      layout: 'Daytime at the library entrance with white-framed sliding doors, green glass and planters on both sides. The selfie lens faces two seated hosts, Trang on the left and Nadia on the right. Keep the bag on the next chair within Nadia’s reach to the right. A small change in framing reveals that chair without swapping the hosts.',
      cast: { 트랑: seat(4.25, 2.94), 나디아: seat(5.28, 2.94) },
      set: [chair(4.25, 2.94), chair(5.28, 2.94), chair(6.10, 2.98), ...libraryEntrance],
      props: {
        가방: ['bag', 6.10, 2.98, .53, { state: 'open' }],
        나디아책: ['book', false, null, null, { container: '가방' }], 트랑책: ['book', false]
      },
      beats: [
        ['two', '트랑 나디아', 'Trang switches on the front-facing phone camera. Both settle into the shared selfie frame.', { act: reach(T), look: { 트랑: 6, 나디아: -6 }, yaw: 0, span: 2.72 }],
        hold('트랑 나디아', 'Trang introduces herself directly to the lens.', { look: { 트랑: 6, 나디아: -9 } }),
        hold('나디아 트랑', 'Nadia waves beside her and greets the viewers.', { look: { 나디아: -6, 트랑: 21 }, act: { 나디아: 'wave' } }),
        hold('나디아 트랑', 'Nadia brings a book out of her bag and presents it to Trang and the lens.', { ...take('나디아책', N), look: { 나디아: -21, 트랑: 38 } }),
        hold('나디아 트랑', 'Nadia keeps the book in view as she asks Trang.'),
        hold('트랑 나디아', 'Trang looks down at the book to identify it.'),
        hold('나디아 트랑', 'Nadia asks about ownership without raising it again.'),
        hold('트랑 나디아', 'Trang looks from the book back to Nadia.'),
        hold('트랑 나디아', 'Trang brings her own book into frame as Nadia lowers hers.', { hand: { 나디아책: [6.10, 2.98, .67], 트랑책: T }, act: reach(T), look: { 트랑: 5, 나디아: -35 } }),
        hold('트랑 나디아', 'Trang shows her book to the viewers, keeping her mouth visible.', { hand: { 나디아책: false }, look: { 트랑: 5, 나디아: -29 } }),
        ['group', '트랑 나디아', 'Widen the selfie frame to include the bag on the chair to Nadia’s right. Trang points across.', { look: { 트랑: '가방', 나디아: '가방' }, hand: { 트랑책: false }, act: reach(T), span: 4.36, targetX: 5.15, yaw: 0 }],
        hold('트랑 나디아', 'Trang identifies the bag and its owner.', { look: { 트랑: 61, 나디아: 5 } }),
        ['two', '트랑 나디아', 'Return to the selfie frame. Trang waves toward the lens.', { act: { 트랑: 'wave' }, look: { 트랑: 6, 나디아: -6 }, yaw: 0, span: 2.72 }],
        hold('트랑 나디아', 'Trang addresses viewers directly. Keep Nadia beside her.', { look: { 트랑: 6, 나디아: -6 } }),
        hold('나디아 트랑', 'Nadia gives the camera a thumbs up.', { act: { 나디아: 'gesture' }, look: { 트랑: 6, 나디아: -6 } }),
        hold('트랑 나디아', 'Trang reaches toward the lens and presses stop.', { act: reach(T), look: { 트랑: 5, 나디아: -6 } }),
        hold('트랑 나디아', 'Stay on the hosts until the end of their sign-off.', { blackout: true, look: { 트랑: 5, 나디아: -6 } }),
      ],
    },
  ];
})();
