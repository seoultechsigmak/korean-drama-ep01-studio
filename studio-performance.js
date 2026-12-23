// Supplemental direction keyed by the approved previs scene order and original cut numbers.
// Scene cues last for the whole scene. A cut cue belongs only to the action already staged there.
(() => {
  'use strict';
  const notes = {
    '1-1': [
      [
        'Match the light from the classroom windows across the board and desks. Let names cue attention and direct each introduction toward the seated classmates.',
        {
          3: 'Let the sound of her own name motivate the rise.',
          4: 'Address the classmates from the board. The teacher quietly tracks the speaker.',
          5: 'Keep the next name audible over the returning footsteps in the right aisle.',
          8: 'Let the introduction register in the listening student’s eyeline.',
          10: 'Distribute attention across the actual listeners as the introduction unfolds.',
          11: 'Let the final praise land on the whole group.'
        }
      ],
      [
        'Match the lobby daylight across the counter and students. Keep each room assignment at the teacher’s position so the students can listen for their names.',
        {
          2: 'Track the entries in the ledger while checking the assignments.',
          3: 'Recognize the shared number in the turn toward each other. Let the handclasp land between them.',
          4: 'Keep the approach aimed at the newly assigned roommate.',
          7: 'Let the wave reach its recipient before closing the distance.',
          8: 'Ask for the name with genuine interest in the answer.',
          11: 'Keep the offered hand legible as the embrace closes the gap. A soft fabric sound follows contact.'
        }
      ],
      [
        'Preserve the warm evening dorm light and keep the clinic confined to the phone display. Locate the caller’s voice at the phone speaker while the roommates listen.',
        {
          2: 'Keep the mother’s thumbs-up inside the vertical display, with the bezel and holding hand still visible.',
          3: 'The question on the call redirects the listener’s eyes toward her roommate.',
          4: 'Let the phone turn carry the waving roommate into view.',
          5: 'Inside the display, direct the question to the roommate who just waved.',
          7: 'Keep the caller inside the same display as her matter-of-fact answer gives way to enthusiasm.',
          8: 'Play each preference sincerely, letting the contrast carry the joke.',
          9: 'Inside the display, ask out of genuine curiosity about the unfamiliar name.',
          10: 'Keep the covered yawn behind Trang. Let her notice it between the correction and the explanation.',
          11: 'Keep the caller framed within the phone through her understanding farewell.',
          12: 'Lower the phone before addressing the roommate directly.'
        }
      ],
      [
        'Keep pond and bench fixed in the daylight background. Let the open air carry the pauses as each speaker checks whether the other understands.',
        {
          1: 'Let noticing the lost student motivate the approach, book still in hand.',
          3: 'Play the mistaken recognition with complete conviction.',
          4: 'Let the embarrassed smile color the correction while watching for comprehension.',
          8: 'Stay engaged with the speaker through the gap in understanding.',
          9: 'Give the walking mime and the indication of the book distinct readable beats.',
          10: 'Let the last words finish before the paired footsteps begin.'
        }
      ],
      [
        'Keep the glass entrance on its daylight axis across arrivals. Let the teasing sound conversational and preserve each voice’s distance from the group.',
        {
          3: 'Test the question by watching the person being teased.',
          5: 'Keep the denial and the dismissive wave on the same thought.',
          12: 'Place the call beyond the nearby conversation at the established distance.',
          14: 'Localize the running footfalls in the clear aisle behind the classmates.',
          15: 'Aim the teasing at the friend who stayed behind.'
        }
      ],
      [
        'Maintain the dorm’s night exposure and close phone-mic perspective through the handheld framing. Address a familiar viewer with the ease of a private update.',
        {
          2: 'Preserve the room axis and follow the actual microphone distance through the turn and return.',
          3: 'Hold the approved last live composition for the editorial blackout.'
        }
      ]
    ],
    '1-2': [
      [
        'Match classroom daylight between speaker and desk reactions. Let the voice continue at its classroom distance while the camera watches someone listening.',
        {
          2: 'Keep the paper supported through the rise, with a small rustle as it moves.',
          5: 'Listen to the offscreen introduction as someone hearing a description of herself.',
          11: 'Keep attention on the classmate speaking across the room.',
          18: 'Offer the correction as immediate practical help.',
          19: 'Return attention to the teacher with the scripted turn.'
        }
      ],
      [
        'Hold the seating axis and window light across the cafeteria table. Keep tray sounds close to their points of contact and introductions clear above the room tone.',
        {
          2: 'The tray settles on the tabletop before its carrier sits. Time the contact sound to the base.',
          6: 'Hear the end of the name before replying.',
          10: 'Locate each tray contact on the opposite side of the table.',
          16: 'Receive the introduction by attending to the speaker across the table.',
          20: 'Let the first eating sounds come from actual utensil movement.'
        }
      ],
      [
        'Match daylight along the pond path and keep the bench on its mark. Keep wind and steps low under the voices, with guitar audio reserved for post.',
        {
          1: 'Let Trang’s hand at her ear and Nadia’s gaze indicate the same offscreen direction.',
          2: 'From behind, keep the strumming arm moving in a steady visual rhythm.',
          4: 'Keep the guitar supported until it rests securely.',
          6: 'Let the effort of retrieving the name shape the existing pause.',
          9: 'Keep the guitar weight on its strap while the arm settles across the shoulder.',
          12: 'Show the two hands meeting on the established axis.',
          14: 'Hear the offscreen question through to the end, eyes on the speaker.',
          15: 'Keep Trang silently engaged as the answer and return question continue offscreen.',
          28: 'Keep the imaginary microphone gesture readable in the empty hand.',
          31: 'Hold the finger count clearly for the listener.',
          34: 'Recover the same guitar from its resting point, maintaining support as it lifts.',
          35: 'Let the hands reach the face at the scripted reaction.'
        }
      ],
      [
        'Maintain the daylight relationship between the dressing area and door. Keep sound direction precise so each change of attention reads clearly.',
        {
          3: 'Keep the knock distinct from the visitor’s offscreen words during the lipstick choice.',
          4: 'Tie the latch sound to the actual opening of the door.',
          14: 'Stay stopped by the handle and hear the decisive word through to its end.',
          15: 'Let the turn and acceptance carry the change of mind.'
        }
      ],
      [
        'Keep daylight on the same side of the group outside the dorm. Preserve outdoor speaking distances and direct attention toward the person talking.',
        {
          2: 'Keep the outfit in view while the admirer’s question comes from offscreen.',
          3: 'Address the reply directly to the person asking.',
          4: 'Keep the invitation audible across the listening reaction.'
        }
      ],
      [
        'Match the evening café light between the low stage and nearby tables. Keep room sound and scripted voices in perspective, with music and vocals reserved for post.',
        {
          1: 'Coordinate the guitarist’s hands and singer’s phrasing visually for the later soundtrack.',
          2: 'Continue the same visible playing rhythm from the wide shot.',
          3: 'Hold attention on the guitarist at the established stage eyeline.',
          6: 'Keep the singer’s performance purely visual for the later vocal track.',
          7: 'Keep applause on the audience side while the performers bow.',
          8: 'Track footfalls down from the stage toward the table.',
          12: 'Let the name register before directing the question to the singer.',
          19: 'Play each denial sincerely in the scripted rhythm.',
          23: 'Keep attention on the speaker through the listening beat.',
          30: 'Lucas secures his cup before lifting it upright toward Jun-young for the toast.',
          31: 'Keep both cups in their owners’ grips. One light clink as the rims meet under the offscreen toast.',
          32: 'Carry both raised cups through the smiles. Only Lucas repeats the toast.',
          34: 'Maintain the final eyeline toward the guitarist.'
        }
      ],
      [
        'Keep warm room light against the dark window throughout the night vlog. Maintain the close recorded voice through photo inserts and direct the explanation to the lens.',
        {
          3: 'Land the fingertip beside Siu’s image, keeping his face readable.',
          4: 'Carry the same close voice across the photo view.',
          8: 'Use the same photograph and shift the indication to Jun-young.',
          13: 'Keep the pointing direction below the frame as staged.',
          14: 'Finish the recording gesture at the designated endpoint.'
        }
      ]
    ],
    '2-1': [
      [
        'Match window light across the left desk and keep the bathroom and hall directions distinct. Tie each question to its target and each handling sound to contact.',
        {
          1: 'Keep the case planted. A faint fabric rustle follows the sorting hand.',
          2: 'Keep each silhouette legible, especially the two different cases.',
          3: 'Place the approaching footsteps at the right bathroom door. Keep the towel wrapped.',
          4: 'Keep the right index line on the book across the established left-right axis.',
          5: 'Carry the book’s weight at the spine through the lift to chest height.',
          6: 'Let the book settle audibly before the animal pencil case lifts.',
          7: 'Turn the raised case within the same grip so its shape reads.',
          8: 'Aim the answer at the person examining the case.',
          9: 'Nadia sets the pencil case down before Trang brushes the hard case. One clack ends its visible free fall.',
          10: 'The left grip closes around the shut case before the body rises.',
          11: 'Keep the closed case steady in the left palm through the question.',
          12: 'Sync the lid click to the right thumb. Lift by the bridge before setting down the open case.',
          13: 'Glasses touch down beside the case before the knock. Localize the knock at the hall door.',
          14: 'Let the dial hang under its weight from the supported strap.',
          15: 'Recognize the watch, then look sharply up at its holder. Keep hands clear.',
          16: 'The free end takes tension in the receiving grip before the giver lets go.',
          17: 'Keep the watch in the right hand through the thanks.',
          18: 'Let Nadia clear the aisle with the watch before Adele approaches the desk.',
          19: 'Let attention settle on the hat’s shape.',
          20: 'Support the brim as the hat clears the surface.',
          21: 'Sustain the hat’s height through the turn toward Trang.',
          22: 'Address the explanation to the person examining the hat.',
          23: 'Settle the brim flat with a soft touch. Clear the hand before looking toward the chair.',
          24: 'Keep Adele’s gaze on the bag resting on the chair through Trang’s answer.',
          25: 'Redirect the question to Trang while the bag stays on the seat.',
          26: 'Claim the bag through the spoken reply, hands clear.',
          27: 'Keep the pointing fingertip separate from the mounted phone.',
          28: 'Hold the finger’s target steady through the change of eyeline.',
          29: 'Let the answer establish ownership while the phone stays mounted.'
        }
      ],
      [
        'Hold the café daylight and table axis across all five seats. Keep voices clear above the room tone and trace each change of attention to one specific object.',
        {
          1: 'Keep all five empty places at the table legible.',
          2: 'A light tap marks the tea meeting the wood. Keep the latte supported in the right hand.',
          3: 'Direct the fingertip at the latte still in the server’s hand.',
          4: 'Identify the drink while holding it steadily for the customer.',
          5: 'Keep the open right hand below the rim, ready to bear the weight.',
          6: 'Show the lower grip taking the load before the server’s fingers clear.',
          7: 'Make the amber tea the clear target on the table.',
          8: 'Name the drink while it still rests on the table.',
          9: 'Let uncertainty shape the denial as the other customer notices the empty setting.',
          10: 'Point to self while the tea stays planted.',
          11: 'Keep the tea upright. Trang’s right grip takes the load before the server’s left hand lets go.',
          12: 'One small sip, then the cup returns to its place with a light tap.',
          13: 'Catch the distant detail before sipping. A soft tap on wood precedes the turn.',
          14: 'Give the tabletop watch and lower chair laptop separate readable silhouettes.',
          15: 'Keep the pointing line on the higher watch target through this question.',
          16: 'Let Trang give the owner’s name naturally with everyone still seated.',
          17: 'Follow the lower pointing line to the chair seat. The question stays offscreen.',
          18: 'Time Nadia’s glance toward Trang to the identification of the laptop’s owner.',
          19: 'Hold the puzzled look toward the far-left table in silence.',
          20: 'Keep the second laptop distinct by its far-left tabletop position and unmarked surface.',
          21: 'Keep the fingertip aimed across the table as the question turns to Zhang Hong.',
          22: 'Let the silent open-palmed shrug answer the question as Lucas lowers his hand.',
          23: 'Keep the lone phone isolated at its own table.',
          24: 'Let Zhang Hong follow Trang’s indication to the phone from his seat.',
          25: 'Return attention to Trang while identifying the phone.',
          26: 'Make the worry about theft a sincere question to the group.',
          27: 'Offer reassurance directly to the worried listener.',
          28: 'Keep the distant label below reading size from this viewpoint.',
          29: 'Let Lucas turn toward the restroom table while still seated through Adele’s question.',
          30: 'Separate standing from walking. Place the steps toward the laptop with both hands clear.',
          31: 'Hold the existing label sharp enough to read in this view.',
          32: 'Let the discovery motivate the identification of the owner.',
          33: 'Time the soft drying sound to the visible hand motion at the restroom exit.',
          34: 'Aim the greeting at the group from the established position.'
        }
      ],
      [
        'Keep the cafeteria windows behind Nadia, Trang and Lucas. Let the teacher’s phrasing reach the learner clearly above small utensil sounds timed to contact.',
        {
          1: 'Balance each loaded tray between both hands through the walking rhythm.',
          2: 'Stagger tray contacts on the table before sitting, keeping the right seat open.',
          3: 'Preserve the vacant chair’s position as the teacher takes it.',
          4: 'Keep the teacher’s smile directed at the students with the food still untouched.',
          5: 'Close the right-hand chopstick tips on one rice cake before lifting its weight.',
          6: 'Keep the single piece supported through the question.',
          7: 'Let the fanning gesture communicate the heat directly to the learner.',
          8: 'Show the loaded tips reach the lips and the same pair withdraw empty.',
          9: 'Finish chewing before the smile and spoken reaction.',
          10: 'Keep the teacher’s wording clear above the faint clack of the pair returning to its tray.',
          11: 'Match the demonstrated phrasing as someone trying it for the first time.',
          12: 'Keep the fingertip aimed at the gimbap with the slice still in place.',
          13: 'Let Trang’s eyes find the same slice again as the teacher names it.',
          14: 'Finish naming the food before the bite. Show empty fingers coming away before the spoken reaction.',
          15: 'Respect the time jump and establish the tray’s weight as it lifts.',
          16: 'Keep both trays balanced through the rise and stop at the left end.',
          17: 'Let the eyes locate the forgotten book while both hands remain occupied.',
          18: 'Keep the original cover lettering legible at the prescribed angle.',
          19: 'Time the tray sound to touchdown. Release both hands before the right takes the book.',
          20: 'Establish both hands free after the tray return.',
          21: 'Present the book with the opposite edge accessible.',
          22: 'Show both grips briefly sharing the load. Release only after the opposite edge is secure.',
          23: 'Keep the wink and answering shy smile on their respective eyelines.'
        }
      ],
      [
        'Match the shelf and window-desk daylight across angles. Keep voices at reading-room level, with quiet paper movement and clear eyelines between the people and their objects.',
        {
          1: 'Establish the depth from the left shelf to the desk by the window.',
          2: 'Let each cover slide clear in turn, navy then brick red, with a faint shelf scrape.',
          3: 'Preserve both book identities across the time cut to seated reading.',
          4: 'Keep the approaching footsteps quiet and localized to the right.',
          5: 'Keep the standing speaker’s eyeline down and left through the quiet greeting.',
          6: 'Aim the seated reply up toward frame right above the open books.',
          7: 'Keep Nadia’s greeting on the same upward sightline as Trang makes room.',
          8: 'Settle into the right seat without shifting the desk axis.',
          9: 'Let Nadia follow Siu’s look past Trang to the far-left floor bag.',
          10: 'Return the gaze to Siu with both floor bags stationary.',
          11: 'Stop the pointing finger short of the pencil case.',
          12: 'Retract the pointing hand empty through Trang’s answer.',
          13: 'Lift only the teal volume, leaving the black book at its original mark.',
          14: 'Left hand supports the book. Match the page flutter to the right thumb.',
          15: 'Raise the eyeline from the page while preserving the book’s support.',
          16: 'Keep the open book in the reader’s hands through the exchange.',
          17: 'Preserve the open spread and the same holding position.',
          18: 'Let the compliment register with Trang before Siu looks back down.',
          19: 'Let the teal cover close and settle audibly before opening the black engineering book.',
          20: 'Keep both looks brief and individually readable within the beat.',
          21: 'Let the shared glance land before Trang feigns interest in the nearby objects.',
          22: 'Direct the pointing line to the stationary bag on the floor at far right.',
          23: 'Bring Trang’s hand down as Siu confirms ownership.',
          24: 'Keep the phone stationary at its higher level.',
          25: 'Return Siu’s gaze to Trang with the phone beside the open book.',
          26: 'Finish the left-hand indication across the aisle to frame right before the cut.',
          27: 'Preserve the preceding sightline in the watch insert. Keep hands clear.',
          28: 'Keep Trang’s hand down through the answer, teal book shut and black book open.',
          29: 'Let Nadia finish searching the room before directing the question to Siu.',
          30: 'Give the indication toward the field a precise endpoint.'
        }
      ],
      [
        'Preserve the daylight horizon and pitch-side axis. Keep outdoor voices relaxed and anchor footfalls and ball sounds to visible contact.',
        {
          1: 'Follow the diagonal from screen right toward the touchline, feet landing under the moving weight.',
          2: 'Keep Lucas’s gaze on play at frame right, with the bench ball still on the seat.',
          3: 'Place the arriving footsteps on the established approach to the bench.',
          4: 'Aim the name check down toward the seated player from the right.',
          5: 'Let Lucas look up for the introduction, both hands resting on his knees.',
          6: 'Let interest settle on the ball in its original position.',
          7: 'Let the question follow the gaze from the ball to Lucas, hands clear.',
          8: 'Keep hands clear of the ball through the last word.',
          9: 'Keep the two-palm lift and grass release continuous. Sync three light taps to left, right, left and damp the ball under the right sole.',
          10: 'Aim the approving thumb at the player.',
          11: 'Lift the right foot clear while the stopped ball remains at rest.',
          12: 'Keep the delight in Lucas’s look toward Jun-young, feet clear of the ball.',
          13: 'Settle the forearm across the shoulder before the running rhythm begins.',
          14: 'Let the footfalls recede screen right, leaving ball and bottle in place.'
        }
      ],
      [
        'Keep the library entrance and daylight shade fixed behind the unmirrored selfie. Maintain close phone-mic perspective as the hosts address each other or the lens.',
        {
          1: 'Keep the press below the lens and the bag on the adjacent chair.',
          2: 'Meet the lens for the greeting with the book resting flat on the lap.',
          3: 'Direct the wave to the fixed lens.',
          4: 'The left hand lifts the navy book clear with a cloth rustle. The right supports its lower edge.',
          5: 'Ask Trang while both hands support the navy volume at chest level.',
          6: 'Direct Trang’s eyes down to the navy cover while the red book stays on her lap.',
          7: 'Maintain the navy book’s height through the ownership question.',
          8: 'Bring Trang’s eyes back up to Nadia for the answer.',
          9: 'Stow the navy book once before the red book rises from the lap.',
          10: 'Present the already raised red book at its established height.',
          11: 'Let the lap take the book’s weight. Release before directing the left index toward the bag.',
          12: 'Lower the indicating hand while the book remains supported.',
          13: 'Return to the fixed lens for the wave.',
          14: 'Keep Nadia silently attentive beside Trang through the direct address.',
          15: 'Keep the thumb gesture clear of the faces.',
          16: 'Make the stop gesture one discrete tap.',
          17: 'Maintain the final live framing through the prescribed hold.'
        }
      ]
    ],
    '2-2': [
      [
        'Keep classroom daylight from the windows behind Nadia and Trang. Aim each request at the intended classmate and keep handling sounds close to the table.',
        {
          5: 'Let the receiving grip take the pencil’s weight.',
          9: 'Time the paper rustle to the tissue changing hands.',
          15: 'Give the late arrival urgency through the existing footfalls.',
          26: 'Keep the two writing tools distinct through the handoff.',
          42: 'Let both hands share the notebook’s weight as it arrives.',
          43: 'Let the notebook settle flat before the first writing sound.',
          44: 'One dry snap at the instant the graphite tip breaks.',
          48: 'Hold the spare pencil in the extended hand.',
          49: 'Preserve the offered pencil’s position through the hesitation.',
          50: 'Make the change from pencil to pen readable in the same space.',
          52: 'Secure the pen before resuming the writing rhythm.'
        }
      ],
      [
        'Keep daylight steady on the open grass, the tree line behind the group and the approach path on the right. Let outdoor voices carry clearly over quiet handling sounds.',
        {
          10: 'Show the receiving support take the dishes before the courier releases them.',
          15: 'Make the utensil name clear to the person learning it.',
          18: 'Keep each wooden pair together as the grip changes.',
          22: 'Let the failed grip read clearly at the tips. Play the effort sincerely.',
          25: 'A small contact sound follows the chopsticks coming to rest.',
          26: 'Take the spoon securely at the handle.',
          30: 'Keep the bottle upright through the change of hands.',
          36: 'Let the paper rustle at the transfer.',
          37: 'Keep the same tissue visible through the wiping motion.'
        }
      ],
      [
        'Match the bright shop light and keep the tester mirror on the left of the aisle. Time quiet handling sounds to the object currently in hand.',
        {
          3: 'Keep the mirror viewpoint as she judges the color on her lips.',
          11: 'Keep the contact point visible as the color wipes away.',
          18: 'Match the bag rustle to the searching fingers.',
          19: 'Let the rustling cease with the search.',
          26: 'Keep the wallet in the left hand and the strap over the right shoulder.',
          27: 'Keep the wallet supported as the right hand draws out the cash.'
        }
      ],
      [
        'Keep the daylight street axis and forward travel direction, Trang left and Nadia right of Adele. Sync footsteps and bag rustle to each walker.',
        {
          2: 'Bring in the first patter with the visible drops.',
          8: 'Direct attention to the shopping bags already in hand.',
          9: 'Keep the same bag supported through the overhead lift.',
          10: 'Let the others follow the demonstrated lift into the run.'
        }
      ],
      [
        'Match dusk light and rainfall across the library doors. Keep foreground words clear against the rain and let each change of attention follow its cue.',
        {
          4: 'Let the sound of the name motivate the turn.',
          6: 'Search the other person’s face for the answer.',
          10: 'One canopy opens with a soft snap. Localize the patter on the open fabric.',
          11: 'Keep the shared walking rhythm under the same canopy.'
        }
      ],
      [
        'Maintain the dorm’s night exposure through the change to the desk phone’s viewpoint. Keep the close voice clear above quiet handling sounds.',
        {
          6: 'Keep the bag opening visible as the contents emerge.',
          8: 'Present the notebook toward the lens.',
          9: 'Let the notebook come to rest before displaying the pencil case.',
          10: 'Lower the case before bringing the wallet into view.',
          11: 'Set the wallet down and let the search in the empty bag play out.',
          14: 'Keep the selfie framing through the final reaction as the finger reaches toward Stop.'
        }
      ]
    ],
    // This episode numbers cuts continuously across scenes.
    '2-3': [
      [
        'Hold the dorm’s morning light across desk and floor. Let attention follow the source of each sound at the instant it occurs.',
        {
          3: 'Show the bag contact dislodge the frame. Place the impact sound on the floor.',
          4: 'Secure the frame at its edge before lifting.',
          5: 'Keep the indicated face visible beside the fingertip.',
          8: 'Let the frame settle on its support before releasing it.'
        }
      ],
      [
        'Preserve classroom daylight and the axis between Trang and Lucas across the table. Keep the exchange at desk distance, with answers aimed at the questioner.',
        {
          11: 'Keep the screen facing the intended viewer through the lift.',
          12: 'Maintain the phone grip while the free hand shows five.',
          13: 'Trang indicates the father first. Lucas identifies the same face in turn.',
          19: 'Keep the same sister recognizable through the change of image scale.'
        }
      ],
      [
        'Hold hallway daylight and positions across the inserts. Let the item in view guide attention and keep each handling sound close against the corridor ambience.',
        {
          21: 'Transfer the parcel’s weight into the receiving grip before release.',
          22: 'Keep the existing label legible in its original orientation.',
          26: 'Let the paper sound follow the page turning and settling.',
          29: 'Keep the magazine visible as the quick grab changes its owner.'
        }
      ],
      [
        'Keep the campus daylight direction stable across listeners. Retain the open-air ambience through pauses and let the exact words determine when understanding registers.',
        {
          35: 'Let the nod finish before the answer.',
          36: 'Stay attentive through the silence after the Korean question.',
          37: 'Let comprehension of the English cue precede the five-finger indication.',
          40: 'Complete the change of attention toward Nadia on the staged turn.'
        }
      ],
      [
        'Preserve the daylight bench axis between seated and standing positions. Place each voice and contact sound at its true distance in the open air.',
        {
          44: 'Make the grandmother and grandfather individually readable in the prescribed order.',
          46: 'Keep the warning offscreen and time it to the approaching ball.',
          47: 'Let the hands absorb the ball’s momentum in front of Trang, with one soft impact.',
          48: 'Check the seated women at their established eyelines.',
          50: 'Keep the ball supported through the transfer to the other player.',
          56: 'Let the arm’s weight settle naturally across the shoulder.'
        }
      ],
      [
        'Match the night room light between the selfie and photo views. Maintain intimate recorded speech through the picture insert, as if introducing family to one viewer.',
        {
          58: 'Lift the frame by its edges so the picture remains clear.',
          59: 'Keep the voice offscreen through the mother and father identifications in order.',
          61: 'Complete the heart gesture before moving toward the recording control.',
          62: 'End the gesture with a single tap.'
        }
      ]
    ]
  };

  // Original acting tasks follow the approved script and exact cut boundaries.
  // A re-import or a different partition must not inherit unrelated action.
  const wanNotes = {
    '1-1': ['70b9a715', [6,5,6,5,7,5,8,2,10,5,2], [
      '김 선생님 uses her introduction to give the class a pattern to try. 트랑 looks for recognition in the seated students before yielding the board to 아델. Keep 루카스 listening from his seat.',
      'Let each name transfer the attention of the room. 나디아 and 루카스 address real classmates in turn, testing whether they can hold the room on their own. The final praise reaches the whole class.',
      '정 선생님 works from the ledger. The students listen for a number that pairs them with someone. 트랑 and 나디아 recognize each other as roommates. 아델 and 미오 use each answer to find common ground.',
      '루카스 and 장홍 use their questions to close the distance between strangers. 장홍 expects a handshake. Let his offered hand be the cue for 루카스 to close the remaining space in a single embrace.',
      '트랑 wants 엄마 to see that she is finding her feet. She turns the call into an introduction so 나디아 can answer for herself. Keep 엄마 on the phone as the conversation finds a shared interest in drama.',
      'Let 트랑 correct 엄마’s guess about her favorite actor while 나디아 follows the call. 트랑 looks for an opening to end the call. Only when the phone is down does the goodnight belong to the two roommates.',
      '시우 tries to work out where 트랑 needs to go. She tests a different question, whether she recognizes him. Let his answers bring her back to the practical question she has missed.',
      '시우 tries the question again and checks that the destination is understood. Give 트랑 time to accept the offer before their first shared step toward the library.',
      'The friends try to place 시우 in relation to 트랑. Let the translation reach her before she denies their guess. 시우 makes the round of introductions and turns the question to 나디아.',
      '나디아 completes the introduction before the call from elsewhere takes 시우 away. The others test their guess by teasing 트랑. Even behind her hands her attention stays with the departing 시우.',
      '트랑 treats the lens as a new classmate. Give 나디아 the floor through the same phone movement, listen through her answer, then reclaim the address to viewers. Preserve a single recording viewpoint.'
    ]],
    '1-2': ['850c19c4', [15,5,10,10,11,11,13,15,5,15,15,4,14], [
      '김 선생님 listens for an accurate description of a classmate. 트랑 and 루카스 use their papers as support and direct each introduction back to the room. Let 나디아 and 아델 listen for how they are described.',
      'Keep the farewell grounded in who is leaving and who is staying. 루카스 catches the correction from 아델 in time to address the teacher properly. 김 선생님 returns the farewell from inside.',
      '트랑 uses 아델 as a way into conversation with 미오. Open up the table to the two arrivals only on their approach. Both trays need support before the students sit.',
      '아델 tests her guess about 장홍 with 루카스. Let 루카스 answer while 장홍 listens, then give the new table companions room to exchange greetings. Keep the food still until the greeting has run its course.',
      'The music draws 트랑 and 나디아 toward the players. 트랑 supplies the name when 시우 hesitates, then uses her question to bring 준영 into the conversation.',
      '준영 works out who the newcomers are from their answers. Let each assumption about nationality meet the other person’s reply. Leave the closing words about 나디아 with 트랑 even as the shot favors the listener.',
      'Turn curiosity about the performer into a reason to meet again. 나디아 follows where 트랑 keeps looking as 시우 leaves and uses that discovery to tease her friend.',
      '나디아 wants 아델 to come along. 트랑 follows the work in the mirror until the interruption. When the concert alone fails to persuade 아델, let the new information catch her at the door.',
      '루카스 tries to explain why 트랑 looks different. 아델 corrects his guess and draws him into the plan. Leave room for him to accept before anyone moves on.',
      '트랑 tries to find out whether 아델 is watching the same musician. Let their separate lines of sight answer her. At the table 아델 uses introductions to get to know 준영.',
      '준영 tests how 루카스 fits into the group. Let the correction reach him before the next question. 루카스 uses the raised cup to invite him into a shared toast. Keep the cups apart until contact is cued.',
      'Pick up the invitation already in progress. Let the two rims meet once and separate under control. 시우 watches the exchange. 트랑 is watching 시우.',
      '트랑 guides a viewer through the café photograph. Match every name to one face and keep the print steady under the pointing finger. Finish the address before reaching for the recording control.'
    ]],
    '2-1': ['853c62e4', [16,13,13,15,6,14,9,16,14,14,13,4], [
      '나디아 tries to identify what 트랑 is unpacking. Follow the dropped case to its contents before the next question. When the watch is claimed, 아델 keeps one end of the strap supported until 나디아 grips the other end.',
      'Begin with the watch already in 나디아’s right hand. 아델 tests what belongs to whom by pointing from the hat to the bag and phone. Let the owners answer without moving the bag off the chair or lifting the phone off its stand.',
      'The server checks who ordered each drink. 아델 claims the latte. 나디아 rejects the tea and 트랑 claims it, redirecting the handoff. Let 아델 notice the watch across the café only after the drinks are settled.',
      'Start from 아델 spotting the watch, then follow the questions to the laptop on the chair and the other unattended belongings. 장홍 tries to reassure 트랑 before 아델 discovers one more laptop by the restroom.',
      '루카스 must get near enough to read the teacher’s label by the restroom before naming the owner. 김 선생님 comes out drying both hands and finds the students already looking that way. Let the greeting reach them past 루카스. The labelled laptop stays on the table throughout.',
      '김 선생님 uses the first bite to help 루카스 put the taste into words. 트랑 tests the name of the gimbap and tries one piece. Separate speaking, biting and chewing so the line follows the completed bite.',
      '나디아 needs to return the book before 장홍 gets away. Follow the notice, call and secure handoff in that order. 장홍 acknowledges her with the book already in his hands. Hold the response on her empty hands and face.',
      '시우 uses the belongings as a quiet way into the students’ conversation. Allow the readers to answer without leaving their places. Keep the open workbook supported in both his hands until its owner answers.',
      '트랑 answers while looking at the workbook in 시우’s hands. Let the questions travel from the study materials to the watch. The search for 준영 takes both seated listeners along the line 시우 points out through the window.',
      '준영 tests his recognition of 루카스, then judges his control of the ball before inviting him onto the team. Let the men leave together to screen right. The ball stays at its last grass mark and the bottle stays put.',
      '트랑 and 나디아 include the viewer in a guessing game. Allow the viewer to see the book and bag before their owners are named. Keep the same recording lens and library doorway behind both presenters.',
      'Continue from the presenters already facing the same phone. 트랑 asks the viewer for support and 나디아 backs her up. After the tap, hold both presenters against the entrance for the editor to add the title later.'
    ]],
    '2-2': ['abb123e0', [17,19,16,15,17,5,18,10,10,13,14], [
      'Let each request grow out of the immediate need to keep up in class. 트랑 and 나디아 help each other while 장홍 checks what is available. Keep each writing tool with its current owner between questions.',
      '루카스 looks for a way to keep writing. Let the limit of what 아델 can supply redirect him to 트랑. Let 김 선생님 notice each interruption as 루카스 tries to ask quietly.',
      '루카스 starts writing in the borrowed notebook. Let pressure break the pencil tip against the page and stop the stroke. Resume writing only after 나디아 passes the pen into his grip.',
      '준영 and 루카스 make room in the meal for the arriving friends. Follow the invitation into the practical problem of what to eat with. Let 트랑 try to make her request understood before learning the word for the utensil.',
      '준영 tries to make the food manageable for everyone. Let 루카스 actually try the chopsticks before seeking an alternative. Keep each utensil with its recipient and each bite distinct from the next line.',
      '나디아 turns to 트랑 after the first request fails. 트랑 gets one tissue out and passes it over. 나디아 secures it before bringing it to her lips.',
      '아델 checks the color in the mirror and seeks help. The clerk solves the immediate problem before redirecting 나디아 to the pencils. Move the question of payment onto 나디아’s search inside her bag.',
      'Stay with the search long enough for the missing wallet to register. 트랑 checks whether anyone else can pay before volunteering her own money. Track the cash from her wallet into her hand.',
      '아델 checks each friend for an umbrella. Let the answers exhaust that option before 트랑 spots the shopping bags. Let each friend copy the solution with her own bag before the run begins.',
      '트랑 finds out whether 시우 has shelter and lets his return question open the way to share hers. Make room under the opened canopy before matching his walking pace in the rain.',
      '트랑 lets the viewer check each item as she empties the bag. Let the expected item fail to appear before she relates its absence to seeing 시우 again. Keep the recording viewpoint continuous.'
    ]],
    '2-3': ['7133cbc1', [8,7,4,10,2,7,3,9,6,6], [
      '트랑 is trying to get them out on time. The fallen frame gives 나디아 a reason to linger over the family. Let the clock restore the urgency. Set the frame firmly on the desk before leaving.',
      '루카스 wants the class to recognize his family. Let the questions pick out faces in the same picture while 김 선생님 follows the class. Settle on the brother before moving to his occupation.',
      '루카스 tries to impress the class with what his siblings do. Keep the family photo unchanged as he enlarges the area containing his sister, giving the others a chance to see who he means.',
      'The sender’s name turns the parcel into a question about family. 아델 uses the photograph and then the contents to answer it. Let the word about modelling draw 루카스 in before the magazine changes hands.',
      '루카스 tests whether there is another sister. 아델 takes the question at face value and offers the alternative. Give 트랑 and 나디아 the refusal as their cue to laugh together.',
      '나디아 helps 트랑 catch 시우’s attention. 시우 tries another language when the first question stalls. 트랑 uses the family photograph to take her place in the conversation.',
      'Let each answer bring the next family member into focus. When the question shifts to 나디아, keep her picture facing the others so 시우 can recognize a point they share.',
      'Let the family photograph hold everyone’s attention until the approaching ball interrupts it. 시우 absorbs its momentum, checks the seated pair and returns it securely. 준영 directs his apology to each person at risk.',
      'Recognition turns the apology into a conversation. Give 준영 room to answer the family question. 시우 draws him into the group and 트랑 makes the offer of friendship collective.',
      '트랑 helps a distant viewer identify each relative on the framed print. Let the address turn toward her family as she misses them. Complete the heart gesture before ending the recording.'
    ]]
  };

  function scriptKey(data) {
    const str=JSON.stringify(data.script.scenes.map(s=>[s.title,...s.rows.map(r=>[r.speaker||'',r.text||''])]));
    let n=2166136261;
    for(let i=0;i<str.length;i++)n=Math.imul(n^str.charCodeAt(i),16777619);
    return (n>>>0).toString(16);
  }
  function wanTasks(data, episode, groups) {
    const record=wanNotes[episode];
    if(!record || scriptKey(data)!==record[0] || groups.length!==record[1].length ||
       !groups.every((g,i)=>g.shot_ids.length===record[1][i]))return null;
    return record[2];
  }

  const lookup = (episode, sceneNumber) => notes[episode]?.[sceneNumber - 1];
  globalThis.StudioPerformance = {
    wanTasks,
    scene(episode, sceneNumber) {
      return lookup(episode, sceneNumber)?.[0] ?? '';
    },
    beat(episode, sceneNumber, cut) {
      return lookup(episode, sceneNumber)?.[1]?.[Number(cut?.number)] ?? '';
    }
  };
})();
