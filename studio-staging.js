// Compose the actual submission from the same cut instances as the review player.
// No network or paid work here. Only the loopback review can materialize files.
(function(root){
  'use strict';
  const version='previs-v1';
  const image=r=>r.role==='image'||r.role==='start_image';
  const stripTitle=t=>String(t||'').replace(/^S#\d+[. ·]+/i,'').replace(/\s*\/\s*(낮|밤|오전|오후|저녁|아침|해질녘|새벽|D|N)\s*$/i,'').trim();
  const digest=url=>url?.match(/-([a-f0-9]{12})\.\w+$/i)?.[1]||url;
  const promptTag=/@IMAGE\d+/gi;
  // Older episodes have editorial direction baked into their prompt cards.
  // Remove superseded *template* camera notes only, preserving dialogue and edits.
  const oldCamera=/^(?:(?:공간 배치|렌즈와 높이|첫 화면 인물|구도·앵글|화면 구성|카메라|화면 위치|시작 화면|중간 화면|끝 화면|자리 기준|컷 중간 시점의 화면 배치|촬영 설정):|카메라 · )/;
  function clean(text,group) {
    const source=new Set(group.text.split(/\r?\n/));
    return text.split(/\r?\n/).filter(line=>!source.has(line)||!oldCamera.test(line))
      .map(line=>source.has(line)?line.replace(/^(CUT \d+ \[[^\]]+\] · \S+) — .+$/,'$1'):line).join('\n');
  }
  function stageEntries(g,p,plan,cuts,parts) {
    const times=root.StudioShotPlan.timeline(p.prompt,[]).ranges;
    if(times.length!==g.shot_ids.length)throw Error('편집한 구간 수와 프리비즈 컷 수가 다릅니다. 시간 표기를 복원해 주세요.');
    const entries=g.shot_ids.map((id,j)=>{
      const cut=cuts.get(id);
      if(!cut||cut.sceneId!==g.scene_id)throw Error(id+'의 프리비즈가 없습니다. 대본을 다시 불러오세요.');
      let from=0,to=1;
      if(id===g.continuation_shot_id){
        const spans=parts.get(id);
        if(!spans||spans.length!==2||!spans.every(n=>n>0))throw Error('연속 셀카의 분할 구간을 확인하세요.');
        const split=spans[0]/(spans[0]+spans[1]);
        if(g.continuation_part===1)to=split;else from=split;
      }
      return {cut,index:j+1,num:times[j].num,start:times[j].start,end:times[j].end,from,to};
    });
    const scene=plan.scenes.find(s=>s.id===g.scene_id);
    if(!scene||!entries.length)throw Error('씬 배치를 찾지 못했습니다. 프리비즈를 다시 확인하세요.');
    return {scene:{id:scene.id,title:scene.title,stage:scene.stage},entries};
  }
  function photosFor(scene,refs) {
    const results=root.StudioLocations.references(scene).map(r=>r.private?
      {label:r.label,locationPhoto:r.label,url:''}:{label:r.label,url:r.url,guide:r.guide});
    if(!results.length) {
      for(const r of refs)if(r.category==='location'&&r.url)results.push({label:r.label,url:r.url});
    }
    if(!results.length) {
      const title=stripTitle(scene.title);
      results.push({label:title,lookupTitle:title,url:''});
    }
    return results;
  }

  const GENERATED_LINK=/^Match the exact camera position and framing of the last frame of @VIDEO1\. Continue the same shot\.$/;

  const keepKey=g=>'keep-previous:'+g.id;
  function keepPrevious(g){try{return root.localStorage.getItem(keepKey(g))==='1'}catch{return false}}

  function compile(data,groups,plans,selected){
    const plan=data.previs_plan||data.review_plan;
    const cuts=new Map((plan?.cuts||[]).map(c=>[c.id,c]));
    const lookup=new Map(groups.map(g=>[g.id,g]));
    const parts=new Map();
    for(const g of groups)if(g.continuation_shot_id){
      const id=g.continuation_shot_id,i=g.shot_ids.indexOf(id);
      const t=root.StudioShotPlan.timeline(g.text,[]).ranges[i];
      if(!parts.has(id))parts.set(id,[]);
      if(t)parts.get(id)[g.continuation_part-1]=t.end-t.start;
    }
    const out=[];
    let prev,inventory,problem,firstGroup,previousCut;
    // People, places and props keep one number through the scene, whichever clip was selected.
    // Only this clip's own storyboard is attached, numbered after them.
    for(const p of plans){
      const g=lookup.get(p.id);
      if(!g || prev!==g.scene_id){
        prev=g?.scene_id;previousCut=null;inventory=new Map();firstGroup=new Map();problem='';
      }
      if(selected.has(p.id))out.push(p);
      try{
        if(problem)throw Error(problem);
        if(!g||!plan)throw Error('검토한 프리비즈가 없어 생성할 수 없습니다.');
        const board=stageEntries(g,p,plan,cuts,parts);
        const audit=root.StudioStageText.audit(board,previousCut,g.adaptive!==false);
        previousCut=board.entries.at(-1).cut;
        p.previsAudit=audit;
        p.errors.push(...audit.errors.map(msg=>'프리비즈 자체 검수 · '+msg));
        const photos=photosFor(board.scene,p.refs);
        const aliases=new Map(),locs=new Set(),used=new Set();
        const bind=(key,r)=>{
          if(!inventory.has(key)){
            firstGroup.set(key,p.sequence);
            inventory.set(key,{...r,tag:'@IMAGE'+(inventory.size+1),assetKey:key});
          }
          return inventory.get(key).tag;
        };
        const bindPlace=photo=>{
          const key='PLACE:'+g.scene_id+':'+(digest(photo.url)||photo.locationPhoto||photo.lookupTitle);
          const tag=bind(key,{...photo,role:'image',realLocation:true,previous:false,category:'location',
            label:'장소 사진 · '+photo.label});
          locs.add(tag);
          return tag;
        };
        for(const r of p.refs.filter(image)){
          if(r.category==='location'){
            const same=photos.findIndex(photo=>r.url&&digest(photo.url)===digest(r.url));
            const pick= same>=0?same:photos.findIndex((_,i)=>!used.has(i));
            if(pick<0)throw Error('장소 참조가 중복됩니다. 사진과 태그를 확인하세요.');
            aliases.set(r.tag,bindPlace(photos[pick]));used.add(pick);
          }else{
            aliases.set(r.tag,bind(r.assetKey,r));
          }
        }
        for(const photo of photos)bindPlace(photo);
        const boardTag='@IMAGE'+(inventory.size+1);
        p.refs=[...[...inventory.values()].map(r=>({...r,inherited:firstGroup.get(r.assetKey)<p.sequence})),
          {role:'image',category:'etc',url:'',previous:false,tag:boardTag,assetKey:'BOARD:'+p.id,inherited:false,
            label:'프리비즈 구도표 · S#'+p.scene+' 묶음 '+p.sequence,previsSheet:true,board,boardId:p.id},
          ...p.refs.filter(r=>!image(r))];
        // Every clip stands on its own unless a person turns the earlier clip on:
        // an attached clip flattens the picture and lets one rejection stop the rest of the scene.
        const base=new Set(String(g.text).split(/\r?\n/).map(l=>l.trim()));
        const wrote=p.prompt.split('\n').some(l=>/@VIDEO1/i.test(l)&&!/^@VIDEO1[ \t]*=/i.test(l)&&!GENERATED_LINK.test(l)&&!base.has(l.trim()));
        const body=p.prompt.replace(/^[^\n]*@VIDEO1[^\n]*\n?/gim,'');
        if(p.previousId&&!wrote&&!keepPrevious(g)){
          p.refs=p.refs.filter(r=>!r.previous);p.previousLinked=false;p.prompt=body;
        }
        const maximum=p.limit===30?20:50;
        if(inventory.size+1>maximum)p.errors.push('구도표와 장소 사진을 포함해 이미지 '+(inventory.size+1)+'장입니다. 모델 한도 '+maximum+'장 안에서 묶음을 조정하세요.');
        p.stageTags=[boardTag];p.stageVersion=version;
        const edited=p.prompt;
        let prompt=clean(p.prompt,g).replace(promptTag,t=>aliases.get(t.toUpperCase())||t);
        const notes=[];
        for(const r of p.refs.filter(r=>r.realLocation||r.previsSheet)){
          const line=r.tag+' = '+r.label+(r.realLocation?' · '+(r.guide||'actual site, architecture, materials and fixed furnishings only.'):
            ' · current composition and motion only.');
          const re=new RegExp('^'+r.tag+'[ \\t]*=[^\\n]*','m');
          if(re.test(prompt))prompt=prompt.replace(re,()=>line);else notes.push(line);
        }
        const rules=['PREVIS / '+p.id, ...notes,
          'Use '+[...locs].join(', ')+' for the real location and '+boardTag+' for this segment. Follow its numbered panels in time order as live action. Never show the grid, labels, blocks or photographic bystanders. On cast sheets with a right-hand close-up, use only that portrait for facial identity and the left full-body views for build and clothes. Never reproduce face masks from a sheet.',
          'The following reviewed staging overrides conflicting camera, position and movement notes. Keep screen direction, eyelines, paths, handedness and prop marks. No mirroring, resets or unmotivated jumps. Keep all scripted dialogue and timing.',
          'Use unbranded objects. Do not copy optional bags or hand props from character sheets. Use only the scripted props, owners and positions. Prop references specify appearance only. Do not reproduce studio backdrops or add objects. Keep the scripted lettering exact, only on the designated object.',
          ...(g.scene_id==='E2-1-S01'?["The bag on the chair belongs to Trang. Adele does not wear or carry a shoulder bag."]:[]),
          ...(g.scene_id==='E2-1-S02'?[p.refs.some(r=>r.category==='prop'&&r.label.includes('김 선생님'))?
            'Only the laptop by the restroom has the label 김 선생님. Leave the other laptops unlabelled.':
            'Both the chair laptop and the far tabletop laptop are blank and unlabelled.']:[]),
          ...(g.scene_id==='E2-1-S05'?['Use one logo-free World Cup style football throughout.']:[]),
          root.StudioStageText.describe(board.scene,board.entries)];
        const tail=root.StudioPromptFinish?.instructions;
        const pos=tail&&prompt.lastIndexOf(tail);
        const insertAt=pos>=0&&tail?pos:prompt.length;
        const checks=root.StudioStageText.motionChecks(board.entries,p.shots,p.promptVersion);
        if (/MOTION CHECKS/i.test(prompt) || /NaN|undefined|Infinity/.test(checks))
          throw Error('샷별 동작 지시가 중복되었거나 누락되었습니다.');
        p.prompt=prompt.slice(0,insertAt).trimEnd()+'\n\n'+rules.join('\n')+'\nEND PREVIS\n\n'+checks+'\n\n'+prompt.slice(insertAt);
        if(!rules.at(-1)||/NaN|undefined|Infinity/.test(rules.at(-1)))throw Error('구도 정보에 누락된 값이 있습니다.');
        // Everything above is checked in the studio and on the server. Only this text goes to the model.
        p.finalPrompt=root.StudioFinalPrompt.build(p,g,edited.replace(promptTag,t=>aliases.get(t.toUpperCase())||t),rules.at(-1));
      }catch(e){
        problem=e.message;
        p.errors.push('프리비즈 연결 실패 · '+problem);
      }
    }
    return out;
  }

  const files=new WeakMap();
  function fileFor(ref){
    const board=ref.board;
    if(!board?.entries?.length)throw Error('구도표 원본이 없습니다. 수정된 제작실에서 다시 확인하세요.');
    if(!files.has(board)){
      const work=(async()=>{
        const canvas=await root.StudioStageBoard.render(board.scene,board.entries);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95));
        canvas.width=canvas.height=0;
        if(!blob?.size)throw Error('구도표를 만들 수 없습니다.');
        return new File([blob],ref.boardId+'_previs.jpg',{type:blob.type});
      })();
      files.set(board,work);
      work.catch(()=>files.delete(board));
    }
    return files.get(board);
  }
  function preview(ref) {
    const section=document.createElement('details'),head=document.createElement('summary');
    head.textContent=ref.tag+' · '+ref.label+' 보기';section.append(head);
    section.ontoggle=async()=>{
      if(!section.open||section.children.length>1)return;
      const status=document.createElement('p');status.textContent='구도표를 준비하고 있습니다…';section.append(status);
      try{
        const file=await fileFor(ref);
        if(!section.isConnected)return;
        const img=new Image();img.alt=ref.label;img.style.cssText='width:100%;height:auto;display:block';
        const url=URL.createObjectURL(file);
        img.onload=img.onerror=()=>URL.revokeObjectURL(url);
        img.src=url;status.replaceWith(img);
        const save=document.createElement('button');save.type='button';save.textContent='구도표 저장';
        save.onclick=()=>{const a=document.createElement('a');a.download=file.name;
          a.href=URL.createObjectURL(file);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);};
        section.append(save);
      }catch(e){status.textContent=e.message;}
    };
    return section;
  }
  root.StudioStaging={compile,fileFor,preview,version,keepKey,keepPrevious};
})(globalThis);
