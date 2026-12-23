// Pictures of the references, and the X that takes one out of production.
(root => {
  // Display copies. Production always attaches the original kept in Higgsfield.
  const stills = {
    "prop|장홍의 책": "media/references/preview/book-janghong.jpg",
    "prop|김 선생님 노트북": "media/references/preview/laptop-kim.jpg",
    "prop|트랑의 동물 모양 필통": "media/references/preview/pencilcase-trang.jpg",
    "location|학교 앞 거리": "media/references/preview/street.jpg",
    "location|붕어방 잔디": "media/references/preview/lawn.jpg",
    "location|올리브영": "media/references/preview/store.jpg",
    "location|국제관": "media/references/preview/institute.jpg",
    "location|운동장벤치": "media/references/preview/bench.jpg",
    "location|향학로": "media/references/preview/avenue.jpg",
    "location|기숙사 로비": "media/references/preview/lobby.jpg",
    "location|카페 공연": "media/references/preview/concert.jpg",
    "character|장홍": "media/references/preview/janghong.jpg",
    "character|올리브영 직원": "media/references/preview/staff-store.jpg",
    "character|카페 직원": "media/references/preview/staff-cafe.jpg",
    "character|배달 직원": "media/references/preview/staff-delivery.jpg",
    "character|트랑(츄리닝)": "media/references/preview/trang-tracksuit.jpg"
  };
  const nfc = text => String(text || '').normalize('NFC');
  const category = r => r.role==='audio' || r.kind==='audio' || r.kind==='음성' ? 'voice' : r.category || 'etc';
  // Same text as ident() in studio_refs.py.
  const id = (episode, scene, r) => {
    const c = category(r);
    return [episode, r.castKey || c==='prop' ? '' : scene, c, nfc(r.castKey || r.label)].join('|');
  };
  const still = r => r.url || stills[category(r)+'|'+nfc(r.castKey || r.locationPhoto || r.label).split(' · ')[0]] || '';
  const removable = r => ['character','location','prop','etc'].includes(category(r)) && !r.previsSheet && !r.depends_on_group;

  let api = null, items = {};
  const pictures = new Map();
  function configure(options) { api = options; }
  async function load() {
    items = (await api.post('refList')).items;
    pictures.clear();
    paint();
  }
  async function picture(key) {
    const token = key+'|'+items[key].made;
    if (!pictures.has(token)) {
      const task = api.post('refImage', {id:key}).then(({content, mime}) =>
        URL.createObjectURL(new Blob([Uint8Array.from(atob(content), c => c.charCodeAt(0))], {type:mime})));
      task.catch(() => pictures.delete(token));
      pictures.set(token, task);
    }
    return pictures.get(token);
  }
  async function change(action, card, control) {
    control.disabled = true;
    try {
      items[card.dataset.ref] = await api.post(action, {id:card.dataset.ref});
      paint();
      api.changed();
    } catch (error) {
      card.querySelector('.ref-note').textContent = error.message;
      control.disabled = false;
    }
  }
  function draw(card) {
    const key = card.dataset.ref, state = items[key] || {removed:0, made:''};
    const label = card.querySelector('.ref-label')?.textContent || '이미지';
    const place = card.querySelector('.ref-image,.ref-placeholder');
    const show = src => {
      const link = document.createElement('a'), img = document.createElement('img');
      link.className = 'ref-image'; link.href = src; link.target = '_blank'; link.rel = 'noopener';
      img.src = src; img.alt = label; img.loading = 'lazy';
      link.append(img);
      card.querySelector('.ref-image,.ref-placeholder').replaceWith(link);
    };
    const blank = text => {
      const box = document.createElement('div');
      box.className = 'ref-placeholder'; box.textContent = text;
      card.querySelector('.ref-image,.ref-placeholder').replaceWith(box);
    };
    if (!place) return;
    const own = state.made && (state.removed || !card.dataset.still);
    if (own) {
      const made = state.made;
      blank('불러오는 중…');
      picture(key).then(src => { if (items[key]?.made === made) show(src); }, error => blank(error.message));
    } else if (state.removed) blank('뺀 이미지');
    else if (card.dataset.still) show(card.dataset.still);
    else blank('아직 없음');

    card.querySelectorAll('.ref-remove,.ref-restore,.ref-note').forEach(e => e.remove());
    const note = document.createElement('p');
    note.className = 'ref-note';
    note.setAttribute('role', 'status');
    card.append(note);
    if (!api?.online()) return;
    if (own || !state.removed && card.dataset.still) {
      const remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'ref-remove'; remove.textContent = '×';
      remove.title = '이 이미지 빼기'; remove.setAttribute('aria-label', label+' 빼기');
      remove.onclick = () => change('refRemove', card, remove);
      card.append(remove);
    }
    if (state.removed) {
      const restore = document.createElement('button');
      restore.type = 'button'; restore.className = 'ref-restore'; restore.textContent = '앞 이미지로 되돌리기';
      restore.onclick = () => change('refRestore', card, restore);
      card.append(restore);
    }
  }
  function paint(host = document) { for (const card of host.querySelectorAll('.reference[data-ref]')) draw(card); }
  // Cards in the prompt list know their reference. The scene number comes with the list.
  function name(host, episode, scene) {
    for (const card of host.querySelectorAll('.reference[data-ref-item]')) {
      card.dataset.ref = id(episode, scene, JSON.parse(card.dataset.refItem));
    }
    paint(host);
  }
  function card(key, r, label, text) {
    const box = document.createElement('div'), title = document.createElement('p'), info = document.createElement('small');
    const blank = document.createElement('div');
    box.className = 'reference'; blank.className = 'ref-placeholder'; title.className = 'ref-label';
    title.textContent = label; info.textContent = text;
    if (removable(r)) { box.dataset.ref = key; box.dataset.still = still(r); }
    else blank.textContent = category(r)==='voice' ? '음성' : '이미지';
    box.append(blank, title, info);
    return box;
  }
  root.StudioRefs = {configure, load, id, still, removable, name, paint, card};
})(globalThis);
