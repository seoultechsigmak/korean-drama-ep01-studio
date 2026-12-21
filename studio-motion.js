// Only stage directions are classified. Spoken examples, scene-wide notes,
// camera instructions and lists of visible props are not actions.
(function (root) {
  'use strict';
  const levels = ['reaction','dialogue','movement','handoff','complex'];
  const seconds = [45,45,30,20,15];
  const target = (rank, limit) => Math.min(limit, seconds[rank]);

  const complex = [
    /젓가락.{0,22}(?:입|먹|떡)|(?:어깨|팔꿈치)에.{0,8}(?:손|팔)|(?:양손|왼손|오른손).{0,10}(?:바꿔|옮겨|갈아)|(?:책|교재|표지|케이스|가방).{0,14}(?:펴|펼|열|닫|수납|넣|꺼내)/,
    /\b(?:dribbl\w*|kicks?|chopsticks?|footwork|shoulder embrace|hooks? (?:an |his |her )?arm|switch\w* hands|tucks? .{0,30}into|open\w* .{0,18}(?:book|case|cover|bag))\b/i,
    /떨어(?:뜨|트)|바닥.{0,10}(?:떨어|줍|주워)|부딪|미끄러져/,
    /(?:안경|케이스|액자).{0,16}(?:집어|꺼내|빼내|열어|열고|닫아|떨|들어 올|주워|줍)/,
    /악수|포옹|껴안|어깨동무|손을\s*(?:맞잡|잡|뻗어.{0,8}잡)|손을 내밀.{0,14}잡|젓가락.{0,20}(?:집|쥐|나눠)/,
    /(?:손으로|손가락|양손).{0,15}(?:집어|집고|벗기|뜯|접어|끼워|조립|묶|맞물|비틀|돌려|쥐고)/,
    /드리블|(?:책|페이지).{0,10}넘기|입술에\s*바|우산.{0,10}(?:펴며|펼치)|(?:뚜껑|지퍼|단추|끈|나사).{0,8}(?:열|닫|풀|끼|채|묶|조이)/,
    /\b(?:drops? (?:the|a|an|her|his)|slips? (?:off|out of)|shakes? hands|handshake|hugs?|embraces?|dribbl\w*|fumbles?|collid\w*)\b/i,
    /\b(?:unscrews?|unzip\w*|fastens?|ties? (?:the|a)|flips? through|interlock\w* fingers|twists? (?:the|a) (?:lid|cap))\b/i,
    /\b(?:open\w*|retriev\w*|pick\w* up|lift\w*) (?:a |the |her |his )?(?:glasses case|case|umbrella)\b/i,
    /\b(?:pick\w* up|grip\w*) .{0,30}chopsticks\b/i
  ];
  const handoff = [
    /내려놓|내려\s*놓|(?:놓|올려|집어|들어|꺼내|받아)\s*(?:놓|올리|들|든|둔|둔다)|[에를을]\s*(?:놓는|놓고|놓아|놓는다|집어|집는다|받는다|내민다|수납)/,
    /\b(?:place[sd]?|pick\w* up|sets? down|puts? down|sets? .{1,30} down|lift\w* (?:a |the |her |his ))\b/i,
    /건네|건넨|건넬|건넸|전달(?:하|한|해|받|된)|넘겨(?:주|받)|에게.{0,12}넘긴|손에\s*쥐여/,
    /(?:[을를]|에게)\s*(?:주며|주고|준다|받아 들|내민|내밀어 주)|나눠\s*주|주고\s*받/,
    /\b(?:hands? (?:over|it|her|him|the|a|an)|handing|hand-?off|(?:passes|pass|passing|offers?|receives?|accepts?) (?:it|her|him|the|a|an))\b/i,
    /\b(?:gives?|giving) [^.!?]{0,22}\b(?:book|notebook|tea|drink|cup|tray|key|watch|bag|pen|pencil|bottle|envelope|box|card|package|object|prop|ticket)\b/i
  ];
  const movement = [
    /다가[가온간오와]|일어나|자리에서\s*일어|걸어[가나간오온와]|걸어\s*들|뛰어[가나간오온와]|뛰기 시작|달려[가나간오온와]/,
    /(?:함께|나란히|따라|학생들|사람|두 명|세 명|여러 명|식판|둘이|일행|서로).{0,20}(?:이동|교차|걷|앉는|일어|떠나|헤어진|지나|나간|나가|들어|나오|달리)/,
    /(?:문|방|마당|교실|복도).{0,8}(?:들어[오온와]|나온|나가|나선)/,
    /\b(?:walks?|walking|approach(?:es|ing)?|runs? (?:to|towards?|across|out|into)|rises? (?:from|and)|steps? (?:closer|forward|away|towards?))\b/i,
    /\b(?:(?:cross|crosses|crossing) (?:the|a|an|each|paths)|enters? (?:the|a|through)|comes? (?:along|over|toward)|emerges? from)\b/i,
    /\b(?:both|together|group|students|friends|people|actors|they|pair|two|three) [^.!?]{0,22}(?:stand|sit|move|exit|run|leave|gather|follow|approach)\b/i
  ];

  function classify(direction, speaking = false, cut) {
    const rank=classifyText(direction,speaking);
    if(!cut || rank==='complex')return rank;
    // Use the staged start and end marks even in a silent or dialogue panel.
    let score=levels.indexOf(rank);
    const events=cut.events||[];
    if(events.length>1 || events.some(e=>!['place','pickup','handoff','show','point','entry','exit'].includes(e.kind)
        || e.hand==='both' || /foot/i.test(e.hand))) return 'complex';
    if(events.length)score=Math.max(score,events.some(e=>['entry','exit','point'].includes(e.kind))?2:3);
    let transfers=0;
    for(const p of cut.props||[]){
      if(p.type==='fixture'||(p.visible===false && p.fromVisible===false))continue;
      const prior=Object.hasOwn(p,'fromHolderId')?p.fromHolderId:p.holderId;
      if(prior && prior===p.holderId && p.hand && p.fromHand && p.hand!==p.fromHand)return 'complex';
      if((p.fromState!==p.state && /open|closed|loaded|empty|inside|stored|zip|opened|fold|shut|꺼냄|열림|닫힘/i.test([p.fromState,p.state].join(' ')))
        || p.containerId!==p.fromContainerId && Object.hasOwn(p,'fromContainerId'))return 'complex';
      if(prior!==p.holderId && (prior||p.holderId)){
        if(++transfers>1 || [p.hand,p.fromHand].includes('both'))return 'complex';
        score=Math.max(score,3);
      }
    }
    if(cut.cast?.some(a=>Math.hypot(a.x-a.fromX,a.y-a.fromY)>.55 || a.fromPose && a.pose && a.fromPose!==a.pose))score=Math.max(score,2);
    return levels[score];
  }

  function classifyText(direction, speaking) {
    const text = direction.replace(/\s+/g,' ').trim();
    if(complex.some(pattern=>pattern.test(text)))return 'complex';
    // Exclude idioms such as 말을 건네다, "give a nod" and "give the reply".
    const physical=text.replace(/(?:말|인사|질문|미소|대화|눈빛|농담|시선|덕담|안부|신호|대사|good night)[을를]?\s*(?:건네|건넨|건넬|건넸|주고\s*받|주며|준다)/gi,'');
    if(handoff.some(pattern=>pattern.test(physical)))return 'handoff';
    if(movement.some(pattern=>pattern.test(text)))return 'movement';
    return speaking ? 'dialogue' : 'reaction';
  }

  function describe(items, limit, duration, adaptive) {
    const rank = items.reduce((n,item)=>Math.max(n,levels.indexOf(item.level)),0);
    const cap = target(rank,limit);
    return {level:levels[rank], target:cap, exception:Boolean(adaptive && duration>cap)};
  }

  // A unit is an original timed interval, not a line of prompt text. Cost
  // comparison is lexicographic: never sever speech or a held frame merely
  // to fit more material. A single uncuttable take can exceed its preferred
  // length, but never the model's limit including lead-in and final hold.
  function partition(items, limit, lead = 0, hold = 1000, episodeVoices) {
    const n = items.length, best = Array(n+1);
    const priorities = ['words','held','count','turns','breaks','short','mixed','front'];
    best[n]={words:0,held:0,count:0,turns:0,breaks:0,short:0,mixed:0};
    const maxVoices=limit===30?5:10;
    const rank=items.map(s=>levels.indexOf(s.level));
    const joins = Array(n+1).fill(0);
    // A drop, retrieval and reveal (or a pass and receipt) may straddle
    // reverse angles. Keep short action runs together including a reaction.
    for(let i=0;i<n;i++){
      if(rank[i]<2)continue;
      for(let j=i+1;j<n&&j<=i+3;j++){
        if(rank[j]<2)continue;
        if(rank[j]===rank[i])for(let k=i+1;k<=j;k++)joins[k]=1;
        break;
      }
    }
    for(let i=n-1;i>=0;--i){
      if(items[i].locked)continue;
      const voices=new Map(), kinds=new Set();
      let duration=hold+(i===0?lead:0), hardest=0, indivisible=true;
      for(let j=i;j<n;++j){
        const item=items[j], end=j+1, next=items[end], tail=best[end];
        duration+=item.ms;
        if(duration>limit*1000)break;
        hardest=Math.max(hardest,rank[j]);
        if(rank[j]>=2)kinds.add(rank[j]);
        // A held camera can bridge a settled action with the same framing.
        // Never cut inside a protected gesture or an unfinished word.
        if(j>i && !item.locked && !item.word && (!item.held || item.settled))indivisible=false;
        if(duration>target(hardest,limit)*1000 && !indivisible)break;
        for(const name of item.voices || [])voices.set(name,(voices.get(name)||0)+1);
        if(!tail || duration<2000)continue;
        if(voices.size>maxVoices && j>i &&
          [...voices].filter(([name,count])=>root.StudioVariants?.regularVoice(name) ||
            !episodeVoices || episodeVoices.get(name)>count).length>maxVoices)continue;
        const candidate={
          end, words:tail.words+Number(Boolean(next?.word)), held:tail.held+Number(Boolean(next?.held)),
          count:tail.count+1, turns:tail.turns+Number(Boolean(next?.turn)),
          breaks:tail.breaks+joins[end], short:tail.short+Math.max(0,5000-(duration-hold)),
          mixed:tail.mixed+Math.max(0,kinds.size-1), front:-duration
        };
        const current=best[i];
        const key=current&&priorities.find(k=>candidate[k]!==current[k]);
        if(!current || (key&&candidate[key]<current[key]))best[i]=candidate;
      }
    }
    return best;
  }

  root.StudioMotion={classify, describe, partition};
  if(typeof module==='object' && module.exports)module.exports=root.StudioMotion;
})(typeof window!=='undefined' ? window : globalThis);
