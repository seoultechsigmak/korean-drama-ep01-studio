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
          1: 'Keep three occupied places and the two empty settings legible.',
          2: 'A light tap marks the tea meeting the wood. Keep the latte supported in the right hand.',
          3: 'Direct the fingertip at the latte still in the server’s hand.',
          4: 'Identify the drink while holding it steadily for the customer.',
          5: 'Keep the open right hand below the rim, ready to bear the weight.',
          6: 'Show the lower grip taking the load before the server’s fingers clear.',
          7: 'Make the amber tea the clear target beside the green drink.',
          8: 'Name the drink while it still rests on the table.',
          9: 'Let uncertainty shape the denial as the other customer notices the empty setting.',
          10: 'Point to self while the tea stays planted.',
          11: 'Keep the tea upright. Trang’s right grip takes the load before the server’s left hand lets go.',
          12: 'Stagger the sips within the prescribed timing, each drink going to its owner.',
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

  const lookup = (episode, sceneNumber) => notes[episode]?.[sceneNumber - 1];
  globalThis.StudioPerformance = {
    scene(episode, sceneNumber) {
      return lookup(episode, sceneNumber)?.[0] ?? '';
    },
    beat(episode, sceneNumber, cut) {
      return lookup(episode, sceneNumber)?.[1]?.[Number(cut?.number)] ?? '';
    }
  };
})();
