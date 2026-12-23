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
  // Contact times are fractions of a single panel. Labels resolve to scene IDs
  // when the same score is used for the storyboard, player and generation.
  const beat = (kind, prop, actor, hand, at, detail, extra={}) =>
    ({kind, prop, actor, hand, at, detail, ...extra});
  const pass = (prop, actor, hand, to, toHand, at, point, detail) =>
    beat('handoff',prop,actor,hand,at,detail,{to,toHand,point});

  const selfieLens = Object.freeze({ yaw: 0, lockYaw: true, span: 3.64, targetX: 5.12, targetY: 2.94, targetZ: .87, pitch: 4, fov: 47 });
  globalThis.StudioScores ??= {};
  globalThis.StudioScores['2-1'] = [
    {
      setting: 'room', title: '생활관',
      layout: 'Look from the hall entrance down the central aisle to the balcony. Twin beds flank the window. The bathroom door is on the right wall, perpendicular to the hall door. Keep the open travel case beside the left bed, the bag on Trang’s chair and the phone on its stand at the desk end. Only Trang and Nadia occupy the room before Adele enters from the hall.',
      cast: { 트랑: [4.05, 2.75, -55], 나디아: hidden(7.22, 5.27, -110), 아델: hidden(5.5, 5.95, 180) },
      set: [
        ...dorm.map(p=>p[0]==='door'?[...p,.12,2.12,{label:'욕실문'}]:p),
        ['door', 5.5, 5.94, 0, 180, 1.06, .12, 2.12, {label:'현관문',cutaway:true}],
        panel(3.52, 4.51, .87, .18, .18, .035, '#434b55', false),
        panel(3.52, 4.51, .9, .036, .036, .15, '#434b55', false)
      ],
      props: {
        캐리어: ['bag', 4.45, 2.19, 0, { width: .74, height: .34, depth: .59 }],
        책: ['book', 3.38, 2.65, .87], 필통: ['case', 3.39, 3.04, .87],
        안경케이스: ['case', 3.44, 3.41, .87, { color: '#504658', height: .06, state:'closed' }], 안경: ['glasses', false, null, null, { container: '안경케이스' }],
        모자: ['hat', 3.29, 3.9, .87], 가방: ['bag', 4.02, 4.24, .53],
        휴대폰: ['phone', 3.52, 4.51, 1.04, { facing: 90 }], 시계: ['watch', false],
      },
      beats: [
        ['wide', T, 'Only Trang is present. She leans over her open travel case by the left bed, sorts its contents and straightens toward her desk. Leave the aisle clear.', {
          directionKO:'창가 왼쪽 침대 발치에서 트랑 혼자 캐리어 짐을 정리한다. 책상과 빈 통로를 한 화면에 둔다.', act:{트랑:'bend'}, look:{트랑:'캐리어'},
          events:[beat('contact','캐리어',T,'right',.35,'Trang sorts the contents while the open case stays on the floor.')],
          lockFrame:true,yaw:0,pitch:4,targetX:5,targetY:3,targetZ:1.2,span:5.2,fov:56
        }],
        ['insert', '필통', 'Rake low along the left desk. From the bed end: book, animal pencil case, closed hard glasses case, conical hat. Each silhouette reads apart.', {
          directionKO:'책상 높이로 내려가 물건이 놓인 줄을 비스듬히 훑는다. 침대 쪽부터 책, 동물 필통, 닫힌 안경케이스, 원추형 모자가 이어진다.',
          lockFrame:true,yaw:55,pitch:26,targetX:3.42,targetY:3.27,targetZ:0.93,span:1.9,fov:29
        }],
        ['ots', '나디아 트랑', 'Past Trang’s shoulder in the near foreground, Nadia emerges at the right bathroom door with a towel wrapped around her hair and walks up the free aisle toward the desk.', {
          directionKO:'트랑의 어깨를 앞에 걸고, 머리에 수건을 두른 나디아가 욕실에서 나와 책상 쪽으로 다가온다.',
          move:{나디아:enter(4.68,3.46,-115)},look:{트랑:N,나디아:T},minSeconds:3.3,
          lockFrame:true,yaw:-112,pitch:2,targetX:4.86,targetY:3.36,targetZ:1.36,span:2.0,fov:34
        }],
        hold('나디아 트랑', 'Nadia stops at the desk and points her right index finger at the book beside the pencil case. In the foreground Trang stays turned toward her. The book stays on the desk.', {
          directionKO:'나디아가 책상 앞에 멈춰 오른손 검지로 책을 가리킨다. 앞쪽의 트랑은 나디아를 보고 서 있다.',
          move:{나디아:[4.95,3.6,-125],트랑:[3.93,2.8,-90]},act:reach(N),look:{나디아:'책',트랑:N},
          events:[beat('point','책',N,'right',.62,'Nadia indicates the book without touching it.')]
        }),
        ['ots', '트랑 나디아', 'Past Nadia’s shoulder. Trang closes her right hand around the spine, raises the book to chest height and answers Nadia.', {
          directionKO:'나디아의 어깨 너머로 트랑이 책등을 잡아 가슴 높이로 들어 보이며 답한다.',
          ...take('책',T),hands:{책:'right'},timings:{책:[.29,.78]},look:{트랑:N},
          events:[beat('pickup','책',T,'right',.29,'Fingers secure the spine before lifting the book.')],
          lockFrame:true,yaw:36,pitch:2,targetX:4.08,targetY:2.7,targetZ:1.36,span:1.8,fov:34
        }],
        ['insert', '필통', 'Hands only at desk height. Trang replaces the book by the bed end. Only when her hand clears does Nadia lift the animal pencil case beside it.', {
          directionKO:'책상 높이의 손 클로즈업. 트랑이 책을 놓고 손을 뺀 뒤, 나디아가 그 옆 동물 필통을 오른손으로 집는다.',
          hand:{책:[3.38,2.65,.87],필통:N},hands:{필통:'right'},timings:{책:[.03,.35],필통:[.55,.9]},move:{나디아:[3.98,3.45,-118]},act:reach(N),look:{나디아:'필통',트랑:N},
          events:[beat('place','책',T,'right',.35,'Book rests flat before Trang withdraws.'),beat('pickup','필통',N,'right',.55,'Nadia lifts only the animal pencil case.')],
          lockFrame:true,yaw:-58,pitch:18,targetX:3.52,targetY:2.98,targetZ:0.98,span:1.24,fov:29
        }],
        ['two', '나디아 트랑', 'Face to face across the desk edge, Nadia turns the already raised animal case toward Trang. The closed hard case remains on the desk.', {
          directionKO:'책상 너머에서 마주 선 두 사람의 옆얼굴을 가깝게 잡는다. 나디아가 든 동물 필통을 트랑에게 돌려 보여 준다.',
          lockFrame:true,yaw:-88,pitch:1,targetX:3.95,targetY:3.12,targetZ:1.44,span:1.75,fov:29
        }],
        hold('트랑 나디아', 'Trang names the pencil case. Nadia follows her gaze to its place beside the book.', {
          directionKO:'트랑이 필통이라고 답하면 나디아가 책 옆 빈자리로 눈길을 내린다.',look:{나디아:'책',트랑:N}
        }),
        ['insert', '안경케이스', 'From floor level beside their feet. Above, Nadia replaces the pencil case and draws back, and the back of Trang’s hand brushes the closed hard case off the desk. It drops into the foreground, hits the floor once and rests.', {
          directionKO:'바닥에 놓은 카메라. 트랑의 손등에 밀린 닫힌 안경케이스가 책상 끝에서 떨어져 눈앞 바닥에 부딪히고 멎는다.',
          hand:{필통:[3.39,3.04,.87],안경케이스:[3.83,3.24,.02]},move:{나디아:[5.02,3.6,-113],트랑:[3.97,2.97,-58]},look:{트랑:'안경케이스',나디아:'안경케이스'},act:reach(T),
          timings:{필통:[.02,.21],나디아:[.23,.54],트랑:[.29,.45],안경케이스:[.47,.82]},paths:{안경케이스:[[.58,3.63,3.34,.87],[.62,3.69,3.31,.81],[.66,3.74,3.28,.61],[.70,3.78,3.26,.29],[.73,3.81,3.24,.02],[.76,3.82,3.24,.045]]},
          events:[beat('place','필통',N,'right',.21,'Pencil case rests beside the book.'),beat('contact','안경케이스',T,'left',.47,'The back of Trang’s hand nudges the closed case.'),beat('release','안경케이스',T,'left',.58,'The case clears the edge, falls freely and settles by Trang’s feet.')],minSeconds:3.25,joinNext:true,
          lockFrame:true,yaw:45,pitch:3,targetX:3.86,targetY:3.2,targetZ:0.68,span:2.6,fov:75
        }],
        hold('트랑 나디아', 'The closed case lies still at Trang’s feet. Trang bends down into the low frame, grips it with her left hand, then rises with it still shut.', {
          directionKO:'같은 바닥 앵글로 트랑이 몸을 숙여 들어와 왼손으로 케이스를 쥐고 닫힌 채 들어 올린다.',
          ...take('안경케이스',T),hands:{안경케이스:'left'},act:{트랑:'bend'},timings:{안경케이스:[.36,.88]},look:{트랑:'안경케이스',나디아:'안경케이스'},joinPrevious:true,
          events:[beat('pickup','안경케이스',T,'left',.36,'Left fingers close on the grounded case before it rises.')]
        }),
        ['close', N, 'Close on Nadia. Her eyes drop to the closed hard case in Trang’s left palm as she asks about it.', {
          directionKO:'나디아의 얼굴. 트랑의 왼손에 놓인 케이스로 눈길을 내리며 묻는다.',
          look:{나디아:'안경케이스',트랑:N},joinPrevious:true,
          lockFrame:true,yaw:-75,pitch:1,targetX:5.02,targetY:3.6,targetZ:1.5,span:1.15,fov:25
        }],
        ['medium', T, 'Left palm supports the case. Right thumb opens the lid once. The right hand lifts one pair of glasses clear by the bridge. The left hand then sets the open case down.', {
          directionKO:'왼손으로 받친 케이스를 오른손 엄지로 연다. 오른손으로 안경 코받침 위를 잡아 꺼낸 뒤 왼손은 열린 케이스만 책상에 놓는다.',
          move:{트랑:[3.9,3.16,-68]},hand:{안경케이스:[3.44,3.41,.87],안경:T},hands:{안경:'right'},timings:{트랑:[.03,.18],안경:[.44,.68],안경케이스:[.71,.94]},state:{안경케이스:'open'},stateAt:{안경케이스:.26},act:reach(T),
          events:[beat('open','안경케이스',T,'right',.26,'Right thumb opens the lid while the left hand supports the base.'),beat('pickup','안경',T,'right',.44,'One pair emerges from inside the open case.'),beat('place','안경케이스',T,'left',.94,'The open case settles on the desk after the glasses clear it.')],minSeconds:3.6,joinPrevious:true,
          lockFrame:true,yaw:-30,pitch:2,targetX:3.85,targetY:3.2,targetZ:1.25,span:1.7,fov:34
        }],
        ['ots', '나디아 아델', 'Past Adele’s shoulder. Trang lays the glasses beside the open case. A knock and the hall door sound from behind the camera and both roommates turn toward it. Adele alone steps into the foreground carrying a watch low at her right side.', {
          directionKO:'아델의 어깨 너머. 트랑이 안경을 케이스 옆에 두는데 노크 소리에 두 사람이 돌아본다. 아델이 시계를 낮게 든 채 앞쪽으로 들어온다.',
          move:{아델:enter(5.42,4.46,-120)},look:{트랑:A,나디아:A},hand:{안경:[3.34,3.54,.87],시계:A},hands:{시계:'right'},timings:{안경:[.02,.21],아델:[.39,.96],시계:[.39,.96]},minSeconds:3.55,
          events:[beat('place','안경',T,'right',.21,'Glasses rest beside the open case.')],
          lockFrame:true,yaw:5,pitch:3,targetX:4.62,targetY:3.4,targetZ:1.3,span:3.2,fov:47
        }],
        ['medium', A, 'Adele raises the loose watch by its strap, dial facing the roommates. Keep her right hand visible.', {
          directionKO:'아델이 오른손에 든 시곗줄을 들어 다이얼을 두 사람에게 보여 준다.',look:{아델:N},act:reach(A),paths:{시계:[[.39,5.21,4.04,1.42],[.8,5.21,4.04,1.42]]},
          events:[beat('grip','시계',A,'right',.39,'Adele raises the watch by its strap.')],
          lockFrame:true,yaw:-85,pitch:2,targetX:5.36,targetY:4.4,targetZ:1.38,span:1.6,fov:34
        }],
        ['close', N, 'Nadia recognizes her watch, then looks sharply up at Adele. She has not taken it yet.', {directionKO:'나디아의 얼굴로 천천히 다가간다. 자기 시계임을 알아보고 아델을 올려다본다. 시계는 여전히 아델 손에 있다.',look:{나디아:A},act:{나디아:'react'},
          lockFrame:true,yaw:-10,pitch:1,targetX:5.02,targetY:3.6,targetZ:1.5,span:1.1,fov:25,motion:'push',minSeconds:3.3
        }],
        ['insert', '시계', 'Close on the two hands and the watch. Adele offers the strap. Nadia takes the free end before Adele releases.', {
          directionKO:'두 손과 시계만 잡는다. 나디아의 오른손이 반대쪽을 잡은 뒤에야 아델이 놓는다.',
          hand:{시계:N},hands:{시계:'right'},timings:{시계:[.16,.87]},paths:{시계:[[.65,5.13,4.03,1.22]]},act:reach(A),minSeconds:2.5,
          events:[pass('시계',A,'right',N,'right',.54,[5.13,4.03,1.22],'Nadia grips the free end of the strap.'),beat('release','시계',A,'right',.65,'Adele lets go once Nadia has the watch.')],
          lockFrame:true,yaw:-70,pitch:4,targetX:5.2,targetY:4.03,targetZ:1.18,span:1.1,fov:29
        }],
        ['ots', '나디아 아델', 'Past Adele’s shoulder, Nadia thanks her with the single watch in her right hand.', {directionKO:'아델의 어깨 너머로, 시계를 받은 나디아가 인사한다.',
          lockFrame:true,yaw:-3,pitch:2,targetX:5.2,targetY:3.6,targetZ:1.42,span:1.6,fov:34,minSeconds:2.4
        }],
        ['group', '아델 나디아 트랑', 'The conical hat sits large in the near foreground at desk height. Beyond it Nadia steps back toward the opposite bed, taking her watch. Adele then follows the cleared aisle to Trang’s desk, stopping short of the chair.', {
          directionKO:'책상 위 모자를 앞에 크게 건다. 그 너머로 나디아가 맞은편 침대 쪽으로 비키고 아델이 책상 옆까지 다가온다.',
          move:{나디아:[5.64,2.49,-53],아델:[4.03,3.73,-90]},timings:{나디아:[.02,.47],시계:[.02,.47],아델:[.45,.98]},minSeconds:3.25,
          lockFrame:true,yaw:-45,pitch:3,targetX:4.6,targetY:3.1,targetZ:1.12,span:3.6,fov:63
        }],
        hold('아델 나디아 트랑', 'Adele studies the objects along the desk and stops at the broad brim. Her hands remain clear.', {directionKO:'아델이 책상 위를 훑다가 앞에 놓인 넓은 모자챙에서 눈길을 멈춘다.',look:{아델:'모자'}}),
        ['insert', '모자', 'Adele grips the brim and lifts the conical hat clear of the desk. Keep its point and full brim inside frame.', {
          directionKO:'아델의 오른손이 챙을 쥐고 베트남 원추형 모자를 들어 올린다. 꼭짓점부터 챙까지 온전히 보인다.',
          ...take('모자',A),hands:{모자:'right'},timings:{모자:[.35,.87]},
          events:[beat('pickup','모자',A,'right',.35,'Adele lifts the brim without disturbing the glasses.')],
          lockFrame:true,yaw:-35,pitch:0,targetX:3.75,targetY:3.85,targetZ:1.28,span:1.8,fov:34
        }],
        ['ots', '아델 트랑', 'Past Trang’s shoulder, slightly from below, Adele keeps the hat raised and turns to Trang to ask her question.', {directionKO:'트랑의 어깨 너머 살짝 낮은 앵글. 모자를 든 아델이 트랑에게 묻는다.',
          lockFrame:true,yaw:-115,pitch:-3,targetX:4.03,targetY:3.73,targetZ:1.38,span:1.6,fov:34,minSeconds:2.5
        }],
        ['ots', '트랑 아델', 'Past Adele and the raised hat, Trang identifies it, then names its origin.', {directionKO:'아델과 모자를 앞에 걸고, 트랑이 모자라고 답한 뒤 베트남 모자라고 덧붙인다.',
          lockFrame:true,yaw:-26,pitch:2,targetX:4.02,targetY:3.16,targetZ:1.42,span:1.5,fov:29
        }],
        ['two', '아델 트랑', 'Side-on two-shot with the chair and bag in the foreground. Adele settles the brim flat on its original mark and withdraws her hand. Her gaze drops to Trang’s bag on the chair.', {
          directionKO:'의자 위 가방을 앞에 둔 측면 투숏. 아델이 모자를 제자리에 놓고 가방으로 시선을 내린다.',
          hand:{모자:[3.29,3.9,.87]},timings:{모자:[.06,.54]},look:{아델:'가방'},minSeconds:2.65,
          events:[beat('place','모자',A,'right',.54,'Brim rests on the desk before Adele looks at the chair.')],
          lockFrame:true,yaw:-50,pitch:8,targetX:4.05,targetY:3.65,targetZ:1.05,span:2.7,fov:47
        }],
        hold('트랑 아델', 'Trang identifies the bag. Adele keeps her gaze on the chair seat.', {directionKO:'트랑이 답하는 동안 아델은 의자에 놓인 가방을 본다.',look:{아델:'가방'}}),
        ['close', A, 'Close on Adele. Her eyes come up from the bag to Trang to ask about ownership.', {directionKO:'아델의 얼굴. 가방에서 트랑으로 눈길을 올리며 주인을 묻는다.',
          lockFrame:true,yaw:-100,pitch:1,targetX:4.03,targetY:3.73,targetZ:1.5,span:1.1,fov:25
        }],
        ['close', T, 'Close on Trang. She meets Adele’s eyes and claims the bag.', {directionKO:'트랑의 얼굴. 아델과 눈을 맞추며 자기 가방이라고 답한다.',
          lockFrame:true,yaw:-35,pitch:1,targetX:3.9,targetY:3.16,targetZ:1.5,span:1.1,fov:25
        }],
        ['insert', '휴대폰', 'Trace Adele’s finger to the phone secured on a selfie stick by the chair. Include the edge of the bag for orientation.', {
          directionKO:'아델의 손끝을 따라 가방 옆 셀카봉에 고정된 휴대폰을 잡는다. 가방 한쪽을 같이 남긴다.',
          act:reach(A),look:{아델:'휴대폰'},
          events:[beat('point','휴대폰',A,'right',.48,'Adele indicates the mounted phone without moving it.')],
          lockFrame:true,yaw:20,pitch:6,targetX:3.68,targetY:4.35,targetZ:1.06,span:1.2,fov:29
        }],
        ['group', '아델 트랑 나디아', 'Adele holds the point as her gaze shifts to Nadia across the aisle. Trang follows.', {directionKO:'휴대폰을 가리킨 아델이 통로 건너 나디아를 바라본다. 트랑의 시선도 따라간다.',act:reach(A),look:{아델:N,나디아:A,트랑:N},
          lockFrame:true,yaw:-35,pitch:3,targetX:4.7,targetY:3.1,targetZ:1.12,span:4,fov:56
        }],
        ['close', N, 'Close on Nadia across the aisle. She claims the phone, watch in hand.', {directionKO:'통로 건너 나디아의 얼굴. 시계를 든 채 자기 휴대폰이라고 답한다.',
          lockFrame:true,yaw:-20,pitch:1,targetX:5.64,targetY:2.49,targetZ:1.46,span:1.3,fov:25
        }],
      ],
    },
    {
      setting: 'cafe', title: '카페',
      layout: 'Long table, fixed seats from left: Zhang Hong, Trang, Nadia, Adele, Lucas. Service from the near aisle. The table starts empty. Two cups in the whole scene: one latte and one amber tea, both carried in by the server. Far right: watch on wood, Trang’s unmarked laptop on chair. Far left: unmarked laptop and lone phone on separate tables. The restroom table stays out of focus until Adele turns there.',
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
        라떼: ['cup', W, null, null, { color: '#bd8962', hand:'right', holderHeight:1.1 }], 홍차: ['cup', W, null, null, { color: '#903e2f', hand:'left', holderHeight:1.1 }],
        시계: ['watch', 7.5, 1.02, .87], 트랑노트북: ['laptop', 8.5, .94, .53],
        노트북: ['laptop', 1.16, .95, .87], 휴대폰: ['phone', 3.44, .95, .87],
        선생님노트북: ['laptop', 8.65, 3.95, .87, { screen: '김 선생님' }],
        손수건: ['cloth', false, null, null, {color:'#eeeeea', width:.18, depth:.14, height:.025}],
      },
      beats: [
        ['wide', '장홍 트랑 나디아 아델 루카스', 'Count five seated friends at an empty table. The server approaches with one tea and one latte.', {directionKO:'왼쪽부터 장홍·트랑·나디아·아델·루카스가 앉는다. 테이블 위에는 아무것도 없다. 직원이 두 잔을 들고 온다.',
          move:{직원:[3.56,4.93,126]},hands:{홍차:'left',라떼:'right'},
          lockFrame:true,yaw:0,pitch:7,targetX:4.5,targetY:3.4,targetZ:1.0,span:7,fov:56
        }],
        ['insert', '홍차', 'The server stops at the near edge, lowers the one amber tea with the left hand in front of Nadia and releases it. The right hand keeps the latte.', {directionKO:'직원이 테이블 앞에 멈춘다. 왼손의 홍차만 나디아 앞에 내려놓고 오른손의 라떼는 그대로 든다.',
          move:{직원:[4.54,4.49,179]},hand:{홍차:[4.34,3.78,.87]},timings:{직원:[.04,.49],라떼:[.04,.49],홍차:[.04,.85]},paths:{홍차:[[.49,4.3,4.12,1.18],[.75,4.34,3.78,.95]]},minSeconds:3,
          events:[beat('place','홍차',W,'left',.85,'Amber tea touches wood and the left fingers withdraw.')],
          lockFrame:true,yaw:-40,pitch:14,targetX:4.42,targetY:3.55,targetZ:1.0,span:1.9,fov:34
        }],
        ['medium', '아델', 'The server takes one step toward Adele. She points to the pale latte still in the server’s right hand.', {directionKO:'직원이 아델 앞으로 한 걸음 옮긴다. 아델이 직원 오른손에 든 연갈색 라떼를 가리킨다.',
          joinNext:true,move:{직원:[5.21,4.44,169]},look:{아델:'라떼',직원:A},act:reach(A),
          events:[beat('point','라떼',A,'right',.66,'Adele singles out the latte before taking it.')],
          lockFrame:true,yaw:0,pitch:2,targetX:5.5,targetY:2.72,targetZ:1.15,span:2.2,fov:34
        }],
        ['ots', '직원 아델', 'The server names the latte. Both hands stay separate.', {joinPrevious:true,joinNext:true,directionKO:'직원이 라떼라고 답한다. 잔은 아직 직원 손에 있다.',
          lockFrame:true,yaw:150,pitch:-3,targetX:5.35,targetY:4.44,targetZ:1.38,span:2.2,fov:34
        }],
        ['two', '아델 직원', 'Adele claims it and opens her right hand below the rim to receive it.', {joinPrevious:true,directionKO:'아델이 자기 것이라고 말하며 잔 아래로 오른손을 내민다.',act:reach(A),joinNext:true,
          lockFrame:true,yaw:30,pitch:4,targetX:5.25,targetY:3.4,targetZ:1.2,span:2.3,fov:39
        }],
        hold('직원 아델', 'Server and Adele meet over the table. Adele secures the lower half, the server lets go, then Adele draws the latte toward her chest.', {directionKO:'직원이 잔을 내밀고 아델이 아래쪽을 잡는다. 직원이 손을 뗀 뒤 아델이 가슴 쪽으로 당긴다.',
          hand:{라떼:A},hands:{라떼:'right'},paths:{라떼:[[.61,5.42,3.52,1.14]]},timings:{라떼:[.04,.91]},joinNext:true,act:reach(W),minSeconds:2.8,joinPrevious:true,
          events:[pass('라떼',W,'right',A,'right',.48,[5.42,3.52,1.14],'Adele grips the lower wall of the latte cup.'),beat('release','라떼',W,'right',.61,'Server releases only after Adele has a secure grip.')]}),
        ['medium', '나디아', 'Nadia indicates the amber tea in front of her. The server returns to her end of the table empty-handed.', {directionKO:'나디아가 자기 앞에 놓인 홍차를 가리킨다. 양손이 빈 직원이 나디아 쪽으로 돌아온다.',
          joinPrevious:true,joinNext:true,move:{직원:[4.51,4.48,178]},act:reach(N),look:{나디아:'홍차'},
          events:[beat('point','홍차',N,'right',.55,'Nadia points at the stationary amber tea.')],
          lockFrame:true,yaw:-25,pitch:4,targetX:4.45,targetY:2.8,targetZ:1.02,span:1.9,fov:34
        }],
        ['medium', '직원', 'The server names the amber tea without touching it. The cup stands in the foreground of the low shot.', {directionKO:'직원이 홍차라고 답한다. 낮은 앵글로 직원의 얼굴과 앞에 그대로 놓인 홍차를 함께 잡는다.', joinPrevious:true,
          lockFrame:true,yaw:150,pitch:-8,targetX:4.42,targetY:4.2,targetZ:1.25,span:1.7,fov:47
        }],
        ['close', '나디아', 'Nadia hesitates and tells the server the tea is not hers.', {directionKO:'나디아가 잠시 머뭇거리다 자기 홍차가 아니라고 말한다.', look:{나디아:W,트랑:'홍차'},
          lockFrame:true,yaw:15,pitch:1,targetX:4.51,targetY:2.72,targetZ:1.1,span:1.15,fov:25
        }],
        ['group', '트랑 직원 나디아', 'Trang notices her empty place and the misplaced cup, then points to her own chest. Nadia turns to her. The tea stays put.', {directionKO:'트랑이 비어 있는 자기 앞자리와 홍차를 번갈아 본 뒤 오른손으로 자기 가슴을 가리킨다. 나디아가 돌아본다. 홍차는 그 자리에 있다.',
          look:{트랑:W,나디아:T},act:{트랑:'gesture'},joinNext:true,
          events:[beat('point',null,T,'right',.49,'Trang points to herself to claim the tea.',{to:T})],
          lockFrame:true,yaw:-40,pitch:14,targetX:3.9,targetY:3.4,targetZ:1.1,span:3.5,fov:47
        }],
        hold('트랑 직원 나디아', 'Follow the single amber tea continuously. The server lifts it from Nadia’s place with the left hand, steps toward Trang and offers it. Trang takes the lower half in her right hand before the server releases.', {directionKO:'직원의 빈 왼손이 나디아 앞 홍차를 집어 든다. 트랑 앞으로 옮겨 내밀고 트랑 오른손이 잡은 뒤 직원이 놓는다. 한 잔의 이동 전부를 보여 준다.',
          hand:{홍차:T},hands:{홍차:'right'},move:{직원:[3.48,4.42,-169]},timings:{직원:[.29,.57],홍차:[.17,.94]},look:{트랑:W,나디아:T},minSeconds:4,joinPrevious:true,
          paths:{홍차:[[.29,4.34,3.78,1.16],[.57,3.43,3.88,1.16],[.69,3.29,3.53,1.12],[.78,3.29,3.53,1.12]]},
          events:[beat('pickup','홍차',W,'left',.17,'Server takes the same tea from the table.'),pass('홍차',W,'left',T,'right',.69,[3.29,3.53,1.12],'Trang secures the base before thanking the server.'),beat('release','홍차',W,'left',.78,'Server opens the left hand and withdraws.')]}),
        ['group', '장홍 트랑 나디아 아델', 'As the server exits, Trang sips her tea once and sets it down. The other friends watch her. Adele still holds the latte below her lips.', {directionKO:'직원이 비킨 뒤 트랑이 홍차를 마신다. 한 모금 마신 잔을 자기 앞에 내려놓는다. 다른 친구들은 트랑을 본다. 아델은 라떼를 들고 있다.',
          move:{직원:hidden(.4,5.48,-80)},timings:{직원:[0,.42],홍차:[.09,.75]},
          hand:{홍차:[3.46,3.39,.87]},hands:{홍차:'right'},
          paths:{홍차:[[.28,3.41,2.88,1.19],[.5,3.41,2.88,1.19]]},
          look:{장홍:T,트랑:15,나디아:T,루카스:T},minSeconds:3.6,joinNext:true,
          events:[beat('contact','홍차',T,'right',.28,'Trang sips from the tea just received.'),beat('place','홍차',T,'right',.75,'Tea rests at Trang’s place.')],
          lockFrame:true,yaw:35,pitch:4,targetX:3.8,targetY:2.9,targetZ:1.02,span:4.2,fov:47
        }],
        ['medium', '아델', 'Before sipping, Adele catches sight of another table. Follow the same latte down to the wood, fingers releasing before she turns away.', {directionKO:'아델이 입 가까이 올린 라떼를 멈춘다. 다른 테이블을 보고 같은 잔을 자기 앞에 내려놓은 뒤 손을 뗀다.',
          hand:{라떼:[5.56,3.39,.87]},timings:{라떼:[.03,.83]},paths:{라떼:[[.21,5.61,2.91,1.13],[.43,5.61,2.91,1.13]]},look:{아델:'시계'},joinPrevious:true,
          events:[beat('place','라떼',A,'right',.83,'Latte comes to rest in front of Adele before her hand leaves it.')],
          lockFrame:true,yaw:85,pitch:2,targetX:5.62,targetY:2.85,targetZ:1.05,span:1.9,fov:34,minSeconds:3.2
        }],
        ['insert', '시계', 'Match Adele’s eyeline. The watch lies on the tabletop and an unmarked laptop rests lower on the adjacent chair seat. Show both support surfaces.', {directionKO:'아델의 시선을 받는다. 탁자 위 손목시계와 그 오른쪽 낮은 의자 위 무표기 노트북을 함께 잡는다.',
          breakBefore:true,
          lockFrame:true,yaw:5,pitch:12,targetX:7.9,targetY:1.0,targetZ:0.85,span:2.0,fov:29
        }],
        ['two', '아델 트랑', 'Adele points first to the watch on wood. Trang follows the indicated line across the aisle.', {directionKO:'아델이 탁자 위 시계를 먼저 가리킨다. 트랑이 손끝 방향을 따라 본다.',
          look:{아델:'시계',트랑:'시계'},act:reach(A),
          events:[beat('point','시계',A,'right',.44,'Adele points across the aisle toward the watch.')],
          lockFrame:true,yaw:30,pitch:3,targetX:4.6,targetY:2.72,targetZ:1.08,span:3.5,fov:47
        }],
        hold('트랑 아델', 'Trang answers that the watch belongs to Lucas. All five students stay seated.', {directionKO:'트랑이 아델 쪽으로 돌아보며 루카스의 시계라고 말한다.'}),
        ['insert', '트랑노트북', 'Adele lowers her pointing line to the chair seat beside that table. The plain closed laptop rests on it.', {directionKO:'아델의 손끝이 낮아진다. 앞서 본 시계 옆 의자로 시선을 내려 무표기 노트북을 잡는다.',
          act:reach(A),look:{아델:'트랑노트북'},
          events:[beat('point','트랑노트북',A,'right',.37,'Adele indicates the laptop on the chair from her seat.')],
          lockFrame:true,yaw:10,pitch:18,targetX:8.5,targetY:0.94,targetZ:0.7,span:1.6,fov:29
        }],
        ['ots', '나디아 트랑', 'Nadia glances at Trang as she identifies the laptop on the chair as Trang’s.', {directionKO:'나디아가 트랑을 흘끗 보며 의자 위 노트북 주인을 알려 준다.',look:{나디아:T},
          lockFrame:true,yaw:-68,pitch:2,targetX:4.45,targetY:2.72,targetZ:1.12,span:1.7,fov:47
        }],
        ['close', '루카스', 'Lucas looks past Zhang Hong toward the far-left table. Hold his puzzled reaction before showing the object.', {directionKO:'루카스가 장홍 너머 왼쪽 빈 탁자를 의아하게 본다.',look:{루카스:'노트북'},
          lockFrame:true,yaw:-55,pitch:1,targetX:6.56,targetY:3.68,targetZ:1.1,span:1.2,fov:25,minSeconds:2.6
        }],
        ['insert', '노트북', 'A second unmarked laptop sits directly on the far-left tabletop. No watch, chair or phone shares its surface.', {directionKO:'왼쪽 빈 탁자 위에 다른 무표기 노트북 한 대가 놓여 있다. 탁자 모서리까지 남긴다.',
          lockFrame:true,yaw:10,pitch:12,targetX:1.2,targetY:0.95,targetZ:0.95,span:1.8,fov:29,minSeconds:2.9
        }],
        ['ots', '루카스 장홍', 'Lucas points across the table to that second laptop and turns to Zhang Hong for an answer.', {directionKO:'루카스가 빈 탁자 위 노트북을 가리키며 맞은편 장홍에게 묻는다.',act:reach(L),look:{루카스:J,장홍:L},
          events:[beat('point','노트북',L,'right',.47,'Lucas points to the unclaimed laptop on wood.')],
          lockFrame:true,yaw:-82,pitch:4,targetX:6.3,targetY:3.62,targetZ:1.0,span:3.4,fov:34
        }],
        ['medium', '장홍', 'Zhang Hong shrugs silently, palms open. Lucas lowers his hand.', {directionKO:'장홍이 말없이 두 손을 펴고 어깨를 으쓱한다. 루카스가 손을 내린다.',act:{장홍:'gesture'},
          lockFrame:true,yaw:48,pitch:2,targetX:2.55,targetY:3.68,targetZ:1.05,span:1.7,fov:34
        }],
        ['insert', '휴대폰', 'Follow Trang’s gaze one table to the right. A phone lies alone, separated from the second laptop by the gap between tables.', {directionKO:'트랑의 시선을 따라 바로 옆 탁자로 옮긴다. 휴대폰 하나만 놓여 있고 두 탁자 사이가 비어 있다.',look:{트랑:'휴대폰'},
          lockFrame:true,yaw:10,pitch:14,targetX:3.44,targetY:0.95,targetZ:0.9,span:1.4,fov:29
        }],
        ['two', '트랑 장홍', 'Trang indicates the phone from her seat. Zhang Hong follows her gesture.', {directionKO:'트랑이 그대로 앉아 옆 탁자의 휴대폰을 가리킨다. 장홍이 그쪽으로 고개를 돌린다.',
          act:reach(T),look:{트랑:'휴대폰',장홍:'휴대폰'},
          events:[beat('point','휴대폰',T,'right',.43,'Trang points at the distant phone without reaching for it.')],
          lockFrame:true,yaw:118,pitch:2,targetX:3.25,targetY:2.85,targetZ:1.1,span:2.0,fov:39
        }],
        hold('장홍 트랑', 'Zhang Hong names the phone and turns back to Trang.', {directionKO:'장홍이 트랑을 보며 휴대폰이라고 답한다.'}),
        ['close', '트랑', 'Trang’s concern grows as she asks what happens if the phone gets stolen.', {directionKO:'트랑이 도난을 걱정하며 장홍에게 되묻는다. 시선 방향을 유지한다.',look:{트랑:J},
          lockFrame:true,yaw:-15,pitch:1,targetX:3.36,targetY:2.72,targetZ:1.1,span:1.1,fov:25
        }],
        ['two', '장홍 트랑', 'Zhang Hong reassures Trang. Let her listen and soften within the same frame.', {directionKO:'장홍이 안심시키는 말과 트랑의 표정이 풀리는 순간을 한 화면에 담는다.',
          lockFrame:true,yaw:43,pitch:2,targetX:2.9,targetY:3.2,targetZ:1.1,span:2.2,fov:34
        }],
        ['insert', '선생님노트북', 'Adele discovers a third laptop beside the restroom doorway. Establish this new table and the small label on the lid, still too far to read.', {directionKO:'아델이 화장실 옆 세 번째 노트북을 발견한다. 문과 탁자가 같이 보이되 겉면 이름표는 아직 읽히지 않는다.',
          look:{아델:'선생님노트북'},
          lockFrame:true,yaw:10,pitch:8,targetX:8.9,targetY:3.4,targetZ:1.05,span:2.9,fov:34,minSeconds:3.3
        }],
        ['wide', '루카스 아델', 'Adele asks about this third laptop. Lucas turns toward the restroom table while still seated.', {directionKO:'아델의 질문에 루카스가 앉은 채 화장실 옆 탁자로 고개를 돌린다.',look:{루카스:'선생님노트북',아델:L},
          lockFrame:true,yaw:-20,pitch:4,targetX:6.9,targetY:3.25,targetZ:1.08,span:4.2,fov:56
        }],
        hold('루카스 아델', 'Lucas stands, steps clear of his chair and walks up the open aisle. Stop beside the new table with both hands off the laptop.', {directionKO:'루카스가 일어나 의자를 벗어나고 빈 통로를 걸어 화장실 옆 탁자에 멈춘다. 노트북에는 손대지 않는다.',
          move:{루카스:[7.68,3.89,90,'standing']},look:{아델:L},minSeconds:3.1}),
        ['insert', '선생님노트북', 'From Lucas’s eyeline bring only the third lid into focus. Its single physical label reads exactly 김 선생님.', {directionKO:'루카스 시점으로 겉면의 이름표 한 장에 초점을 맞춘다. ‘김 선생님’ 네 글자가 분명하게 읽힌다.',
          lockFrame:true,yaw:12,pitch:46,targetX:8.65,targetY:3.95,targetZ:1.02,span:1.1,fov:27,minSeconds:3.4
        }],
        ['medium', '루카스', 'Lucas turns back to the seated group and identifies the teacher as owner. Leave the laptop on its mark.', {directionKO:'루카스가 학생들을 돌아보며 김 선생님의 노트북이라고 알린다. 노트북은 그대로 있다.',look:{루카스:-89},
          lockFrame:true,yaw:-60,pitch:-4,targetX:7.68,targetY:3.89,targetZ:1.42,span:1.7,fov:34
        }],
        ['ots', ['김 선생님', '루카스'], 'The teacher alone exits the restroom, drying both hands with a handkerchief. Lucas turns to notice.', {directionKO:'김 선생님이 손수건으로 두 손을 닦으며 화장실에서 나온다. 루카스가 뒤돌아본다.',
          move:{[K]:enter(8.45,2.83,-48)},look:{루카스:K},hand:{손수건:K},hands:{손수건:'both'},minSeconds:3,
          events:[beat('contact','손수건',K,'both',.56,'The teacher rubs both hands around one cloth.')],
          lockFrame:true,yaw:-22,pitch:2,targetX:8.3,targetY:2.83,targetZ:1.4,span:2.3,fov:34
        }],
        ['close', ['김 선생님'], 'The teacher looks past Lucas and greets the students, keeping the cloth below chest level.', {directionKO:'김 선생님이 손수건을 낮추고 루카스 너머 학생들을 보며 인사한다.',look:{[K]:-71},
          lockFrame:true,yaw:-59,pitch:1,targetX:8.45,targetY:2.83,targetZ:1.5,span:1.3,fov:25
        }],
      ],
    },
    {
      setting: 'canteen', title: '학생 식당',
      layout: 'Canteen: windows behind Nadia, Trang and Lucas. Zhang Hong at the left end, Adele on the near side, teacher at the right end beside Lucas. Five student trays. Zhang Hong’s book lies apart on the left edge. A low tray return stands beyond the left aisle.',
      cast: {
        장홍: [2.14, 2.68, 65], 나디아: [3.54, 1.47, 0], 트랑: [4.76, 1.47, 0],
        루카스: [5.94, 1.47, 0], 아델: [5.55, 4.65, -90], '김 선생님': [8.62, 2.95, -90],
      },
      set: [
        ['table', 4.74, 3.08, 0, 0, 3.28, 1.18, .78, { color: '#e5c6a0' }], chair(2.84, 3.08, 90), chair(3.54, 2.12), chair(4.76, 2.12),
        chair(5.94, 2.12), chair(4.24, 4.04, 180), chair(6.82, 3.08, -90),
        // Red window wall and the perpendicular row of food stalls.
        ...[2.32, 6.32].map(x=>['window', x, .11, .73, 0, 3.11, .12, 1.69]),
        ['counter', 9.53, 3.01, 0, 90, 5.98, .78, .89],
        ...[1.1, 3.02, 4.94].map(y=>panel(9.88, y, .94, .14, 1.68, 1.23, '#263439')),
        panel(9.55, 3.01, 2.16, .85, 5.98, .52, '#805242'),
        panel(.66, 1.43, 0, .97, 2.41, .49, '#e8e3da'),
        ...[.76, 1.5, 2.17].map((y,i)=>panel(.66, y, .49, .49, .46, i === 1 ? .86 : .48, '#739a65')),
        panel(4.12, .42, 0, .52, .54, 3, '#b27f68'),
        ['counter', .97, 4.88, 0, 0, 1.08, .66, .78, {label:'식판 반납대'}],
      ],
      props: {
        식판: ['tray',L,null,null,{hand:'both'}], 트랑식판: ['tray',T,null,null,{hand:'both'}],
        나디아식판: ['tray',N,null,null,{hand:'both'}], 장홍식판: ['tray',J,null,null,{hand:'both'}], 아델식판: ['tray',A,null,null,{hand:'both'}],
        책: ['book', 3.26, 3.18, .87, { screen: '張弘' }],
        떡볶이: ['chopsticks',false,null,null,{state:'empty',holderHeight:1.12}],
        김밥: ['gimbap',false,null,null,{width:.086,depth:.086,height:.064,color:'#33453c'}],
      },
      beats: [
        ['wide', '장홍 나디아 트랑 루카스 아델', 'Five students approach with one tray each supported in both hands. Show red rice cakes, gimbap and yogurt on the trays. Adele walks along the near edge. The teacher’s chair remains empty.', {directionKO:'다섯 학생이 떡볶이·김밥·야쿠르트가 담긴 식판을 한 사람 한 개씩 양손으로 받쳐 든다. 아델은 가까운 통로를 따라 자기 의자 앞으로 온다.',
          move:{아델:[4.24,4.63,180]},joinNext:true,
          lockFrame:true,yaw:4,pitch:7,targetX:4.5,targetY:3.0,targetZ:1.1,span:7.6,fov:56
        }],
        hold('루카스 장홍 트랑 나디아 아델', 'Stagger the landings. Each tray meets the table before both hands release and its owner sits. Adele is on the near side. Leave the right end vacant and Zhang Hong’s book clear of all trays.', {directionKO:'아델부터 차례로 식판 바닥이 상판에 닿은 뒤 두 손을 놓고 앉는다. 오른쪽 끝은 빈자리다. 왼쪽 끝 책과 식판은 떨어져 있다.',
          move:{장홍:seat(2.84,3.08,90),나디아:seat(3.54,2.12),트랑:seat(4.76,2.12),루카스:seat(5.94,2.12),아델:seat(4.24,4.04,180)},
          hand:{식판:[5.94,2.84,.87],트랑식판:[4.76,2.84,.87],나디아식판:[3.54,2.84,.87],장홍식판:[3.49,3.41,.87],아델식판:[4.32,3.45,.87],떡볶이:[5.83,2.76,.97],김밥:[4.64,2.78,.97]},
          timings:{아델식판:[.01,.23],아델:[.05,.35],장홍식판:[.15,.37],장홍:[.06,.36],나디아식판:[.29,.51],나디아:[.33,.63],트랑식판:[.43,.65],트랑:[.47,.77],식판:[.57,.79],루카스:[.61,.94],김밥:[.65,.87],떡볶이:[.79,.97]},
          minSeconds:5.3,joinPrevious:true,
          events:[beat('place','아델식판',A,'both',.23,'Adele settles her tray first.'),beat('place','장홍식판',J,'both',.37,'Zhang Hong sets his tray clear of his book.'),beat('place','나디아식판',N,'both',.51,'Nadia releases her level tray.'),beat('place','트랑식판',T,'both',.65,'Trang’s tray rests on the wood.'),beat('place','식판',L,'both',.79,'Lucas releases last, his utensils resting on the tray.')]}),
        ['group', ['김 선생님', '루카스'], 'The teacher approaches from the serving counter and takes the empty chair beside Lucas. The students stay seated and their trays remain still.', {directionKO:'김 선생님이 배식대 쪽에서 걸어와 루카스 옆 오른쪽 끝 빈자리에 앉는다. 다섯 식판은 그대로 둔다.',
          move:{[K]:seat(6.82,3.08,-90)},look:{루카스:K,트랑:K},minSeconds:3.3,
          lockFrame:true,yaw:-70,pitch:2,targetX:6.5,targetY:2.85,targetZ:1.12,span:2.9,fov:63
        }],
        hold([K,L,T], 'The seated teacher smiles at the students before anyone reaches for food.', {directionKO:'자리에 앉은 선생님이 학생들을 둘러보며 웃는다. 학생들은 인사를 듣고 식사를 시작한다.'}),
        ['insert', '식판', 'Follow Lucas’s right hand to the pair of chopsticks on his tray. The tips close on one red rice cake and lift it clear. Keep the tray and loaded tips in the same frame.', {directionKO:'루카스가 오른손으로 식판 위 젓가락 한 쌍을 든다. 양 끝으로 빨간 떡 하나를 집어 식판 위로 들어 올린다.',
          ...take('떡볶이',L),hands:{떡볶이:'right'},look:{루카스:16},state:{떡볶이:'loaded'},stateAt:{떡볶이:.51},timings:{떡볶이:[.18,.91]},
          paths:{떡볶이:[[.31,5.83,2.73,1.01],[.51,5.73,2.8,.97],[.72,5.94,2.63,1.11]]},minSeconds:3,joinNext:true,
          events:[beat('pickup','떡볶이',L,'right',.18,'Lucas takes the empty pair of chopsticks from his tray.'),beat('load','떡볶이',L,'right',.51,'Both tips secure one red rice cake before rising.')],
          lockFrame:true,yaw:-20,pitch:20,targetX:5.85,targetY:2.68,targetZ:1.0,span:1.4,fov:34
        }],
        ['ots', ['루카스', '김 선생님'], 'Lucas asks about the single red piece held between the tips. The teacher follows his gaze. The bite has not happened yet.', {directionKO:'루카스가 젓가락 끝에 빨간 떡 한 개를 그대로 들고 묻는다. 선생님이 떡을 내려다본다.',
          look:{루카스:K,[K]:'떡볶이'},joinPrevious:true,joinNext:true,
          lockFrame:true,yaw:22,pitch:2,targetX:6.05,targetY:2.12,targetZ:1.1,span:1.8,fov:39
        }],
        ['medium', ['김 선생님'], 'The teacher names the dish and fans one hand by the mouth to signal heat. Lucas holds the same piece clear of his lips.', {directionKO:'선생님이 떡볶이라고 알려 주며 손으로 입가에 부채질한다. 루카스는 겁먹은 채 떡을 입에서 떼어 들고 있다.',
          act:{[K]:'gesture'},joinPrevious:true,joinNext:true,
          lockFrame:true,yaw:-100,pitch:1,targetX:6.7,targetY:3.0,targetZ:1.1,span:1.9,fov:34
        }],
        ['close', '루카스', 'Show one uninterrupted bite in a tight frontal view. Loaded tips approach, lips close on the red piece, empty tips withdraw. Keep Lucas’s hand, mouth and utensil in frame throughout.', {directionKO:'루카스의 입과 오른손을 한 화면에 둔다. 떡이 입에 닿고 입술이 닫힌 뒤 빈 젓가락이 빠져나오는 순서를 끊지 않는다.',
          look:{루카스:17},act:reach(L),hands:{떡볶이:'right'},state:{떡볶이:'empty'},stateAt:{떡볶이:.58},
          timings:{떡볶이:[.18,.91]},paths:{떡볶이:[[.48,5.86,2.34,1.12],[.58,5.86,2.31,1.12],[.76,5.94,2.51,1.1]]},
          minSeconds:3,joinPrevious:true,joinNext:true,
          events:[beat('bite','떡볶이',L,'right',.58,'Lips close on the rice cake, then both empty tips retreat.')],
          lockFrame:true,yaw:10,pitch:1,targetX:5.92,targetY:2.2,targetZ:1.08,span:1.5,fov:29
        }],
        hold(L, 'Lucas finishes chewing and smiles before reacting. Keep the empty chopsticks lowered in his right hand.', {directionKO:'씹고 난 루카스가 안도하며 웃고 감탄한다. 빈 젓가락은 오른손에 낮춰 든 채다.',act:{루카스:'react'},joinPrevious:true}),
        ['two', ['김 선생님', '루카스'], 'The teacher models the Korean expression. While listening, Lucas lays the empty pair back on his own tray and releases it.', {directionKO:'선생님이 한국어 표현을 들려준다. 루카스가 들으면서 빈 젓가락을 자기 식판에 내려놓는다.',
          hand:{떡볶이:[5.83,2.76,.97]},timings:{떡볶이:[.12,.71]},minSeconds:2.25,
          events:[beat('place','떡볶이',L,'right',.71,'Empty chopsticks rest together on Lucas’s tray.')],
          lockFrame:true,yaw:-35,pitch:3,targetX:6.38,targetY:2.6,targetZ:1.08,span:2.4,fov:34
        }],
        hold([L,K], 'Lucas repeats the expression to the teacher. Neither reaches for another bite.', {directionKO:'루카스가 선생님 얼굴을 보며 따라 한다. 젓가락은 식판에 남는다.'}),
        ['medium', '트랑', 'Trang points above the gimbap on her own tray. The teacher looks across Lucas to the roll. It stays on the tray.', {directionKO:'트랑이 자기 식판의 김밥을 오른손으로 가리킨다. 선생님이 루카스 너머 그 김밥으로 시선을 옮긴다.',
          look:{트랑:K,[K]:'김밥'},act:reach(T),joinNext:true,
          events:[beat('point','김밥',T,'right',.41,'Trang indicates one gimbap slice without lifting it yet.')],
          lockFrame:true,yaw:30,pitch:3,targetX:4.8,targetY:2.25,targetZ:1.03,span:1.9,fov:34
        }],
        ['close', ['김 선생님'], 'The teacher names the gimbap. Trang looks back to the same slice.', {directionKO:'선생님이 김밥이라고 답한다. 트랑이 방금 가리킨 한 알을 내려다본다.',look:{트랑:'김밥',[K]:T},joinPrevious:true,joinNext:true,
          lockFrame:true,yaw:-85,pitch:1,targetX:6.82,targetY:3.08,targetZ:1.1,span:1.2,fov:25
        }],
        ['close', '트랑', 'Trang repeats the word, pinches one gimbap slice in her right hand and lifts it to her lips. Show the bite and empty fingers coming away before her response.', {directionKO:'트랑이 단어를 따라 하고 오른손으로 김밥 한 알을 집어 먹는다. 입을 닫은 뒤 빈손을 내리고 맛을 말한다.',
          hand:{김밥:false},hands:{김밥:'right'},act:reach(T),look:{트랑:12},timings:{김밥:[.22,.63]},paths:{김밥:[[.39,4.63,2.57,1.06],[.58,4.79,2.31,1.1],[.63,4.79,2.28,1.09],[1,4.79,2.28,1.09]]},
          minSeconds:4.2,joinPrevious:true,
          events:[beat('pickup','김밥',T,'right',.22,'Trang pinches one slice by hand.'),beat('bite','김밥',T,'right',.63,'The slice passes her lips before empty fingers withdraw.')],
          lockFrame:true,yaw:10,pitch:1,targetX:4.76,targetY:2.2,targetZ:1.08,span:1.45,fov:29
        }],
        ['wide', '장홍 아델 루카스 나디아 트랑', 'After lunch, Zhang Hong grips both tray edges, rises and leads down the left aisle. Adele and Lucas follow in sequence, each carrying one level tray. The book stays on the table.', {directionKO:'식사 뒤 장홍이 먼저 양손으로 식판을 들어 왼쪽 통로로 간다. 아델과 루카스도 차례로 일어난다. 장홍의 책은 탁자에 남는다.',
          move:{장홍:[1.52,4.06,-34,'standing'],아델:[3.07,4.84,-76,'standing'],루카스:[6.8,1.77,76,'standing']},
          hand:{장홍식판:J,아델식판:A,식판:L},support:{떡볶이:'식판'},hands:{장홍식판:'both',아델식판:'both',식판:'both'},
          timings:{장홍식판:[.08,.75],장홍:[.15,.75],아델식판:[.21,.87],아델:[.28,.87],식판:[.34,.98],떡볶이:[.34,.98],루카스:[.41,.98]},
          minSeconds:4.75,joinNext:true,
          events:[beat('pickup','장홍식판',J,'both',.08,'Zhang Hong raises his tray, leaving the book behind.'),beat('pickup','아델식판',A,'both',.21,'Adele lifts her tray by both sides.'),beat('pickup','식판',L,'both',.34,'Lucas takes his tray with the empty utensils resting on it.')],
          lockFrame:true,yaw:0,pitch:10,targetX:4.3,targetY:3.31,targetZ:1.05,span:8.6,fov:56
        }],
        hold('트랑 나디아', 'Trang and Nadia rise with both hands on their own trays. Stop them beside the left end while the others move on.', {directionKO:'트랑과 나디아도 각자 식판을 양손으로 든 채 일어난다. 먼저 간 학생들이 통로를 비우면 두 사람은 탁자 왼쪽에서 멈춘다.',
          move:{트랑:[4.14,1.76,-35,'standing'],나디아:[3.06,2.06,12,'standing'],아델:[2.46,5.32,-45],루카스:[8.16,2.04,55]},
          hand:{트랑식판:T,나디아식판:N},support:{떡볶이:'식판'},hands:{트랑식판:'both',나디아식판:'both'},timings:{나디아식판:[.12,.78],나디아:[.21,.78],트랑식판:[.25,.94],트랑:[.35,.94]},minSeconds:3.3,joinPrevious:true,
          events:[beat('pickup','나디아식판',N,'both',.12,'Nadia takes her own tray.'),beat('pickup','트랑식판',T,'both',.25,'Trang follows with a two-handed grip.')]}),
        ['two', '트랑 나디아', 'Trang notices the forgotten book. Both women look down, their hands still occupied by trays.', {directionKO:'트랑이 두고 간 책을 발견하고 묻는다. 두 사람은 양손에 식판을 든 채 눈으로만 책을 확인한다.',
          look:{트랑:'책',나디아:'책'},
          lockFrame:true,yaw:8,pitch:3,targetX:3.6,targetY:1.95,targetZ:1.22,span:2.6,fov:39
        }],
        ['insert', '책', 'Read the cover from Nadia’s eyeline. The exact two characters 張弘 are legible on the same book lying flat. Neither hand reaches in yet.', {directionKO:'나디아 시점으로 놓인 책 표지의 ‘張弘’ 두 글자를 확인한다. 아직 책에 손대지 않는다.',
          lockFrame:true,yaw:12,pitch:52,targetX:3.26,targetY:3.18,targetZ:0.94,span:1.3,fov:27
        }],
        ['medium', '나디아', 'Keep tray, book and both hands visible. Nadia sets her tray down with both hands, releases it, then grips the book in her free right hand and looks up at Zhang Hong.', {directionKO:'식판과 책을 함께 잡는다. 나디아가 식판을 양손으로 탁자에 내려놓고 두 손을 뗀 뒤 오른손으로 책을 집어 장홍을 찾는다.',
          hand:{책:N,나디아식판:[3.64,2.77,.87]},hands:{책:'right'},move:{나디아:[2.84,2.54,43]},look:{나디아:J},act:reach(N),
          timings:{나디아식판:[.03,.31],나디아:[.33,.53],책:[.64,.92]},paths:{책:[[.73,3.2,3.14,1.09],[.83,2.82,3.03,1.17]]},minSeconds:4.35,
          events:[beat('place','나디아식판',N,'both',.31,'Tray reaches the table clear of the book.'),beat('release','나디아식판',N,'both',.38,'Both hands leave the supported tray.'),beat('pickup','책',N,'right',.64,'Nadia grips the marked book only after freeing both hands.')],
          lockFrame:true,yaw:22,pitch:8,targetX:3.1,targetY:2.6,targetZ:1.15,span:2.7,fov:39
        }],
        ['ots', '나디아 장홍', 'Zhang Hong sets his tray on the return counter and frees both hands. Nadia rounds the left end of the table holding the book and catches up with him.', {directionKO:'장홍은 반납대에 식판을 내려놓는다. 나디아가 오른손에 책을 들고 탁자 왼쪽 끝을 돌아 장홍에게 다가간다.',
          move:{나디아:[1.85,3.26,-24],장홍:[1.16,4.32,-18]},hand:{장홍식판:[.97,4.88,.87]},timings:{장홍:[.03,.28],장홍식판:[.03,.43],나디아:[.07,.93],책:[.07,.93]},minSeconds:3.25,joinNext:true,
          events:[beat('place','장홍식판',J,'both',.43,'Zhang Hong releases the tray onto the return counter before turning.')],
          lockFrame:true,yaw:-8,pitch:5,targetX:1.75,targetY:3.3,targetZ:1.18,span:3.1,fov:47
        }],
        ['two', '나디아 장홍', 'When Nadia calls, Zhang Hong turns with empty hands. She offers the marked book cover up and keeps her grip as he reaches.', {directionKO:'이름을 듣고 빈손의 장홍이 돌아선다. 나디아가 표지가 위로 오게 책을 내밀고 장홍이 받기 전까지 놓지 않는다.',
          act:reach(N),joinPrevious:true,joinNext:true,
          events:[beat('grip','책',N,'right',.74,'Nadia offers the cover-up book while keeping her grip.')],
          lockFrame:true,yaw:57,pitch:2,targetX:1.5,targetY:3.79,targetZ:1.32,span:2.4,fov:39
        }],
        hold('장홍 나디아', 'Zhang Hong grips the opposite edge. Only then does Nadia open her fingers. Keep the whole handoff visible as he thanks her.', {directionKO:'장홍이 오른손으로 책 반대쪽을 잡은 뒤 나디아가 손을 뗀다. 책을 받은 장홍이 인사한다.',
          hand:{책:J},hands:{책:'right'},timings:{책:[.09,.88]},paths:{책:[[.57,1.51,3.79,1.21]]},minSeconds:2.7,joinPrevious:true,
          events:[pass('책',N,'right',J,'right',.43,[1.51,3.79,1.21],'Zhang Hong secures the opposite edge.'),beat('release','책',N,'right',.57,'Nadia releases once Zhang Hong supports the book.')]}),
        hold('장홍 나디아', 'Zhang Hong winks, holding the returned book. Nadia smiles shyly, hands empty. Keep both reactions in the same shot.', {directionKO:'장홍이 돌려받은 책을 든 채 윙크한다. 빈손인 나디아가 수줍게 웃는 반응까지 한 구도에 담는다.',act:{나디아:'react'}}),
      ],
    },
    {
      setting: 'library', title: '열람실', axisYaw: 13,
      layout: 'Keep the same reading room. After the shelf, Nadia, Trang and Siu sit left to right at the window. The two readers bring the navy and brick-red books to the window table, where the teal Korean and black engineering books already lie. From then on the table has exactly four books in that order. A bag flanks each end. The watch rests across the aisle at a separate desk.',
      cast: { 나디아: [1.56, 3.47, -90], 트랑: [1.79, 1.86, -90], 시우: hidden(8.46, .81, -35) },
      set: [
        ['door', 8.53, .17], ['shelf', .7, 2.62, 0, 90, 3.66, .51, 2.08],
        ['desk', 5.06, 3.56, 0, 0, 4.45, .88, .70, { color: cream }],
        chair(3.74, 2.76, 0, '#7faea1'), chair(5.06, 2.76, 0, '#607585'),
        chair(6.38, 2.76, 0, '#7faea1'), ['desk', 8.72, 3.56, 0, 0, 1.65, .85, .70, { color: cream }],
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
        나디아책: ['book', 1.07, 3.47, 1.18, { color: '#283f68', state: 'closed' }],
        트랑책: ['book', 1.07, 1.86, 1.18, { color: '#ab4639', state: 'closed' }],
        나디아가방: ['bag', 3.06, 2.75, 0], 필통: ['case', 4.67, 3.42, .79],
        한국어교재: ['book', 5.78, 3.33, .79, { screen: '한국어', color: '#188a88', state: 'closed', holderHeight: 1.02 }],
        전공서적: ['book', 6.38, 3.33, .79, { screen: '기계공학', color: '#202229', state: 'closed' }],
        시우가방: ['bag', 7.11, 2.7, 0], 휴대폰: ['phone', 6.86, 3.49, .79], 시계: ['watch', 8.62, 3.51, .79],
      },
      beats: [
        ['wide', '트랑 나디아', 'Start in the quiet reading room. See both readers at the left shelf and the window desk beyond.', {directionKO: '고요한 열람실. 왼쪽 서가 앞 두 사람 너머로 창가 긴 책상과 빈 의자들을 잡는다.',
          lockFrame:true,yaw:55,pitch:3,targetX:2.6,targetY:2.7,targetZ:1.2,span:5.2,fov:56
        }],
        ['two', '트랑 나디아', 'Nadia pulls the navy book clear first. Trang draws out the brick-red book. Show both grips and the spines leaving the shelf, then their curious looks at the covers.', {directionKO: '서가에서 나디아는 남색 책, 트랑은 벽돌색 책을 차례로 빼 든다. 책등이 선반을 벗어난 뒤 두 사람이 표지를 살핀다.',
               
          hand: { 트랑책: T, 나디아책: N }, hands: { 트랑책: 'both', 나디아책: 'both' },
          act: { 트랑: 'reach', 나디아: 'reach' }, look: { 트랑: -38, 나디아: -42 }, minSeconds: 3.3,
          timings: { 나디아책: [.16, .66], 트랑책: [.32, .82] },
          events: [beat('pickup','나디아책',N,'both',.16,'Grip the navy spine before sliding it clear.'),
            beat('pickup','트랑책',T,'both',.32,'Pull only the brick-red volume free.')],
          lockFrame:true,yaw:40,pitch:4,targetX:1.6,targetY:2.67,targetZ:1.3,span:2.8,fov:47
        }],
        ['wide', '나디아 트랑', 'Time cut. Seated at left, Nadia lays down the navy volume. Trang places her brick-red one at center. Both open their copies and read. A closed teal Korean course book and a closed black engineering volume are already beside the vacant right seat.', {directionKO: '잠시 후 창가. 나디아가 왼쪽에 남색 책을, 트랑이 가운데에 벽돌색 책을 놓고 펼쳐 읽는다. 오른쪽 빈자리 쪽에는 청록색 한국어 교재와 검은 전공서가 나란히 닫혀 있다.',
          jump: 'actors', minSeconds: 3.6, move: { 트랑: seat(5.06, 2.76), 나디아: seat(3.74, 2.76) },
          hand: { 트랑책: [5.06, 3.38, .79], 나디아책: [3.74, 3.38, .79] }, state: { 트랑책: 'open', 나디아책: 'open' },
          paths: { 나디아책: [[0, 3.74, 3.08, .97], [.27, 3.74, 3.38, .79]], 트랑책: [[0, 5.06, 3.08, .97], [.33, 5.06, 3.38, .79]] },
          events: [beat('place','나디아책',N,'both',.27,'Rest the navy volume flat.'),
            beat('place','트랑책',T,'both',.33,'Rest the brick-red volume flat.'),
            beat('open','나디아책',N,'left',.51,'Open the navy cover in place.'),
            beat('open','트랑책',T,'left',.6,'Open the brick-red cover in place.'),
            beat('release','나디아책',N,'both',.71,'Leave the navy book open on the desk.'),
            beat('release','트랑책',T,'both',.79,'Leave the brick-red book open on the desk.')],
          lockFrame:true,yaw:0,pitch:8,targetX:5.06,targetY:2.85,targetZ:0.95,span:5.2,fov:56
        }],
        ['group', '시우 트랑', 'Siu comes from the right doorway along the clear aisle behind the chairs. He smiles on recognizing them. Trang lifts her eyes to him.', {directionKO: '시우가 오른쪽 문에서 의자 뒤 통로로 다가오다 두 사람을 알아보고 웃는다. 트랑이 고개를 들어 올려다본다.',
          move: { 시우: enter(6.83, 2.14, -70) }, look: { 트랑: 62, 나디아: 68 },
          lockFrame:true,yaw:-50,pitch:0,targetX:6.4,targetY:2.35,targetZ:1.3,span:3.0,fov:47
        }],
        ['medium', '시우', 'Still standing, Siu smiles down toward the seated readers on his left and greets them quietly.', {directionKO: '빈 의자 뒤에 선 시우가 왼쪽 아래 두 사람을 향해 밝게 웃으며 낮은 목소리로 인사한다.', look: { 시우: -77 },
          lockFrame:true,yaw:-45,pitch:-7,targetX:6.83,targetY:2.14,targetZ:1.45,span:1.6,fov:34
        }],
        ['two', '트랑 나디아', 'Trang answers warmly toward frame right. Keep both open books in the foreground.', {directionKO: '트랑이 반갑게 답한다. 두 사람 시선은 오른쪽 위, 펼친 책은 화면 하단에 둔다.', look: { 트랑: 65, 나디아: 65 },
          lockFrame:true,yaw:40,pitch:8,targetX:4.4,targetY:2.76,targetZ:1.08,span:2.2,fov:39
        }],
        hold('나디아 트랑', 'Nadia greets Siu along the same eyeline. Trang leaves room for him on the right.', {directionKO: '같은 구도에서 나디아가 시우에게 인사한다. 트랑은 오른쪽 자리를 비워 둔다.', look: { 트랑: 59, 나디아: 65 }}),
        ['group', '시우 트랑 나디아', 'Siu settles into the empty right chair. Nadia’s bag stands on the floor at the near left, and all four books stay on the desk.', {directionKO:'시우가 오른쪽 빈 의자에 앉는다. 왼쪽 앞의 가방부터 나디아·트랑·시우까지 책상을 따라 깊이로 잡는다.', move: { 시우: seat(6.38, 2.76, -49) }, act: { 시우: 'sit' },
          lockFrame:true,yaw:-50,pitch:14,targetX:4.9,targetY:2.6,targetZ:0.65,span:4.2,fov:56
        }],
        ['close', '시우', 'Siu looks past Trang to the floor bag on the far left. Nadia follows his gaze.', {directionKO: '시우가 트랑 너머 맨 왼쪽 바닥의 가방을 본다. 나디아도 자기 옆을 내려다본다.', look: { 시우: -88, 나디아: -77 },
          lockFrame:true,yaw:-50,pitch:1,targetX:6.38,targetY:2.76,targetZ:1.1,span:1.2,fov:25
        }],
        ['medium', '나디아', 'Nadia looks back at Siu to claim the left bag. Neither bag moves.', {directionKO: '나디아가 시우를 돌아보며 대답한다. 양쪽 가방은 그대로 둔다.', look: { 나디아: 66, 시우: -67 },
          lockFrame:true,yaw:35,pitch:2,targetX:3.74,targetY:2.76,targetZ:1.05,span:1.7,fov:34
        }],
        ['insert', '필통', 'Siu points with his right index finger across the desk toward the animal pencil case beside the brick-red book. Keep air between fingertip and case.', {directionKO: '시우가 오른손 검지로 트랑 책 왼쪽 동물 모양 필통을 가리킨다. 손끝과 필통이 떨어져 보이게 잡는다.',
          look: { 시우: -65, 트랑: -33 }, act: reach(S),    
          events: [beat('point','필통',S,'right',.49,'Indicate the case from a distance and leave it on the desk.')],
          lockFrame:true,yaw:-60,pitch:5,targetX:5.1,targetY:3.15,targetZ:1.0,span:2.0,fov:47
        }],
        ['medium', '트랑', 'Trang identifies the case. Siu draws the pointing hand back empty.', {directionKO: '트랑이 필통을 보며 답한다. 시우가 빈손을 거둔다.', look: { 트랑: -31, 시우: -57 },
          lockFrame:true,yaw:15,pitch:2,targetX:5.02,targetY:2.8,targetZ:1.05,span:1.6,fov:34
        }],
        ['medium', '시우', 'Start on the two closed covers. Siu grips the teal course book between their seats and raises it with both hands. Keep the black engineering volume flat, closed and visible on its right.', {directionKO: '나란히 닫힌 두 권에서 시작한다. 시우가 트랑과 자기 사이의 청록색 교재만 양손으로 집어 올린다. 오른쪽 검은 전공서는 상판에 둔다.',
          ...take('한국어교재', S), hands: { 한국어교재: 'both' }, timings: { 한국어교재: [.29, .89] }, joinNext: true,
          look: { 시우: -28 },      
          events: [beat('pickup','한국어교재',S,'both',.29,'Both hands close on the teal edges before lifting. The black book stays down.')],
          lockFrame:true,yaw:-30,pitch:14,targetX:6.2,targetY:2.95,targetZ:1.03,span:2.1,fov:34
        }],
        ['insert', '한국어교재', 'Match on the teal spine. Siu supports it with his left hand, opens the cover and fans the pages with his right thumb. Let the uneven handwritten Hangul come to rest in focus.', {directionKO: '청록색 책등 위치를 이어 받는다. 시우가 왼손으로 받치고 오른손으로 표지를 연 뒤 엄지로 책장을 넘긴다. 서툰 손글씨에서 멈춘다.',
          act: reach(S),    state: { 한국어교재: 'open' }, joinPrevious: true, minSeconds: 3,
          events: [beat('open','한국어교재',S,'right',.28,'The cover rotates around the supported teal spine.'),
            beat('contact','한국어교재',S,'right',.61,'Thumb fans the pages, stopping on handwritten Korean.')],
          lockFrame:true,yaw:-5,pitch:38,targetX:6.2,targetY:3.1,targetZ:1.07,span:1.0,fov:27
        }],
        ['close', '시우', 'A smile escapes as Siu lifts his eyes to Trang. Keep the open teal book supported below his chin.', {directionKO: '시우가 청록색 교재를 펼쳐 든 채 피식 웃는다. 책 위로 트랑을 바라본다.', look: { 시우: -57 },
          lockFrame:true,yaw:-40,pitch:9,targetX:6.38,targetY:2.8,targetZ:1.1,span:1.35,fov:25
        }],
        hold(S, 'Siu asks whose book it is while keeping both hands under the same open volume.', {directionKO: '시우가 펼친 교재를 양손에 그대로 받치고 주인을 묻는다.'}),
        ['ots', '트랑 시우', 'Trang claims the book. Keep the open teal edges visible between them, still in Siu’s hands.', {directionKO: '트랑이 시우가 든 교재를 보며 자기 책이라고 답한다. 둘 사이로 청록색 표지가 보인다.',  look: { 트랑: 55, 시우: -55 },
          lockFrame:true,yaw:72,pitch:2,targetX:5.1,targetY:2.7,targetZ:1.12,span:1.9,fov:47
        }],
        ['ots', '시우 트랑', 'Siu compliments her. Let Trang register the compliment before he looks down to the desk.', {directionKO: '시우가 칭찬한다. 트랑의 표정을 한 박자 받은 뒤 시우가 책상으로 시선을 내린다.', look: { 트랑: 55, 시우: -23 },
          lockFrame:true,yaw:-72,pitch:2,targetX:6.35,targetY:2.7,targetZ:1.12,span:1.9,fov:47
        }],
        ['medium', '시우', 'In one uninterrupted view Siu closes the teal course book, sets it flat on its original left mark and lifts both hands clear. Only then does he open the one black engineering volume to its right in place and begin reading. Keep exactly four books at the table.', {directionKO: '한 화면에서 청록색 교재를 덮어 원래 왼쪽 자리에 놓는다. 양손이 완전히 떨어진 뒤 오른쪽 검은 기계공학 전공서 한 권만 제자리에서 펼쳐 읽는다. 책은 총 네 권이다.',
          hand: { 한국어교재: [5.78, 3.33, .79] }, state: { 한국어교재: 'closed', 전공서적: 'open' },
          timings: { 한국어교재: [.2, .43] }, look: { 시우: 0, 트랑: 0 }, act: reach(S),       minSeconds: 4.8,
          events: [beat('close','한국어교재',S,'both',.16,'Fold the teal covers shut while supporting the spine.'),
            beat('place','한국어교재',S,'both',.43,'Restore the closed teal book flat to its original mark.'),
            beat('release','한국어교재',S,'both',.52,'Show both hands clear of the teal cover before changing books.'),
            beat('grip','전공서적',S,'left',.68,'Catch the outer edge of the sole black cover.'),
            beat('open','전공서적',S,'left',.84,'Pivot that cover open on the desk. Leave this volume open through the scene.')],
          lockFrame:true,yaw:8,pitch:26,targetX:6.1,targetY:3.1,targetZ:0.98,span:2.1,fov:34
        }],
        ['close', '트랑', 'From her own open brick-red book Trang steals two short looks toward Siu reading on her right.', {directionKO: '트랑이 자기 벽돌색 책을 읽다 오른쪽에서 전공서를 보는 시우에게 두 번 짧게 눈길을 준다.', look: { 트랑: 59 },
          lockFrame:true,yaw:45,pitch:1,targetX:5.06,targetY:2.76,targetZ:1.1,span:1.1,fov:25
        }],
        ['two', '트랑 시우', 'Siu catches her eye. Hold their mutual glance, then Trang feigns casual interest in the objects beside him. The black engineering book stays open.', {directionKO: '두 사람 눈이 마주친다. 트랑이 태연한 척 시우 옆으로 시선을 돌린다. 검은 전공서는 계속 펼쳐져 있다.',  look: { 트랑: 67, 시우: -62 },
          lockFrame:true,yaw:0,pitch:2,targetX:5.72,targetY:2.76,targetZ:1.1,span:2.3,fov:29
        }],
        ['two', '트랑 시우', 'Trang points down past Siu to his bag on the floor at the far right. Include the bag beneath the desk edge and keep her arm short of him.', {directionKO: '트랑이 왼손으로 시우 오른쪽 바닥의 가방을 가리킨다. 손이 시우에게 닿지 않도록 상판 아래 가방까지 잡는다.',
          look: { 트랑: 79, 시우: 73 }, act: reach(T),     
          events: [beat('point','시우가방',T,'left',.47,'Point downward to the right floor bag without touching Siu.')],
          lockFrame:true,yaw:30,pitch:3,targetX:6.2,targetY:2.8,targetZ:0.85,span:3.0,fov:47
        }],
        hold('시우 트랑', 'Siu confirms that the right bag is his. Trang lowers her hand.', {directionKO: '시우가 트랑을 향해 답한다. 트랑은 가방을 가리키던 손을 내린다.', look: { 시우: -64, 트랑: 65 }}),
        ['two', '트랑 시우', 'Trang directs her left index finger higher, toward the phone lying to the right of the open black book. Keep the phone stationary.', {directionKO: '이번에는 트랑이 왼손 검지를 상판 높이로 들어 검은 전공서 오른쪽 휴대폰을 가리킨다. 휴대폰은 움직이지 않는다.',
          act: reach(T), look: { 트랑: 66, 시우: 35 },     
          events: [beat('point','휴대폰',T,'left',.46,'Indicate the phone on the desktop, well above the bag.')],
          lockFrame:true,yaw:68,pitch:8,targetX:6.3,targetY:3.2,targetZ:0.97,span:2.0,fov:47
        }],
        ['close', '시우', 'Siu answers with a look back to Trang. The phone stays beside the open engineering book.', {directionKO: '시우가 트랑을 돌아보며 답한다. 펼친 전공서 옆 휴대폰은 그대로 둔다.', look: { 트랑: 60, 시우: -57 },
          lockFrame:true,yaw:-25,pitch:1,targetX:6.38,targetY:2.76,targetZ:1.1,span:1.2,fov:25
        }],
        ['medium', '트랑', 'Trang brightens as she spots the watch across the aisle. See her shoulder, elbow and pointing left hand together. Complete her gesture toward the separate desk at frame right before cutting.', {directionKO: '트랑의 눈이 반짝인다. 어깨와 팔꿈치, 왼손을 함께 보이며 오른쪽 통로 건너 옆줄을 가리키는 동작을 끝낸다.',
          act: reach(T), look: { 트랑: 78, 시우: 62 },   joinNext: true,
          events: [beat('point','시계',T,'left',.71,'Point across the aisle from the seat. The watch stays about 3.6 metres away.')],
          lockFrame:true,yaw:40,pitch:1,targetX:5.25,targetY:2.76,targetZ:1.08,span:2.0,fov:34
        }],
        ['insert', '시계', 'Cut along the eyeline to the watch resting alone on the next desk. Include the open aisle and the edge of the near desk at frame left. Trang asks off camera. Keep the insert free of hands.', {directionKO: '시선 끝 옆줄 책상의 시계를 잡는다. 왼쪽에 앞 책상 끝과 통로를 함께 남긴다. 트랑 질문은 화면 밖에서 들리고 손은 인서트에 들어오지 않는다.',
               joinPrevious: true,
          lockFrame:true,yaw:8,pitch:14,targetX:8.45,targetY:3.51,targetZ:0.88,span:1.7,fov:29
        }],
        ['medium', '시우', 'Siu identifies Jun-young as the owner. Trang listens with her hand down. The teal book is shut and the black one remains open.', {directionKO: '다시 두 사람. 트랑이 손을 내린 채 듣고 시우가 준영의 시계라고 답한다. 청록 교재는 닫혀 있고 검은 전공서는 펼쳐져 있다.',
           look: { 시우: -55, 트랑: 60 },
          lockFrame:true,yaw:-62,pitch:1,targetX:6.38,targetY:2.76,targetZ:1.08,span:1.5,fov:29
        }],
        ['medium', '나디아', 'Nadia scans the reading room for Jun-young and turns to Siu with her question.', {directionKO: '나디아가 준영을 찾아 열람실을 둘러보다 오른쪽의 시우에게 묻는다.', look: { 나디아: 60 }, act: { 나디아: 'turn' },
          lockFrame:true,yaw:20,pitch:1,targetX:3.74,targetY:2.76,targetZ:1.08,span:1.6,fov:34
        }],
        ['group', '시우 트랑 나디아', 'Siu turns toward the window and points out to the sports field. Both readers follow the line of his finger, still seated. Hold the direction into the next scene.', {directionKO: '시우가 창문 쪽으로 돌아 운동장을 가리킨다. 두 사람도 앉은 채 그 방향을 본다. 운동장으로 넘어갈 시선을 남긴다.',
          act: reach(S), look: { 시우: -149, 트랑: 160, 나디아: 147 },   minSeconds: 1.9,
          events: [beat('point',null,S,'right',.54,'Point toward the field through the window behind the chairs.')],
          lockFrame:true,yaw:72,pitch:3,targetX:5.4,targetY:2.7,targetZ:1.15,span:2.7,fov:47
        }],
      ],
    },
    {
      setting: 'field', title: '운동장', axisYaw: 155,
      layout: 'Stay on the pitch side of the same orange touchline bench. Three adjacent seat marks from left to right: Lucas, one World Cup football until Lucas lifts it, upright water bottle. Jun-young approaches from frame right. Keep the grass in front clear for the dribble, then leave the stopped ball there.',
      cast: { 준영: [1.06, .22, 46], 루카스: seat(5.07, 4.69, -135) },
      set: [['bench', 5.07, 4.8, 0, 0, 3.64, .7, .46]],
      props: { 축구공: ['ball', 4.56, 4.75, .55], 물병: ['bottle', 4.05, 4.75, .55] },
      beats: [
        ['wide', '준영', 'Jun-young cuts diagonally through midfield from screen right toward the touchline. Hold the daylight and horizon.', {directionKO: '운동장 낮 전경. 미드필더 준영이 화면 오른쪽에서 터치라인 쪽으로 대각선으로 뛴다.',
          move: { 준영: [2.46, 1.62, 45] }, act: { 준영: 'run' },
          lockFrame:true,yaw:150,pitch:2,targetX:1.9,targetY:1.0,targetZ:1.0,span:4.6,fov:47
        }],
        ['medium', '루카스', 'Lucas watches the Korean students play to frame right. Keep the ball on the adjacent orange seat and the bottle one seat farther right.', {directionKO: '루카스가 벤치에 앉아 오른쪽 학생들의 경기를 지켜본다. 화면 왼쪽부터 루카스, 축구공, 물병이 연달아 보인다.',
          look: { 루카스: -155 },
          lockFrame:true,yaw:188,pitch:2,targetX:4.8,targetY:4.69,targetZ:0.95,span:2.0,fov:34
        }],
        ['wide', '준영 루카스', 'Heading for the upright water bottle, Jun-young slows on the grass and recognizes Lucas before reaching for anything. Hold all three seat marks.', {directionKO: '물을 마시러 온 준영이 벤치 앞 잔디에서 걸음을 늦춘다. 물병에 손을 대기 전 루카스를 알아본다. 세 좌석의 위치를 유지한다.',
          move: { 준영: [3.75, 3.38, 51] }, look: { 루카스: -155 },
          lockFrame:true,yaw:150,pitch:3,targetX:3.75,targetY:3.3,targetZ:1.02,span:5.4,fov:56
        }],
        ['ots', '준영 루카스', 'Standing on the right, Jun-young checks the seated player’s name. Preserve the difference in eye height and the empty space between them.', {directionKO: '오른쪽에 선 준영이 왼쪽에 앉은 루카스를 내려다보며 이름을 확인한다. 둘 사이 공간을 남긴다.',
          look: { 루카스: -155 },
          lockFrame:true,yaw:54,pitch:-1,targetX:3.85,targetY:3.3,targetZ:1.38,span:2.5,fov:47
        }],
        ['ots', '루카스 준영', 'Lucas looks up to introduce himself. His hands stay on his knees while Jun-young listens.', {directionKO: '루카스가 양손을 무릎에 둔 채 올려다보며 자신을 소개한다. 준영은 서서 듣는다.', look: { 루카스: -155 }, act: { 루카스: 'idle' },
          lockFrame:true,yaw:209,pitch:6,targetX:4.95,targetY:4.69,targetZ:1.18,span:2.3,fov:39
        }],
        ['insert', '축구공', 'Follow Jun-young’s glance down to the one ball supported by the orange seat. Include the bottle on its right and Lucas’s near knee on its left as position cues.', {directionKO: '준영의 시선을 따라 벤치 위 공으로 내려간다. 주황색 좌판과 왼쪽 루카스 무릎, 오른쪽 물병을 함께 보여 준다.',
          look: { 준영: '축구공' },
          lockFrame:true,yaw:190,pitch:8,targetX:4.35,targetY:4.75,targetZ:0.7,span:1.5,fov:29
        }],
        ['close', '준영', 'Jun-young asks about the ball without picking it up. His gaze goes from the seat to Lucas.', {directionKO: '준영은 벤치의 공을 보다가 루카스와 눈을 맞추며 묻는다. 공은 좌판 위에 있다.',
          look: { 루카스: -155 },
          lockFrame:true,yaw:72,pitch:-3,targetX:3.75,targetY:3.38,targetZ:1.5,span:1.2,fov:25
        }],
        ['close', '루카스', 'Lucas smiles broadly as he identifies it. Finish with the ball still on the seat and both hands clear.', {directionKO: '루카스가 환하게 웃으며 답한다. 답을 마칠 때까지 양손은 공에 닿지 않고 공은 그대로 좌판에 있다.', look: { 루카스: -155 }, act: { 루카스: 'idle' },
          lockFrame:true,yaw:195,pitch:1,targetX:5.07,targetY:4.69,targetZ:1.1,span:1.2,fov:25
        }],
        ['wide', '루카스 준영', 'One continuous full-body take including the bench seat, bottle, both hands, both feet, the ball and Jun-young. Lucas grips the ball on the seat with both hands and stands, bends to set it on grass, then lets go. Three quick inside touches left, right, left change its direction. His right sole stops it. Hold the stop before the reaction.', {directionKO: '6.5초 한 화면. 0~2초 루카스가 벤치 위 공을 양손으로 잡고 일어선다. 2~3.2초 허리를 굽혀 잔디에 놓고 손을 뗀다. 3.2~5.7초 왼발·오른발·왼발 안쪽으로 방향을 바꾼다. 5.7~6.5초 오른발 바닥으로 세운다. 물병과 좌판, 양손과 양발을 끝까지 보인다.',
          minSeconds: 6.5, move: { 루카스: [5.42, 3.99, -135, 'standing'] }, act: { 루카스: 'dribble' }, timings: { 루카스: [.09, .305] },
          hand: { 축구공: [5.28, 3.48, 0] }, look: { 준영: L },       
          paths: { 축구공: [[0,4.56,4.75,.55],[.08,4.56,4.75,.55],[.16,4.88,4.36,.82],[.305,5.12,3.69,.96],
            [.46,4.98,3.78,0],[.56,4.98,3.78,0],[.7,5.28,3.48,0],[.805,4.98,3.78,0],[.89,5.28,3.48,0],[1,5.28,3.48,0]] },
          events: [beat('pickup','축구공',L,'both',.08,'Both palms grip opposite sides while the ball still rests on the seat.'),
            beat('place','축구공',L,'both',.46,'Lower the same ball until its base touches grass.'),
            beat('release','축구공',L,'both',.49,'Both hands separate before either foot moves the ball.'),
            beat('contact','축구공',L,'foot',.56,'Inside of left foot taps the ball toward the right foot.',{foot:'left'}),
            beat('contact','축구공',L,'foot',.7,'Inside of right foot redirects it back along the ground.',{foot:'right'}),
            beat('contact','축구공',L,'foot',.805,'Inside of left foot redirects it once more.',{foot:'left'}),
            beat('stop','축구공',L,'foot',.89,'Right sole arrests the roll. Hold still on the grass.',{foot:'right'})],
          lockFrame:true,yaw:165,pitch:3,targetX:4.61,targetY:4,targetZ:0.9,span:4.7,fov:56
        }],
        ['ots', '준영 루카스', 'Jun-young looks up from the stopped ball to Lucas and raises his right thumb in admiration.', {directionKO: '공이 멎은 뒤 준영의 반응으로 옮긴다. 시선을 루카스에게 올리며 오른손 엄지를 세운다.',
          act: { 준영: 'gesture' }, look: { 준영: L },   joinPrevious: true,
          events: [beat('gesture',null,Y,'right',.5,'Raise a clear thumbs-up at chest height.')],
          lockFrame:true,yaw:86,pitch:-2,targetX:3.8,targetY:3.38,targetZ:1.4,span:2.2,fov:39
        }],
        ['wide', '준영', 'Lucas’s legs and the ball frame the near left. Beyond them Jun-young lowers his hand and invites Lucas to join. Lucas lifts his right foot clear of the stopped ball, keeping it still on the grass.', {directionKO: '왼쪽 앞에 루카스의 다리와 공을 걸고, 그 너머 준영이 손을 내리며 가입을 권한다. 루카스는 멈춰 있는 공에서 오른발을 들어 옆에 딛는다. 공은 굴러가지 않는다.',
               joinPrevious: true,
          events: [beat('release','축구공',L,'foot',.23,'Lift the right sole straight up without nudging the ball.',{foot:'right'})],
          lockFrame:true,yaw:100,pitch:-5,targetX:4.6,targetY:3.55,targetZ:0.66,span:3.5,fov:56
        }],
        ['ots', '루카스 준영', 'Lucas accepts with a delighted look at Jun-young. Keep their feet clear of the ball.', {directionKO: '루카스가 준영을 보며 기쁘게 응한다. 두 사람 발과 정지한 공의 간격을 유지한다.',
          lockFrame:true,yaw:235,pitch:0,targetX:5.3,targetY:3.99,targetZ:1.42,span:2.0,fov:39
        }],
        ['two', '준영 루카스', 'Jun-young steps into the clear space beside Lucas, turns toward the pitch and sets his right forearm over Lucas’s near shoulder. Show contact before either runs.', {directionKO: '준영이 공을 피해 루카스 옆으로 다가가 운동장 쪽으로 몸을 돌린다. 오른팔을 루카스 어깨에 얹은 뒤 한 박자 멈춘다.',
          move: { 준영: [4.91, 4.31, -135] }, look: { 준영: -135, 루카스: -135 }, act: { 준영: 'embrace' },
          timings: { 준영: [0,.65] },    minSeconds: 2.6, joinNext: true,
          events: [beat('contact',null,Y,'right',.77,'Rest the right forearm across Lucas’s near shoulder before the first step.',{to:L})],
          lockFrame:true,yaw:165,pitch:2,targetX:4.75,targetY:4.0,targetZ:1.35,span:2.8,fov:34
        }],
        ['wide', '준영 루카스', 'Match the linked shoulders. Both push off together toward frame right, clearing the ball. Keep the still football on its final grass mark and the bottle upright on the original orange seat in view after they leave.', {directionKO: '어깨를 맞댄 두 사람이 함께 오른쪽 운동장으로 달려간다. 두 사람이 떠난 뒤에도 공은 마지막 잔디 지점, 물병은 처음 좌판에 남아 보인다.',
          move: { 준영: [1.26, 2.84, -113], 루카스: [1.57, 2.29, -113] }, act: { 준영: 'run', 루카스: 'run' },
                 joinPrevious: true, minSeconds: 3,
          events: [beat('contact',null,Y,'right',.04,'Start shoulder to shoulder and launch together.',{to:L})],
          lockFrame:true,yaw:168,pitch:3,targetX:3.61,targetY:2.87,targetZ:1.0,span:7.2,fov:56
        }],
      ],
    },
    {
      setting: 'campus', title: '에필로그', axisYaw: 0,
      layout: 'A single fixed, unmirrored selfie lens at the Central Library entrance throughout. Trang sits left, Nadia right, her open bag hangs on the adjacent chair immediately to her right, visible from the first frame. Keep the same white sliding-door posts, green glass, two planters, paving seams, shade and exposure. The recording phone is our viewpoint. Keep both mouths clear.',
      cast: { 트랑: seat(4.25, 2.94), 나디아: seat(5.28, 2.94) },
      set: [chair(4.25, 2.94), chair(5.28, 2.94), chair(6.10, 2.98), ...libraryEntrance],
      props: {
        가방: ['bag', 6.10, 2.98, .53, { state: 'open' }],
        나디아책: ['book', false, null, null, { container: '가방', color: '#283f68', state: 'closed', holderHeight: .87, displayCover: true }],
        트랑책: ['book', 4.25, 3.22, .61, { color: '#ab4639', state: 'closed', holderHeight: .87, displayCover: true }],
      },
      beats: [
        ['two', '트랑 나디아', 'Start from the phone’s own front camera as Trang taps record below the lens and withdraws her fingertip. Both settle in frame. Show the open bag on the adjacent chair and the brick-red book resting on Trang’s lap.', {
          directionKO: '중앙도서관 정문 앞 고정 셀카. 왼쪽 트랑이 렌즈 아래 녹화 버튼을 누르고 손을 거둔다. 오른쪽 나디아 옆 의자의 열린 가방과 트랑 무릎의 벽돌색 책까지 처음부터 보인다.',
          act: reach(T), look: { 트랑: 6, 나디아: -6 }, ...selfieLens,
          events: [beat('contact',null,T,'left',.12,'Touch record just below the lens and retract the left fingertip without obscuring the view.')] }],
        hold('트랑 나디아', 'Trang greets viewers into the lens. Both remain seated. Keep the book flat on her lap.', {
          directionKO: '트랑이 렌즈를 보고 자기소개를 한다. 두 사람은 나란히 앉아 있고 트랑의 책은 계속 무릎 위에 있다.', look: { 트랑: 6, 나디아: -9 } }),
        hold('나디아 트랑', 'Nadia waves beside her face, greets the viewers and lowers her hand clear of the bag.', {
          directionKO: '나디아가 얼굴 옆에서 오른손을 흔들어 인사하고 손을 내린다. 왼손은 가방 쪽에 둔다.',
          look: { 나디아: -6, 트랑: 21 }, act: { 나디아: 'wave' },
          events: [beat('wave',null,N,'right',.46,'Wave once beside the cheek, keeping her mouth clear.')] }),
        hold('나디아 트랑', 'Nadia leans slightly toward the adjacent chair, reaches into the open bag with her left hand and lifts the navy book clear. Her right hand supports the lower edge as she turns the cover toward Trang and the lens. The brick-red book stays on Trang’s lap.', {
          directionKO: '나디아가 바로 오른쪽 의자 쪽으로 기울여 왼손으로 가방 속 남색 책을 꺼낸다. 가방 입구를 벗어나면 오른손을 밑에 받치고 트랑과 렌즈에 표지를 보인다.',
          ...take('나디아책', N), hands: { 나디아책: 'both' }, look: { 나디아: -16, 트랑: 38 }, minSeconds: 3.6,
          timings: { 나디아책: [.2,.84] }, paths: { 나디아책: [[0,6.10,2.98,.78],[.2,6.10,2.98,.78],[.4,6.04,3.04,1.05],[.62,5.59,3.27,.99],[.84,5.18,3.31,.87]] },
          events: [beat('pickup','나디아책',N,'left',.2,'Catch the navy spine at the opening and lift it clear of the bag.'),
            beat('grip','나디아책',N,'both',.62,'Support the lower edge with the other hand while retaining the original grip.')] }),
        hold('나디아 트랑', 'Nadia asks Trang about the navy volume, still held at chest height in both hands.', {
          directionKO: '나디아가 남색 책을 양손으로 가슴 높이에 든 채 트랑에게 묻는다.', look: { 나디아: -33, 트랑: 34 } }),
        hold('트랑 나디아', 'Trang looks down at the navy cover to answer. Her own brick-red book remains on her lap.', {
          directionKO: '트랑이 나디아의 남색 표지를 내려다보며 답한다. 자기 책은 무릎 위에 남아 있다.', look: { 트랑: 34, 나디아: -28 } }),
        hold('나디아 트랑', 'Keeping the navy book at the same height, Nadia asks who owns it.', {
          directionKO: '나디아가 책을 다시 들거나 내리지 않고 같은 높이에서 주인을 묻는다.', look: { 나디아: -38, 트랑: 41 } }),
        hold('트랑 나디아', 'Trang looks up from the navy book to Nadia and names its owner. End with the book still in Nadia’s hands.', {
          directionKO: '트랑이 남색 책에서 나디아에게 시선을 올리며 답한다. 대답이 끝날 때까지 나디아는 책을 양손에 든다.', look: { 나디아: -38, 트랑: 46 } }),
        hold('트랑 나디아', 'Nadia releases her right hand, guides the navy book into her open bag once with her left, then withdraws her empty hand. Only then does Trang lift the brick-red book from her lap with both hands. End with the navy book inside and the red one held below Trang’s chin.', {
          directionKO: '나디아가 오른손을 먼저 떼고 왼손으로 남색 책을 열린 가방에 한 번만 넣는다. 책이 입구 아래로 들어가고 빈손을 거둔 뒤 트랑이 무릎의 벽돌색 책을 양손으로 들어 보인다.',
          hand: { 나디아책: false, 트랑책: T }, hands: { 트랑책: 'both' }, act: { 나디아: 'reach', 트랑: 'reach' },
          look: { 트랑: 5, 나디아: -35 }, minSeconds: 4.6, joinNext: true,
          timings: { 나디아책: [0,.45], 트랑책: [.65,.94] },
          paths: { 나디아책: [[.18,5.62,3.26,1.02],[.29,6.10,2.98,1.05],[.45,6.10,2.98,.66],[1,6.10,2.98,.66]] },
          events: [beat('release','나디아책',N,'right',.18,'Remove the supporting right hand while the left keeps the spine secure.'),
            beat('store','나디아책',N,'left',.45,'Guide the navy book below the rim once. Keep it inside for the rest of the scene.'),
            beat('pickup','트랑책',T,'both',.65,'Grip the brick-red cover on the lap before lifting to chest level.')] }),
        hold('트랑 나디아', 'Trang presents the already raised brick-red book to the lens without lifting it a second time. Nadia keeps empty hands in sight, her navy book already inside the bag.', {
          directionKO: '트랑이 이미 들어 올린 벽돌색 책을 렌즈에 보이며 말한다. 턱보다 낮게 두고 나디아의 빈손과 가방은 그대로 둔다.',
          look: { 트랑: 5, 나디아: -29 }, joinPrevious: true }),
        hold('트랑 나디아', 'Same lens and marks. Trang sets the brick-red book flat on her own lap and lets go with both hands. Then she points with her free left index finger toward the bag beside Nadia, below both faces. Nadia follows with her eyes.', {directionKO: '고정 셀카 유지. 트랑이 벽돌색 책을 무릎에 내려놓고 양손을 뗀다. 그 뒤 빈 왼손으로 나디아 바로 옆 의자의 가방을 가리킨다. 나디아는 눈길만 따라간다.',
           look: { 트랑: 58, 나디아: 54 }, hand: { 트랑책: [4.25, 3.22, .61] }, act: reach(T),
          timings: { 트랑책: [0,.35] }, minSeconds: 3.5, joinNext: true,
          events: [beat('place','트랑책',T,'both',.35,'Set the brick-red book flat on Trang’s lap.'),
            beat('release','트랑책',T,'both',.46,'Separate both hands visibly from the book.'),
            beat('point','가방',T,'left',.77,'Point across from her seat without touching Nadia or the bag.')]}),
        hold('트랑 나디아', 'Trang identifies the bag and names Nadia. Lower the pointing hand at the end. Keep the book on the lap, the bag on its chair and the same paving and planters visible.', {
          directionKO: '트랑이 가방과 주인을 말한 뒤 손을 내린다. 책은 무릎 위, 가방은 옆 의자에 둔다. 정문 기둥과 양쪽 화분, 바닥 줄눈을 고정한다.',
          look: { 트랑: 36, 나디아: 5 }, joinPrevious: true }),
        hold('트랑 나디아', 'With the same framing Trang looks into the lens and waves to the viewers. The phone remains the viewpoint.', {directionKO: '같은 셀카 구도에서 트랑이 렌즈를 보며 오른손을 흔든다. 촬영 중인 폰의 시점을 유지한다.',
           act: { 트랑: 'wave' }, look: { 트랑: 6, 나디아: -6 },
          events: [beat('wave',null,T,'right',.46,'Wave beside her face, clear of the lens.')]}),
        hold('트랑 나디아', 'Trang addresses the audience directly. Nadia stays beside her, listening. Keep the foreground and background unchanged.', {
          directionKO: '트랑이 시청자에게 말을 이어가고 나디아가 곁에서 듣는다. 두 사람과 옆 의자, 정문은 같은 자리에 둔다.', look: { 트랑: 6, 나디아: -6 } }),
        hold('나디아 트랑', 'Nadia gives the lens a thumbs-up, grinning. Keep both mouths visible and the book inside the bag.', {
          directionKO: '나디아가 활짝 웃으며 렌즈를 향해 오른손 엄지를 세운다. 얼굴을 가리지 않게 어깨 옆에서 멈춘다.',
          act: { 나디아: 'gesture' }, look: { 트랑: 6, 나디아: -6 },
          events: [beat('gesture',null,N,'right',.54,'Raise the right thumb beside her shoulder.')] }),
        hold('트랑 나디아', 'Trang reaches toward the lower edge of the lens, taps stop once and draws her fingertip back. Keep both hosts visible.', {
          directionKO: '트랑이 화면 아래쪽으로 왼손을 뻗어 정지 버튼을 한 번 누르고 손끝을 거둔다. 두 얼굴은 계속 보인다.',
          act: reach(T), look: { 트랑: 5, 나디아: -6 }, joinNext: true,
          events: [beat('contact',null,T,'left',.63,'Tap the stop control immediately below the frame and withdraw the fingertip.')] }),
        hold('트랑 나디아', 'Keep the same live view of both seated hosts through the end with natural breathing, steady exposure and the doorway unchanged.', {
          directionKO: '버튼을 누른 뒤 두 사람과 정문이 보이는 마지막 구도를 유지한다. 로고와 암전은 후편집에서만 넣는다.',
          blackout: true, joinPrevious: true, look: { 트랑: 5, 나디아: -6 } }),
      ],
    },
  ];
})();
