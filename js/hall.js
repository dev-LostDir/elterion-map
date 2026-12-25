/* За открытыми воротами: горящая надпись, трещина через хребет и зал с горном.
   Что написано и какой город верный, знает только база (см. story.js). Подключается после gate.js. */
window.ElterionHall = function (App, hooks) {
  'use strict';
  const map = App.map, LL = App.toLL, box = map.getContainer(), TAU = Math.PI * 2;
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ez = x => (x = cl(x), x * x * (3 - 2 * x)), mix = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
  const rng = n => () => (n = Math.imul(n ^ n >>> 15, n | 1), n ^= n + Math.imul(n ^ n >>> 7, n | 61), ((n ^ n >>> 14) >>> 0) / 4294967296);
  const DOOR = [3292, 1960], READ = 'elterion-map-door', RUN = 5.2;
  const pics = {};
  let task = null, S = null, T = 0, glow = null, loading = null; // S: { read, open, busy, lit, bits }

  function load() {
    if (!loading) loading = Promise.all(['cold', 'fire'].map(n => new Promise((ok, no) => { const i = pics[n] = new Image(); i.onload = ok; i.onerror = no; i.src = 'assets/forge/hall-' + n + '.webp'; })).concat(document.fonts.load('60px "Ruslan Display"', 'Горн').catch(() => {})));
    loading.catch(() => { loading = null; });
    return loading;
  }
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), q = x.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,240,200,1)'); q.addColorStop(.18, 'rgba(255,176,70,.75)'); q.addColorStop(.5, 'rgba(255,90,15,.22)'); q.addColorStop(1, 'rgba(255,60,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 128, 128); return c; })();

  // ---------- Трещина от города до ворот ----------
  let crack = null;
  function makeCrack(from) { // ломаная со сколами и боковыми ветками
    const r = rng(515), R = (a, b) => a + r() * (b - a); let p = [from, [2250, 2030], [2500, 1985], [2760, 2030], [3030, 1990], DOOR];
    for (let k = 0, m = 34; k < 4; k++, m *= .55) p = p.flatMap((q, i) => { if (!i) return [q]; const o = p[i - 1]; return [[(o[0] + q[0]) / 2 + (r() - .5) * m, (o[1] + q[1]) / 2 + (r() - .5) * m * 2], q]; });
    let s = 0; const main = p.map((q, i) => { if (i) s += Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]); return [q[0], q[1], s]; });
    const arms = []; main.forEach((q, i) => { if (i < 3 || i > main.length - 5 || r() > .42) return; let a = (r() < .5 ? -1 : 1) * R(.6, 1.3), x = q[0], y = q[1]; const l = [[x, y]]; for (let j = 0; j < 4; j++) { const d = R(12, 30); a += (r() - .5) * .9; x += Math.cos(a) * d; y += Math.sin(a) * d; l.push([x, y]); } arms.push({ at: q[2], l }); });
    return { main, arms, len: s };
  }
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.className = 'gate-fx'; cv.hidden = true; box.appendChild(cv);
  function spot(x, y, r, a) { if (a <= .005) return; g.globalAlpha = Math.min(1, a); g.drawImage(dot, x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1; }
  function draw(dt) {
    const w = box.clientWidth, h = box.clientHeight, q = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * q) || cv.height !== Math.round(h * q)) { cv.width = Math.round(w * q); cv.height = Math.round(h * q); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    const a = map.latLngToContainerPoint(LL(0, 0)), k = map.getZoomScale(map.getZoom(), 0), big = cl(.32 / k, .8, 2.2);
    g.setTransform(q * k, 0, 0, q * k, q * a.x, q * a.y); g.lineJoin = g.lineCap = 'round';
    const e = T - S.lit, start = ez(e / .8), gone = 1 - ez((e - RUN - 2.2) / 2.5), u = cl((e - .7) / RUN), main = crack.main, head = crack.len * (u * u * .35 + u * .65), beat = .8 + .2 * Math.sin(T * 3.1);
    let H = main[0]; for (const p of main) { if (p[2] > head) break; H = p; }
    g.globalCompositeOperation = 'lighter'; spot(main[0][0], main[0][1] - 10, 260 * big, start * (.75 + .1 * Math.sin(T * 9)) * gone); // город вспыхивает первым
    if (u > 0) { // тёмный разлом, внутри жар
      const lines = [[main.filter(p => p[2] <= head), 1], ...crack.arms.filter(r => r.at < head).map(r => [r.l.slice(0, 2 + Math.floor(cl((head - r.at) / 130) * 3)), .5])];
      const path = l => { g.beginPath(); l.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); };
      g.globalCompositeOperation = 'source-over'; lines.forEach(([l, f]) => { path(l); g.lineWidth = 15 * f * big; g.strokeStyle = `rgba(20,8,3,${.8 * gone})`; g.stroke(); });
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = beat * gone;
      lines.forEach(([l, f]) => { for (const [lw, c] of [[60, 'rgba(255,60,5,.10)'], [30, 'rgba(255,80,10,.16)'], [8, 'rgba(255,110,25,.9)'], [3, 'rgba(255,225,150,1)']]) { path(l); g.lineWidth = lw * f * big; g.strokeStyle = c; g.stroke(); } });
      g.globalAlpha = 1;
    }
    if (u > 0 && u < 1) { spot(H[0], H[1], 130 * big, 1); spot(H[0], H[1], 42 * big, 1); for (let i = 0; i < dt * 130; i++) { const an = rnd(0, TAU), v = rnd(20, 190) * big; S.bits.push({ x: H[0], y: H[1], vx: Math.cos(an) * v, vy: Math.sin(an) * v - 90 * big, t: T, l: rnd(.3, 1), r: rnd(4, 11) * big }); } }
    const door = ez((e - .7 - RUN) / .9); spot(DOOR[0], DOOR[1], 420 * big * (.7 + .3 * door), door * gone); spot(DOOR[0], DOOR[1], 120 * big, door * gone);
    S.bits = S.bits.filter(b => T - b.t < b.l); S.bits.forEach(b => { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 150 * dt; spot(b.x, b.y, b.r, 1 - (T - b.t) / b.l); });
    g.globalCompositeOperation = 'source-over';
    if (e > RUN + 1.5 && !S.in) { S.in = true; enter(true); }
    if (e > RUN + 5) { S.lit = -1; S.busy = false; S.bits = []; cv.hidden = true; }
  }

  // ---------- Надпись в темноте за воротами ----------
  function stone(c, p, w, h, r, top, bot, grain = 1) {
    c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 9; c.shadowOffsetY = 4; c.fillStyle = '#5d5a55'; c.fill(p, 'evenodd'); c.restore();
    c.save(); c.clip(p, 'evenodd'); const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, top); q.addColorStop(1, bot); c.fillStyle = q; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 4200 / grain / grain; k++) { c.fillStyle = r() < .5 ? 'rgba(0,0,0,.13)' : 'rgba(255,250,235,.09)'; const z = (1 + r() * 4) * grain; c.fillRect(r() * w, r() * h, z, z * .7); } c.restore();
  }
  function inscription(cc) {
    const w = 660, h = 760, r = rng(77), c = cc.getContext('2d'), lines = task.lines; cc.width = w; cc.height = h;
    const arch = m => { const p = new Path2D(); p.moveTo(m, h - 14); p.lineTo(m, 290 + m * .2); p.quadraticCurveTo(m, m * .8, w / 2, m * .8); p.quadraticCurveTo(w - m, m * .8, w - m, 290 + m * .2); p.lineTo(w - m, h - 14); p.closePath(); return p; };
    const hole = arch(76); c.save(); c.clip(hole); c.fillStyle = '#040406'; c.fillRect(0, 0, w, h);
    if (pics.cold && pics.cold.naturalWidth) { c.globalAlpha = .5; c.drawImage(pics.cold, 330, 0, 940, 1000, 0, -20, w, h * .98); c.globalAlpha = 1; }
    const v = c.createRadialGradient(w / 2, h * .5, 60, w / 2, h * .5, 420); v.addColorStop(0, 'rgba(3,3,5,.45)'); v.addColorStop(1, 'rgba(3,3,5,.93)'); c.fillStyle = v; c.fillRect(0, 0, w, h); c.restore();
    const ring = new Path2D(); ring.addPath(arch(14)); ring.addPath(hole); stone(c, ring, w, h, r, '#77716a', '#4a4640');
    c.lineWidth = 3; c.strokeStyle = 'rgba(15,12,9,.65)'; c.stroke(arch(45)); c.strokeStyle = 'rgba(255,250,235,.16)'; c.stroke(arch(48)); c.lineWidth = 5; c.strokeStyle = 'rgba(8,6,5,.8)'; c.stroke(hole);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '400 42px "Ruslan Display"';
    lines.forEach((t, i) => { const y = 432 + (i - (lines.length - 1) / 2) * 82; c.fillStyle = '#ff9a3c'; c.shadowColor = '#ff6a14'; [30, 14, 4].forEach(b => { c.shadowBlur = b; c.fillText(t, w / 2, y); }); c.shadowBlur = 0; c.fillStyle = '#ffd9a0'; c.globalAlpha = .55; c.fillText(t, w / 2, y); c.globalAlpha = 1; });
  }

  // ---------- Зал ----------
  const dlg = document.createElement('dialog'); dlg.className = 'hall'; dlg.setAttribute('aria-label', 'Зал с горном');
  dlg.innerHTML = '<canvas></canvas><button type="button" aria-label="Выйти из зала">✕</button>'; document.body.appendChild(dlg);
  const hc = dlg.querySelector('canvas'), hg = hc.getContext('2d'); let motes = [], came = 0, leaf = null, near = 0; // near: насколько подошли к наковальне
  function scene(c, w, h, zoom) { // холодный свет от ворот и дыхание углей
    if (!pics.fire || !pics.fire.naturalWidth || !pics.cold.naturalWidth) { c.fillStyle = '#07090e'; c.fillRect(0, 0, w, h); return; }
    const k = Math.max(w / 1600, h / 1000) * zoom, W = 1600 * k, H = 1000 * k, x = (w - W) / 2, y = (h - H) * .56, b = api.guest && api.guest.awake() ? .95 + .04 * Math.sin(T * 6) : .24 + .13 * (.5 + .5 * Math.sin(T * 1.15)) + .025 * Math.sin(T * 7.1) * Math.sin(T * 3.7), fx = x + W * .5, fy = y + H * .6;
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.drawImage(pics.cold, x, y, W, H); c.globalCompositeOperation = 'lighter'; c.globalAlpha = b; c.drawImage(pics.fire, x, y, W, H);
    c.globalAlpha = b * .45; c.drawImage(dot, fx - 330 * k, fy - 290 * k, 660 * k, 500 * k);
    if (!App.calm.matches && motes.length < 34 && Math.random() < .12) motes.push({ x: rnd(-80, 80), v: rnd(16, 42), t: T, l: rnd(3, 7), s: rnd(0, TAU), r: rnd(2, 5) });
    motes = motes.filter(m => T - m.t < m.l);
    motes.forEach(m => { const e = T - m.t, r = m.r * 2.4 * k; c.globalAlpha = Math.sin(Math.PI * e / m.l) * .8; c.drawImage(dot, fx + (m.x + Math.sin(e * 1.3 + m.s) * 26) * k - r, fy - m.v * e * k - r, 2 * r, 2 * r); });
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  function makeLeaf() { // створка: филёнки и половина клейма
    const c = document.createElement('canvas'); c.width = 500; c.height = 1000; const x = c.getContext('2d'), p = new Path2D(); p.rect(0, 0, 500, 1000); stone(x, p, 500, 1000, rng(31), '#5a554f', '#2c2925', .4);
    for (const [a, b, w, h] of [[60, 60, 380, 250], [60, 690, 380, 250]]) { x.lineWidth = 10; x.strokeStyle = 'rgba(10,8,6,.55)'; x.strokeRect(a, b, w, h); x.lineWidth = 3; x.strokeStyle = 'rgba(255,250,235,.16)'; x.strokeRect(a + 9, b + 9, w - 18, h - 18); }
    x.lineWidth = 22; x.strokeStyle = x.fillStyle = 'rgba(12,9,7,.7)'; x.beginPath(); x.arc(500, 500, 130, 0, TAU); x.stroke(); x.fillRect(430, 430, 140, 52); x.fillRect(487, 482, 26, 98);
    const q = x.createLinearGradient(440, 0, 500, 0); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.6)'); x.fillStyle = q; x.fillRect(440, 0, 60, 1000); return c;
  }
  function hallDraw(dt) {
    const q = Math.min(2, devicePixelRatio || 1), W0 = Math.round(dlg.clientWidth * q), H0 = Math.round(dlg.clientHeight * q), e = App.calm.matches ? 99 : T - came, op = ez((e - .7) / 2.6);
    if (hc.width !== W0 || hc.height !== H0) { hc.width = W0; hc.height = H0; }
    const w = W0, h = H0, guest = api.guest;
    if (guest && guest.crown()) { guest.draw(hg, w, h, q, dt); return; }
    near = guest && guest.on() ? cl(near + (e > 4.4 ? dt / 1.6 : 0)) : 0;
    if (near > .5) { guest.draw(hg, w, h, q, dt); if (near < 1) { hg.globalAlpha = 1; hg.fillStyle = `rgba(0,0,0,${1 - ez(near * 2 - 1)})`; hg.fillRect(0, 0, w, h); } return; }
    hg.setTransform(1, 0, 0, 1, 0, 0); scene(hg, w, h, (1 + .14 * ez((e - .8) / 7)) * (1 + .8 * near * near * 4)); if (near > 0) { hg.fillStyle = `rgba(0,0,0,${ez(near * 2)})`; hg.fillRect(0, 0, w, h); return; }
    hg.fillStyle = `rgba(0,0,0,${.75 * (1 - ez((e - 1) / 3))})`; hg.fillRect(0, 0, w, h);
    if (op >= 1) return;
    leaf = leaf || makeLeaf();
    const d = (w / 2 + 20 * q) * op, k = Math.max(w / 2 / 500, h / 1000), W = 500 * k, H = 1000 * k, y = (h - H) / 2 + (op > 0 ? Math.sin(T * 60) * 1.5 * q : 0);
    hg.drawImage(leaf, w / 2 - W - d, y, W, H); hg.save(); hg.translate(w / 2 + W + d, y); hg.scale(-1, 1); hg.drawImage(leaf, 0, 0, W, H); hg.restore();
    const s = ez(e / .7) * (1 - ez(op * 9)); hg.globalCompositeOperation = 'lighter'; hg.fillStyle = `rgba(255,130,40,${.8 * s})`; hg.fillRect(w / 2 - 2 * q, 0, 4 * q, h); hg.globalCompositeOperation = 'source-over';
  }
  function enter(first) {
    if (!S || !S.open || dlg.open) return;
    if (first) App.sound('doors', { wait: .7 }); motes = []; came = first ? T : T - 99; near = first ? 0 : 1; if (api.guest) api.guest.enter(); App.closePanel(); dlg.showModal(); wake();
  }
  dlg.querySelector('button').onclick = () => dlg.close();
  const aim = f => e => { const r = hc.getBoundingClientRect(), k = hc.width / r.width; return f((e.clientX - r.left) * k, (e.clientY - r.top) * k); };
  hc.addEventListener('pointerdown', aim((x, y) => { if (api.guest && near > .5) api.guest.press(x, y); }));
  hc.addEventListener('pointermove', aim((x, y) => { hc.style.cursor = api.guest && near > .5 && api.guest.over(x, y) ? 'pointer' : ''; }));
  dlg.addEventListener('keydown', () => { if (api.guest) api.guest.noise(); });
  dlg.addEventListener('close', () => { const o = task && App.findById(api.guest && api.guest.leave() || task.place); if (o && S && S.open) App.select(o, false); });

  // ---------- Карточка перевала ----------
  const mine = o => S && task && o.id === task.place;
  const before = { html: App.storyHtml, panel: App.onPanel, knock: App.onKnock };
  App.storyHtml = o => !mine(o) ? before.html(o) : S.open ? '<button type="button" class="hall-pic" aria-label="Войти в зал с горном"><canvas width="660" height="520"></canvas></button>'
    : '<canvas class="gate-slab hall-text" role="img" aria-label="Надпись за воротами: ' + App.esc(task.text) + '"></canvas>';
  App.onPanel = o => {
    before.panel(o);
    if (mine(o)) {
      const me = S, pic = document.querySelector('#panel .hall-pic');
      if (pic) { pic.onclick = () => enter(false); load().catch(() => {}).then(wake); return; }
      if (!S.read) { S.read = true; if (!task.trial) try { localStorage.setItem(READ, '1'); } catch (e) {} light(); }
      const ink = () => { const c = document.querySelector('#panel .hall-text'); if (c && S === me) inscription(c); };
      ink(); load().then(ink, () => {});
    } else if (asked(o)) setTimeout(() => { if (asked(o)) name(); }); // город нашли поиском или по ссылке
  };
  const asked = o => !!(S && task && S.read && !S.open && !S.busy && o.id === task.key);
  App.onKnock = o => { if (before.knock(o)) return true; if (!asked(o)) return false; name(); return true; };

  // ---------- Город назван ----------
  function name() {
    const me = S; S.busy = true;
    Promise.all([hooks.open(), load().catch(() => {})]).then(() => {
      if (S !== me) return;
      S.open = true; light(); App.closePanel();
      if (App.calm.matches) { S.busy = false; enter(true); return; }
      const t = App.findById(task.key); crack = makeCrack([t.x, t.y + 12]);
      const b = L.latLngBounds([LL(1850, 1700), LL(3450, 2250)]); if (!map.getBounds().contains(b)) map.flyToBounds(b, { duration: .7 });
      S.lit = T + .3; S.in = false; S.bits = []; cv.hidden = false; wake();
    }, () => { if (S === me) S.busy = false; });
  }

  // Пока надпись не прочитана, в воротах тлеет свет
  function light() {
    const on = !!(S && !S.read && !S.open);
    if (on && !glow) { glow = L.imageOverlay(dot.toDataURL(), L.latLngBounds([LL(DOOR[0] - 170, DOOR[1] - 170), LL(DOOR[0] + 170, DOOR[1] + 170)]), { pane: 'under', className: 'hall-glow' }).addTo(map); }
    else if (!on && glow) { glow.remove(); glow = null; }
  }

  let running = false, prev = 0, shown = 0;
  function wake() { if (!running) { running = true; prev = performance.now(); requestAnimationFrame(frame); } }
  function frame(now) {
    const dt = cl((now - prev) / 1000, 0, .2); prev = now; T += dt;
    const fire = S && S.lit >= 0, pic = !dlg.open && document.querySelector('#panel:not([hidden]) .hall-pic canvas');
    if (fire) draw(dt);
    if (dlg.open) hallDraw(dt);
    else if (pic && now - shown > 40) { shown = now; scene(pic.getContext('2d'), 660, 520, 1.12); }
    running = !!(S && (S.lit >= 0 || dlg.open || pic && !App.calm.matches));
    if (running) requestAnimationFrame(frame);
  }
  map.on('move zoom', () => { if (S && S.lit >= 0) draw(0); });

  // ---------- Состояние из базы ----------
  // t: { state, text, lines, place, key } или null, если до надписи ещё не дошли
  function set(t) {
    const old = task && task.text, was = S && S.open;
    if (!t) { S = task = null; cv.hidden = true; if (dlg.open) dlg.close(); }
    else {
      task = Object.assign({}, t);
      if (!S || S.open && !t.state && !S.busy) {
        let read = false; if (!t.trial) try { read = localStorage.getItem(READ) === '1'; } catch (e) {}
        S = { read, open: !!t.state, busy: false, lit: -1, in: true, bits: [] }; cv.hidden = true; if (dlg.open) dlg.close();
      } else if (t.state && !S.busy) S.open = true; // дверь открыл мастер
      load().catch(() => {});
    }
    light();
    if (old !== (task && task.text) || was !== (S && S.open)) App.refreshPanel();
  }
  // guest — то, что происходит у наковальни (song.js); open() показывает зал сразу, без створок
  const api = { set, dlg, dot, guest: null, open: () => { if (!dlg.open) { came = T - 99; App.closePanel(); dlg.showModal(); } wake(); }, enter, get S() { return S; }, get T() { return T; } };
  return api;
};
