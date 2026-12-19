// One roster for legacy episodes, imported scripts, both durations and the file browser.
// Only public media paths or catalogue names and digests cross the Pages boundary.
(function(root) {
  'use strict';
  const catalog = root.StudioCastCatalog;
  if (catalog?.version !== 1) return;
  const compact = value => String(value || '').normalize('NFC').replace(/\s+/g,'');
  const keys = new Map(Object.keys(catalog.characters).map(k => [compact(k),k]));
  for (const [alias,name] of Object.entries({
    엄마:'트랑 엄마', 김시우:'시우', 이준영:'준영', 배달원:'배달 직원',
    카페점원:'카페 직원', 올리브영점원:'올리브영 직원'
  })) keys.set(alias,name);

  function identity(name, sceneTitle) {
    const key=compact(name);
    if (key==='점원'||key==='직원') {
      const place=compact(sceneTitle);
      if (/올리브영/.test(place)) return '올리브영 직원';
      if (/카페|커피숍/.test(place)) return '카페 직원';
    }
    return keys.get(key) || name;
  }

  const label = (name,voice) => name+(voice?' 음성 v3':' 캐릭터시트');
  const old = root.StudioReferenceLibrary;
  const linked = [];
  for (const [role,entries] of [['character',catalog.characters],['voice',catalog.voices]]) {
    const voice = role==='voice';
    for (const [castKey,entry] of Object.entries(entries)) {
      const base = old.find(r=>r.character===castKey&&r.role===role);
      const {url,filename,sha256} = entry;
      if (!/^[0-9a-f]{64}$/.test(sha256) || !filename || typeof url!=='string' ||
          (url && !url.startsWith('media/'))) throw Error('등록한 자료를 확인하세요. '+castKey);
      linked.push({...base,kind:voice?'audio':'image',role,character:castKey,castKey,
        castSha256:sha256,sha256,url,filename,label:label(castKey,voice),
        episodes:base?.episodes || [], aliases:[base?.filename,...(base?.aliases||[])].filter(Boolean)});
    }
  }
  root.StudioReferenceLibrary = [...linked.filter(r=>r.kind==='image'),
    ...old.filter(r=>!r.character), ...linked.filter(r=>r.kind==='audio')];

  // Keep script names and reference numbers stable even when the same role has
  // different names in two scenes. The selected outfit belongs to this scene.
  function wardrobe(scene,name) {
    if (!scene?.rows || !name) return '';
    const costume=/츄리닝|추리닝|트레이닝복|입은|입고|갈아입|차림|복장|의상|유니폼|운동복|옷을|셔츠|재킷|잠옷|원피스|샤워 가운|wearing|jacket|sweater|t-shirt|jeans/i;
    const cast=scene.rows.find(x=>x.sourceKind==='cast')?.text;
    const solo=cast?.includes(name) && !/[\/,&·]/.test(cast);
    return [...new Set(scene.rows.filter(x=>x.kind!=='dialogue' && x.text &&
      (x.text.includes(name)||solo) && costume.test(x.text)).map(x=>x.text))].join(' ').slice(0,600);
  }

  function bind(r,group) {
    const voice=r.category==='voice';
    if(!r.character || (!voice && r.category!=='character')) return r;
    const direction=voice?'':wardrobe(group.castScene,r.character);
    const name=identity(r.character,group.scene_title);
    const castKey=name==='트랑' && /츄리닝|추리닝|트레이닝복/.test(direction) ? '트랑(츄리닝)' : name;
    const entry=linked.find(x=>x.castKey===castKey && x.role===r.category);
    if (!entry) return {...r,wardrobe:direction};
    const {castSha256,sha256,filename,url,label}=entry;
    // Old keys survive only for draft migration. The reference passed to both
    // models identifies the file in the common catalogue.
    return {...r,castKey,castSha256,sha256,filename,url,label,status:'ready',wardrobe:direction,
      assetKey:(voice?'AUDIO:':'IMAGE:')+castSha256,legacyKey:r.legacyKey || r.assetKey,
      legacyFilename:r.legacyFilename || r.filename,legacyLabel:r.legacyLabel || r.label};
  }

  // Do not replace dialogue or user-written directions. Only replace old filenames
  // within the corresponding cast slot, including the legacy "시아" voice label.
  function rebind(text,refs,group) {
    const references=refs.map(r=>bind(r,group));
    const active=new Map(references.filter(r=>r.castKey).map(r=>[r.tag,r]));
    const updated=text.replace(/^(@(?:AUDIO|IMAGE)\d+)[ \t]*=[^\n]*/gm,(line,tag)=>{
      const r=active.get(tag);
      if (!r) return line;
      if(r.category==='voice') return line.replace(/(?:\S+(?: 엄마)? 목소리|[^\s·=]+(?: 엄마)?_v\d+)\.wav/gi,()=>r.filename);
      if(r.legacyFilename && r.legacyFilename!==r.filename) line=line.replace(r.legacyFilename,()=>r.filename);
      if(r.wardrobe && r.character==='트랑'){
        line=line.replace(/Long black wavy hair, light blue denim jacket[^.]*\./,'Long black wavy hair.');
      }
      return line;
    });
    return {references,text:updated};
  }

  function library(episodes) {
    const usage=new Map();
    for (const [number,data] of Object.entries(episodes)) {
      for (const n of [30,45]) for (const g of root.StudioVariants.groups(data,number,n)) {
        const active=root.StudioProduction?.edited(g)||g;
        for (const r of active.references.filter(r=>r.castKey)) {
          const key=r.category+':'+r.castKey;
          if(!usage.has(key))usage.set(key,new Set());
          usage.get(key).add(number);
        }
      }
    }
    return root.StudioReferenceLibrary.map(r=>r.castKey
      ? {...r,episodes:[...(usage.get(r.role+':'+r.castKey)||[])]} : r);
  }

  // The historical prompt comparison cards store display names without roles.
  // Keep the archived script intact but point the playable cards at the same cast.
  function candidate(group) {
    const references=group.references.map(r=>{
      const head=r.label.replace(/\s+(?:캐릭터시트|외형|얼굴·|음색).*$/,'');
      const character=head==='TRANG'?'트랑':head==='NADIA'?'나디아':head;
      if(!keys.has(compact(character)))return r;
      const category=r.kind==='음성'?'voice':'character';
      return bind({...r,character,category},group);
    });
    return {...group,references};
  }

  // Resolve private thumbnails only after a click in the local review application.
  // Signed locations never enter the source catalogue, drafts or handoff data.
  async function preview(button) {
    const key=button.dataset.castPreview;
    const ref=linked.find(r=>r.castKey===key && r.kind==='image');
    if (!ref || !root.StudioProduction?.castPhoto) return;
    const current=button.nextElementSibling;
    if (current?.classList.contains('cast-thumbnail')) {
      current.remove();
      button.textContent='캐릭터시트 보기';
      return;
    }
    button.disabled=true;
    try {
      const img=new Image();
      img.className='cast-thumbnail';
      img.alt=ref.label;
      img.referrerPolicy='no-referrer';
      img.src=ref.url || (await root.StudioProduction.castPhoto(key,ref.castSha256)).url;
      await img.decode();
      button.after(img);
      button.textContent='캐릭터시트 닫기';
    } catch {
      button.textContent='시트 확인 실패 · 다시 보기';
    } finally {
      button.disabled=false;
    }
  }
  root.StudioCast={identity,rebind,library,wardrobe,preview,candidate};
})(globalThis);
