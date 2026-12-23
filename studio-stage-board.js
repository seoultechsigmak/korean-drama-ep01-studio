// One deterministic, chronological camera reference sheet per generation group.
// All times belong to the group. The player still receives the original cut's progress.
(() => {
  'use strict';

  const dimensions = ['X', 'Y', 'Z', 'Facing', 'Pose', 'Visible', 'HolderId', 'Hand', 'State', 'Screen'];
  function changed(item, key) {
    const before = 'from' + key, after = key[0].toLowerCase() + key.slice(1);
    if (!Object.hasOwn(item, before)) return false;
    const a = item[before], b = item[after];
    if (key === 'Facing') return (a ?? 0) !== (b ?? 0);
    if (key === 'Visible') return (a !== false) !== (b !== false);
    if (Array.isArray(a)) return JSON.stringify(a) !== JSON.stringify(b);
    return (a ?? null) !== (b ?? null);
  }

  function samples(cut, from, to) {
    const cam = cut.camera;
    const black = cut.blackout ? cut.blackoutAt ?? .72 : Infinity;
    if (black <= from) return [from];
    const marks = new Set();
    const add = t => { if (t > from && t < to && t < black) marks.add(t); };
    let moving = ['push', 'pull', 'pan'].includes(cam.motion)
      || ['TargetX', 'TargetY', 'TargetZ'].some(key => changed(cam, key));
    for (const [progress] of cam.path || []) add(progress);
    for (const event of cut.events || []) {
      add(event.at);
      moving = true;
    }
    if (cam.path?.length) moving = true;
    for (const item of [...cut.cast, ...cut.props]) {
      if (item.visible === false && !item.fromVisible) continue;
      for (const [t] of item.path || []) add(t);
      if (item.path?.length) moving = true;
      if (item.stateAt !== undefined) add(item.stateAt);
      const travel = dimensions.some(key => changed(item, key));
      const gesture = /reach|point|bend|wave|gesture|embrace|tap|pick|offer|give|walk|run/.test(item.activity || '');
      const transfer = !!item.arcHeight || changed(item, 'HolderId') || changed(item, 'Hand');
      if (travel || transfer || gesture) {
        moving = true;
        const begin = item.startDelay ?? 0, end = item.endAt ?? 1;
        add(begin);
        add(end);
        if (!cut.events?.length && !item.path && (transfer || gesture || changed(item, 'X') || changed(item, 'Y')))
          add((begin + end) / 2);
      }
      if (cam.overlay && cam.subjectIds.includes(item.id) && item.points?.length > 1) {
        moving = true;
        for (let i = 1; i < item.points.length - 1; i++) add((i + .5) / item.points.length);
      }
    }
    if (black <= to) {
      moving = true;
      add(Math.max(from, black - .001));
    }
    return moving ? [from, ...[...marks].sort((a, b) => a - b), to] : [(from + to) / 2];
  }

  const phaseNames = {pickup:'집기',grip:'잡기',release:'놓기',place:'배치',handoff:'인계',contact:'접촉',
    stop:'정지',open:'열기',close:'닫기',bite:'섭취',sip:'마심',store:'수납',point:'지목',fall:'낙하',
    embrace:'접촉',entry:'입장',gesture:'동작',load:'집기',lift:'들기',receive:'받기',support:'지지'};
  function allPanels(scene, entries) {
    if (!scene || !entries?.length) throw Error('구도표에 필요한 씬과 컷을 확인하세요.');
    return entries.flatMap(({cut, start, end, index, from = 0, to = 1}) => {
      if (!cut?.camera || cut.sceneId !== scene.id || !Number.isInteger(index) || index < 1 ||
          ![start, end, from, to].every(Number.isFinite) || end <= start || from < 0 || to > 1 || from >= to)
        throw Error('프리비즈 구간과 생성 시간을 확인하세요.');
      // The player can preview an editorial fade. The generation reference
      // must keep both hosts and the fixed set visible through the live hold.
      const live=cut.blackout && cut.sceneId==='E2-1-S06' ? {...cut,blackout:false} : cut;
      const times = samples(live, from, to);
      return times.map((progress, i) => {
        const single = times.length === 1;
        const elapsed = start + (end - start) * (progress - from) / (to - from);
        let suffix = '';
        for (let n = single ? 0 : i+1; n > 0; n = Math.floor((n-1)/26))
          suffix = String.fromCharCode(65 + (n-1)%26) + suffix;
        const label = String(index).padStart(2, '0') + suffix;
        const stamp = (single ? start.toFixed(2) + '–' + end.toFixed(2) : elapsed.toFixed(2)) + 's';
        const event = cut.events?.find(e => e.at === progress);
        const phase = phaseNames[event?.kind] || (single ? '' : i === 0 ? '시작' : i === times.length - 1 ? '끝' : '진행');
        return {cut:live, progress, label, stamp, phase};
      });
    });
  }

  // Four to eight frames: the start and end, hand-over moments first, then each new camera.
  function panels(scene, entries) {
    const all = allPanels(scene, entries), last = all.length - 1;
    if (all.length <= 8) return all;
    const held = /인계|접촉|낙하|집기|배치|받기/;
    const rank = (f, i) => i === 0 || i === last ? 0 : f.phase === '인계' || f.phase === '낙하' ? 1 :
      !f.cut.camera.held && (i === 0 || all[i-1].cut !== f.cut) ? 2 : held.test(f.phase) ? 3 : 4;
    const order = all.map((f, i) => [rank(f, i), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const keep = new Set();
    for (const level of [0, 1, 2, 3, 4]) {
      const rows = order.filter(o => o[0] === level).map(o => o[1]), room = 8 - keep.size;
      // Spread the choice over the whole clip when a level has more frames than places.
      if (rows.length <= room) rows.forEach(i => keep.add(i));
      else for (let n = 0; n < room; n++) keep.add(rows[Math.floor((n + .5) * rows.length / room)]);
    }
    return all.filter((_, i) => keep.has(i));
  }

  // Keep each frame at exactly 16:9 and leave all captions outside the picture.
  function grid(count) {
    let best;
    for (let cols = 1; cols <= Math.min(count, 16); cols++) {
      const rows = Math.ceil(count / cols);
      const ratio = (cols * 82 + 2) / (rows * 52 + 9);
      const cost = Math.abs(Math.log(ratio / 1.42)) + .96 * (cols * rows - count) / count;
      if (!best || best.cost > cost) best = {rows, cols, cost};
    }
    const {cols, rows} = best;
    const unit = Math.min(12, Math.floor(4096 / Math.max(cols * 82 + 2, rows * 52 + 9)));
    if (unit < 4) throw Error('구도표에 담을 장면이 너무 많습니다. 생성 묶음을 나눠 주세요.');
    return {cols, unit, width:(cols * 82 + 2) * unit, height:(rows * 52 + 9) * unit};
  }

  async function render(scene, entries) {
    const frames = panels(scene, entries);
    const {cols, unit:u, width, height} = grid(frames.length);
    if (document.fonts) {
      // Studio is a local-only alias. PCs without Pretendard use the player's OS fallback.
      await document.fonts.load('600 16px Studio, Pretendard, sans-serif', '프리비즈').catch(() => []);
      await document.fonts.ready;
    }
    const canvas = document.createElement('canvas'), tile = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    tile.width = u * 80; tile.height = u * 45;
    // Reuse a single frame buffer. Neither DPR, playback time nor viewport size participates.
    const opt = {alpha:false, willReadFrequently:true};
    const ctx = canvas.getContext('2d', opt);
    if (!ctx || !tile.getContext('2d', opt)) throw Error('구도표를 그릴 수 없습니다.');
    ctx.fillStyle = '#10232b';
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = 'middle';
    function line(text, x, y, limit, size, color, align = 'left') {
      ctx.font = '600 ' + Math.round(size*u) + 'px Studio, Pretendard, sans-serif';
      ctx.textAlign = align;
      ctx.fillStyle = color;
      ctx.fillText(text, x, y, limit);
    }
    line('구도 참조', 2*u, 4.5*u, 16*u, 3, '#9fe5d2');
    line('LIVE ACTION   /   CAMERA & BLOCKING ONLY', width-2*u, 4.5*u, width-23*u, 2.3, '#e2edf2', 'right');
    for (const [i, frame] of frames.entries()) {
      const {cut, progress, label, stamp, phase} = frame;
      const x = (2 + (i % cols) * 82) * u, y = (9 + Math.floor(i / cols) * 52) * u;
      window.StudioPrevisPlayer.drawStill(tile, scene, cut, progress);
      ctx.drawImage(tile, x, y);
      ctx.fillStyle = '#203c47';
      ctx.fillRect(x, y + 45*u, tile.width, 5*u);
      const middle = y + 47.6*u;
      line(label, x+1.2*u, middle, 8*u, 2.8, '#a0f0d2');
      line(stamp, x+10*u, middle, 21*u, 2.4, '#fff');
      line(phase, x+31*u, middle, 6*u, 2.2, '#a9c5d0');
      const caption = (cut.camera.held ? '유지 · ' : '') + (cut.camera.framing || cut.camera.mode);
      line(caption, x+78.8*u, middle, 39*u, 2.2, '#e3edf2', 'right');
      if (i % 3 === 2 && i + 1 < frames.length) await new Promise(done => setTimeout(done, 0));
    }
    tile.width = tile.height = 0;
    return canvas;
  }
  globalThis.StudioStageBoard = {render, panels};
})();
