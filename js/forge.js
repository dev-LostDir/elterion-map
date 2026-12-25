/* Предметы на столе вокруг карты и всё, что с ними можно делать. Пока загадка молчит, они просто лежат картинками.
   Когда история включена, поверх карты работает холст: компас, дымка, предмет игрока и его слово.
   Что кому принадлежит и какие слова откроются, знает только база (см. story.js). */
window.ElterionForge = function (App, hooks) {
  'use strict';
  const map = App.map, box = map.getContainer(), table = box.querySelector('.leaflet-table-pane img'), TABLE = [-1752, -1664, 7600], TAU = Math.PI * 2;
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ez = x => (x = cl(x), x * x * (3 - 2 * x)), mix = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
  const HEAT = { dark: [150, 6, 34], cherry: [255, 62, 22], orange: [255, 158, 28], yellow: [255, 232, 84], white: [255, 246, 226] };
  // Предметы: место на столе, ширина картинки в точках карты, её высота в долях ширины, поворот; hit — за что берут: отрезок и радиус в долях ширины
  const THINGS = {
    hammer: { at: [3640, -715], w: 730, h: 1.3, rot: 0.15, hit: [[0, -.34], [0, .46], .15] },
    anvil: { at: [-650, 640], w: 1340, h: 1, rot: 0.05, hit: [[-.2, 0], [.25, 0], .2] },
    brand: { at: [-640, 2800], w: 1010, h: 630 / 1350, rot: 0.04, hit: [[-.36, 0], [.42, 0], .09] },
    lens: { at: [4540, 250], w: 330, h: 1, rot: 0.3, hit: [[0, 0], [0, 0], .4] },
    ring: { at: [2280, -275], w: 260, h: 1, rot: -0.35, hit: [[0, -.1], [0, .15], .26] },
    lantern: { at: [5917, 1522], w: 680, h: 1350 / 930, rot: 0.16, hit: [[0, -.35], [0, .42], .2] }
  };
  const CANDLES = [[-129, -588], [-1456, 981], [-1179, 3203], [2058, 4230], [5426, 744]];
  const SEAL = [4793, 2835], SPY = [[1560, -608], [2500, -500]];
  const HOME = [3720, 2680]; // знак луны на карте, он же компас

  const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.className = 'forge'; cv.hidden = true; box.appendChild(cv);
  const pics = {};
  let loading = null;
  function load() {
    loading = loading || Promise.all(['hammer', 'anvil', 'brand', 'ice', 'lens', 'ring', 'lantern', 'lanternoff', 'sign'].map(n => new Promise((ok, no) => { const i = new Image(); i.onload = () => { pics[n] = i; ok(); }; i.onerror = no; i.src = (n === 'sign' ? 'assets/table/' : 'assets/forge/') + n + '.webp'; })));
    loading.catch(() => { loading = null; });
    return loading;
  }

  // ---------- Предметы, пока их не трогают: обычные картинки на столе ----------
  for (const n in THINGS) {
    const t = THINGS[n], R = 1000, e = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), h = t.w * t.h;
    const [X, Y, W, H] = n === 'lantern' ? [-700, -840, 1400, 1680] : [-t.w / 2, -h / 2, t.w, h];
    e.setAttribute('viewBox', [-R, -R, 2 * R, 2 * R].join(' ')); e.setAttribute('class', 'forge-still'); e.setAttribute('aria-hidden', 'true');
    e.innerHTML = (n === 'lantern' ? ['still'] : n === 'brand' ? ['brand', 'ice'] : [n]).map(f => `<image href="assets/forge/${f}.webp" x="${X}" y="${Y}" width="${W}" height="${H}" transform="rotate(${t.rot * 360 / TAU})"/>`).join('');
    L.svgOverlay(e, L.latLngBounds(App.toLL(t.at[0] - R, t.at[1] + R), App.toLL(t.at[0] + R, t.at[1] - R)), { pane: 'props', interactive: false }).addTo(map);
  }

  // ---------- Заготовки ----------
  function make(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ez(x - i), v = ez(y - j); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
  const fbm = (x, y) => .5 * noise(x, y) + .27 * noise(x * 2.1 + 5, y * 2.1) + .15 * noise(x * 4.3, y * 4.3 + 9) + .08 * noise(x * 8.7 + 2, y * 8.7);
  const puffs = [0, 1, 2, 3].map(k => make(128, 128, (c, w, h) => { const d = c.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 64, y - 64) / 64, a = cl(1 - r) ** 1.5 * cl((fbm(x / 26 + k * 31, y / 26) - .28) * 2.6), i = (y * w + x) * 4; d.data[i] = 105 + 90 * a; d.data[i + 1] = 178 + 50 * a; d.data[i + 2] = 255; d.data[i + 3] = a * 255; } c.putImageData(d, 0, 0); }));
  const glow = (r, gg, b) => make(64, 64, c => { const q = c.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, `rgba(255,255,255,1)`); q.addColorStop(.16, `rgba(${r},${gg},${b},.9)`); q.addColorStop(.45, `rgba(${r},${gg},${b},.28)`); q.addColorStop(1, `rgba(${r},${gg},${b},0)`); c.fillStyle = q; c.fillRect(0, 0, 64, 64); });
  const DOT = {}; for (const k in HEAT) DOT[k] = glow(...HEAT[k]); DOT.blue = glow(110, 185, 255); DOT.fire = glow(255, 140, 40); DOT.green = glow(90, 230, 90); DOT.marsh = make(64, 64, c => { const q = c.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(120,235,90,.9)'); q.addColorStop(.4, 'rgba(70,190,60,.35)'); q.addColorStop(1, 'rgba(60,170,50,0)'); c.fillStyle = q; c.fillRect(0, 0, 64, 64); });
  DOT.haze = make(64, 64, c => { const q = c.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(95,175,255,1)'); q.addColorStop(1, 'rgba(95,175,255,0)'); c.fillStyle = q; c.fillRect(0, 0, 64, 64); });
  const smoke = puffs.map(p => make(128, 128, c => { c.drawImage(p, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#b9b4ad'; c.fillRect(0, 0, 128, 128); }));
  const edge = {}, sil = {}, dim = {}, melt = [];
  // Насколько светло в точке стола: свет картинки, грубо, по самым ярким местам вокруг; погашенные свечи темнят округу
  let lum = null; const LW = 76, LH = 64;
  function light(x, y) {
    if (!lum) return 1;
    const u = (x - TABLE[0]) / TABLE[2] * LW - .5, v = (y - TABLE[1]) / (TABLE[2] * LH / LW) * LH - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, L = (p, q) => p < 0 || q < 0 || p >= LW || q >= LH ? 0 : lum[q * LW + p];
    let l = mix(mix(L(i, j), L(i + 1, j), a), mix(L(i, j + 1), L(i + 1, j + 1), a), b);
    CANDLES.forEach((c, k) => { if (!S.candles[k].on) l *= 1 - .85 * ez(1.3 - Math.hypot(x - c[0], y - c[1]) / 620) * ez((T - S.candles[k].off) / .5); });
    return ez((l - .09) / .15) * (1 - S.dark);
  }
  function measure() {
    const d = make(LW, LH, c => { c.imageSmoothingQuality = 'high'; c.drawImage(table, 0, 0, LW, LH); }).getContext('2d').getImageData(0, 0, LW, LH).data, a = new Float32Array(LW * LH), m = new Float32Array(LW * LH), o = new Float32Array(LW * LH);
    for (let i = 0; i < a.length; i++) a[i] = (d[i * 4] * .5 + d[i * 4 + 1] * .4 + d[i * 4 + 2] * .1) / 255;
    const box = (src, dst, r, f, z) => { for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { let s = z, n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const p = x + i, q = y + j; s = f(s, p < 0 || q < 0 || p >= LW || q >= LH ? 0 : src[q * LW + p]); n++; } dst[y * LW + x] = z === 0 && f === add ? s / n : s; } }, add = (p, q) => p + q;
    box(a, m, 1, Math.max, 0); box(m, o, 2, add, 0); lum = o;
  }
  let ready = '';
  function prepare(n) { // заготовки нужны только для предмета этого игрока
    if (ready === n) return;
    if (!lum) measure();
    if (!dim.lantern) { // затемнённый фонарь виден всем
      const l = pics.lanternoff, w = 160, h = Math.round(w * l.height / l.width);
      dim.lantern = make(w * 2, h * 2, x => { x.drawImage(l, 0, 0, w * 2, h * 2); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#000'; x.fillRect(0, 0, w * 2, h * 2); });
    }
    { // контур предмета: откуда идёт дымка
      const p = pics[n], w = 160, h = Math.round(w * p.height / p.width), c = make(w, h, x => { x.drawImage(p, 0, 0, w, h); if (n === 'brand') x.drawImage(pics.ice, 0, 0, w, h); }), d = c.getContext('2d').getImageData(0, 0, w, h).data, pts = [];
      const solid = (x, y) => { const i = (y * w + x) * 4; return d[i + 3] > 150 && d[i] + d[i + 1] + d[i + 2] > 95; };
      for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) if (solid(x, y)) pts.push([(x - w / 2) / w, (y - h / 2) / w]);
      sil[n] = pts;
      edge[n] = make(w * 2 + 80, h * 2 + 80, x => { x.globalAlpha = .16; pts.forEach(q => x.drawImage(DOT.haze, (q[0] * w + w / 2) * 2 + 40 - 20, (q[1] * w + h / 2) * 2 + 40 - 20, 40, 40)); });
    }
    ready = n;
    if (n !== 'brand' || melt.length) return;
    const w = 450, h = 210, src = make(w, h, x => x.drawImage(pics.ice, 0, 0, w, h)).getContext('2d').getImageData(0, 0, w, h);
    for (let k = 0; k <= 14; k++) melt.push(make(w, h, x => { const o = x.createImageData(w, h); o.data.set(src.data); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const e = Math.hypot((i - 145) / 190, (j - 105) / 80), a = cl((1.32 - k / 14 * 1.75 - e * .75 + (fbm(i / 34, j / 34) - .5) * .8) * 7); o.data[(j * w + i) * 4 + 3] *= a; } x.putImageData(o, 0, 0); }));
  }

  // ---------- Состояние ----------
  let S = null, T = 100, task = null; // task: { item, state, heat, word }; слово приходит, когда предмет проснулся
  function reset() {
    Lens.close();
    const it = {}; for (const n in THINGS) it[n] = { x: THINGS[n].at[0], y: THINGS[n].at[1], rot: THINGS[n].rot, lift: 0, hov: 0 };
    S = { it, awake: false, ask: false, wake: -9, hold: null, hover: null, done: -1, flash: -9, strike: -1, melt: 0, wet: 0, snap: -1, candles: CANDLES.map(() => ({ on: true, off: -9 })), dark: 0, mist: [], bits: [], wordAt: null,
      rest: 0, comp: { x: HOME[0], y: HOME[1], out: 0, up: false, back: false, ang: -.6, vel: 0, spin: 0 } };
  }
  const my = () => task, thing = () => S.it[task.item];
  const away = () => { const i = thing(), c = S.comp; return Math.atan2(c.y - i.y, c.x - i.x); }; // прочь от предмета
  function finish(x, y, size) { if (S.done >= 0) return; S.done = T; S.wordAt = [x, y, size]; App.sound('word'); hooks.done(); }
  // Где встаёт слово, если предмет уже отработал раньше
  const SPOTS = { hammer: [-550, 648, 440], brand: [-640, 2400, 460], lens: [2050, 90, 350], ring: [SEAL[0], SEAL[1] + 500, 350], lantern: [5917, 722, 460] };
  function awaken(t) { task.word = t.word; task.heat = t.heat; S.ask = false; S.rest = 0; S.awake = true; S.wake = T; S.comp.spin = S.comp.up ? 30 : 0; }
  function passed(before) { // before: слово открыто давно, без появления
    S.awake = true; S.strike = S.snap = -1; S.hold = null; Lens.close(); S.it.lens.gone = false; S.it.lens.sc = 1;
    if (task.item === 'brand') { S.melt = S.wet = 1; S.follow = true; }
    if (task.item === 'ring') S.flash = before ? -9 : T;
    if (task.item === 'ring') S.sealed = true;
    if (!before) App.sound('word'); S.done = before ? T - 99 : T; S.wordAt = SPOTS[task.item].slice();
  }

  // ---------- Указатель ----------
  function rect() { const r = table.getBoundingClientRect(), b = box.getBoundingClientRect(), k = TABLE[2] / r.width; return { k, ox: TABLE[0] + (b.left - r.left) * k, oy: TABLE[1] + (b.top - r.top) * k, b }; }
  function at(e) { const r = rect(); return [r.ox + (e.clientX - r.b.left) * r.k, r.oy + (e.clientY - r.b.top) * r.k, r.k]; }
  function inside(n, x, y, pad) { const o = S.it[n], t = THINGS[n], c = Math.cos(-o.rot), s = Math.sin(-o.rot), dx = x - o.x, dy = y - o.y, u = (dx * c - dy * s) / t.w, v = (dx * s + dy * c) / t.w, [a, b, r] = t.hit, l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, q = l ? cl(((u - a[0]) * (b[0] - a[0]) + (v - a[1]) * (b[1] - a[1])) / l) : 0; return Math.hypot(u - a[0] - (b[0] - a[0]) * q, v - a[1] - (b[1] - a[1]) * q) < r + (pad || 0) / t.w; }
  const shut = () => !S || !S.on || box.classList.contains('drawing') || App.editMode || document.documentElement.classList.contains('intro');
  function pick(p) { // что под указателем и можно ли это трогать
    if (shut()) return null;
    const c = S.comp, pad = 14 * p[2] * (matchMedia('(pointer: coarse)').matches ? 1.4 : .3);
    if (Math.hypot(p[0] - c.x, p[1] - c.y) < Math.max(c.out < .01 ? 190 : 140 + 90 * c.out, 18 * p[2])) return 'compass';
    if (!S.awake || S.snap >= 0 || S.strike >= 0) return null;
    if (my().item === 'lantern') { const i = CANDLES.findIndex((q, k) => Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.max(150, 16 * p[2])); if (i >= 0) return i; }
    return inside(my().item, p[0], p[1], pad) ? my().item : null;
  }
  let ours = false; // это нажатие досталось предмету, а не карте
  box.addEventListener('pointerdown', e => {
    if (e.isPrimary) ours = false;
    if (!e.isPrimary || e.button || e.target.closest('.leaflet-control')) return;
    const p = at(e), h = pick(p); if (h === null) return;
    ours = true; e.stopPropagation(); e.preventDefault(); map.dragging.disable();
    if (typeof h === 'number') { snuff(h); map.dragging.enable(); wake(); return; }
    const o = h === 'compass' ? S.comp : S.it[h];
    if (h === 'compass') { o.back = false; if (!o.up) { o.up = true; hooks.compass(); } }
    S.hold = { n: h, dx: o.x - p[0], dy: o.y - p[1], x: e.clientX, y: e.clientY, moved: false, was: h === 'compass' && o.out > .5, id: e.pointerId };
    box.setPointerCapture(e.pointerId);
    wake();
  }, true);
  box.addEventListener('pointermove', e => {
    if (!e.isPrimary || !S) return;
    const p = at(e);
    if (!S.hold) { S.hover = e.pointerType === 'mouse' ? pick(p) : null; box.classList.toggle('grab', S.hover !== null); box.classList.toggle('tap', typeof S.hover === 'number'); return; }
    e.stopPropagation();
    const o = S.hold.n === 'compass' ? S.comp : S.it[S.hold.n];
    if (Math.hypot(e.clientX - S.hold.x, e.clientY - S.hold.y) > 5) S.hold.moved = true;
    if (S.hold.moved) { o.x = p[0] + S.hold.dx; o.y = p[1] + S.hold.dy; }
  }, true);
  const drop = e => {
    if (!S || !S.hold || e.pointerId !== S.hold.id) return;
    const h = S.hold; S.hold = null; map.dragging.enable(); e.stopPropagation(); S.hover = null; box.classList.remove('grab', 'tap');
    if (h.n === 'compass') { if (!h.moved && h.was) S.comp.back = true; return; }
    use(h.n);
  };
  box.addEventListener('pointerup', drop, true); box.addEventListener('pointercancel', drop, true);
  // Щелчок по предмету не должен стать щелчком по карте, книге или монете под ним
  ['mousedown', 'click', 'dblclick', 'contextmenu'].forEach(n => box.addEventListener(n, e => { if (ours) e.stopImmediatePropagation(); }, true));
  function snuff(i) { // нажатие гасит горящую свечу и снова зажигает погасшую
    const c = S.candles[i], me = S; c.on = !c.on; c.off = T;
    if (S.candles.every(q => !q.on)) setTimeout(() => { if (S !== me || S.candles.some(q => q.on)) return; const l = S.it.lantern; finish(l.x, l.y - 800, 460); }, 1700);
  }
  const near = (x, y, q, d) => Math.hypot(x - q[0], y - q[1]) < d;
  function headOf(o, w, u, v) { return [o.x + w * (u * Math.cos(o.rot) - v * Math.sin(o.rot)), o.y + w * (u * Math.sin(o.rot) + v * Math.cos(o.rot))]; }
  function use(n) { // предмет отпустили
    const o = S.it[n];
    if (S.done >= 0) return;
    if (n === 'hammer') { const a = S.it.anvil, h = headOf(o, THINGS.hammer.w, 0, -.35); if (near(h[0], h[1], [a.x, a.y], 540) || inside('anvil', o.x, o.y, 60)) { S.strike = T; S.from = [o.x, o.y, o.rot]; } }
    if (n === 'ring' && near(o.x, o.y, SEAL, 230)) { S.snap = T; S.from = [o.x, o.y, o.rot]; }
    if (n === 'lens') { const [a, b] = SPY, l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, q = cl(((o.x - a[0]) * (b[0] - a[0]) + (o.y - a[1]) * (b[1] - a[1])) / l); if (near(o.x, o.y, [mix(a[0], b[0], q), mix(a[1], b[1], q)], 230)) { S.snap = T; S.from = [o.x, o.y, o.rot]; } }
  }

  // ---------- Подзорная труба с закопчённым стеклом ----------
  const Lens = (() => {
    let el, f = 0, aim = .7, ok = -1, drag = null;
    function close() { if (el) { el.remove(); el = null; } }
    function set(v) { if (ok >= 0) return; f = cl(v); const d = Math.abs(f - aim); el.querySelector('.far').style.filter = `blur(${(d * 34).toFixed(1)}px)`; el.querySelector('b').style.filter = `blur(${(d * 46).toFixed(1)}px)`; el.querySelector('b').style.opacity = cl(1.05 - d * 1.5); el.querySelector('.rim').style.transform = `rotate(${f * 200 - 140}deg)`; if (d < .018) { ok = 1; el.classList.add('sharp'); setTimeout(() => finish(...SPOTS.lens), 900); } }
    function open() {
      close(); f = 0; ok = -1; aim = rnd(.55, .85);
      el = document.createElement('div'); el.className = 'forge-scope'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Подзорная труба с закопчённым стеклом');
      el.innerHTML = `<div class="glass"><div class="far"><i></i><i></i></div><b></b><div class="soot"></div></div><img class="rim" src="assets/spy/rim.webp" alt=""><p>Веди в сторону или крути колесо</p><button aria-label="Закрыть">✕</button>`;
      el.querySelector('b').textContent = task.word;
      el.querySelector('button').onclick = () => { close(); S.snap = -1; const o = S.it.lens; o.x = 2050; o.y = -260; o.lift = 0; o.gone = false; };
      el.onwheel = e => { e.preventDefault(); set(f - Math.sign(e.deltaY) * .012); };
      el.onpointerdown = e => { if (e.target.tagName !== 'BUTTON') { drag = [e.clientX, f]; el.setPointerCapture(e.pointerId); } };
      el.onpointermove = e => { if (drag) set(drag[1] + (e.clientX - drag[0]) / 600); };
      el.onpointerup = () => { drag = null; };
      document.body.appendChild(el); set(0);
    }
    return { open, close, set: v => el && set(v), get aim() { return aim; } }; // set и aim нужны для проверки
  })();

  // ---------- Рисование ----------
  let tr;
  function sprite(p, x, y, w, rot, sc = 1) { g.save(); g.translate(x, y); g.rotate(rot); g.scale(sc, sc); const h = w * p.height / p.width; g.drawImage(p, -w / 2, -h / 2, w, h); g.restore(); }
  function dot(d, x, y, r, a) { if (a <= .004) return; g.globalAlpha = Math.min(1, a); g.drawImage(d, x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1; }
  function shade(x, y, r, a) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(6,3,1,${a})`); q.addColorStop(.6, `rgba(6,3,1,${a * .55})`); q.addColorStop(1, 'rgba(6,3,1,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  function mist(dt) {
    const n = my().item, o = thing(), t = THINGS[n], want = !S.awake ? .75 * ez(S.rest / 3) : S.snap >= 0 ? 0 : S.hold && S.hold.n === n ? .4 : S.hover === n ? 1 : T - S.wake < 2.2 ? 1 : matchMedia('(hover: none)').matches && S.done < 0 ? .45 : 0;
    o.hov += (want - o.hov) * (1 - Math.exp(-dt * (want > o.hov ? 5 : 2.4)));
    const rate = 46 * o.hov, pts = sil[n];
    S.acc = (S.acc || 0) + rate * dt;
    while (S.acc > 1) { S.acc--; const q = pts[Math.random() * pts.length | 0]; S.mist.push({ u: q[0], v: q[1], a: 0, l: rnd(1.1, 2.2), s: rnd(34, 74), r: rnd(0, TAU), k: Math.random() * 4 | 0, w: rnd(0, TAU), up: rnd(150, 290) }); }
    if (S.mist.length > 160) S.mist.splice(0, S.mist.length - 160);
    if (!S.mist.length && o.hov < .01) return;
    g.save(); g.globalCompositeOperation = 'lighter';
    if (o.hov > .01) { g.save(); g.translate(o.x, o.y); g.rotate(o.rot); const e = edge[n], w = t.w * e.width / 320; g.globalAlpha = o.hov * .3 * (.85 + .15 * Math.sin(T * 2.4)); g.drawImage(e, -w / 2, -w * e.height / e.width / 2, w, w * e.height / e.width); g.restore(); }
    g.globalCompositeOperation = 'source-over';
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    S.mist = S.mist.filter(m => { m.a += dt; const k = m.a / m.l; if (k >= 1) return false; const f = Math.sin(Math.PI * Math.sqrt(k)); let x = o.x + t.w * (m.u * c - m.v * s), y = o.y + t.w * (m.u * s + m.v * c);
      g.save(); x += Math.sin(m.a * 3.2 + m.w) * 26 * k; y -= m.up * k; g.translate(x, y); g.rotate(Math.sin(m.a * 2.4 + m.w) * .5); g.scale(.55, 1.7);
      const z = m.s * (1 + k * .8); g.globalAlpha = f * .34; g.drawImage(puffs[m.k], -z, -z, 2 * z, 2 * z); g.restore(); return true; });
    g.restore();
  }
  function spark(x, y, n, kind, v, up) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), q = v * Math.pow(Math.random(), .6); S.bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q - (up || 0), a: 0, l: rnd(.35, 1.15), r: rnd(9, 24), d: kind }); } }
  function bits(dt) { g.save(); g.globalCompositeOperation = 'lighter'; S.bits = S.bits.filter(b => { b.a += dt; if (b.a > b.l) return false; const k = Math.exp(-dt * 2.2); b.vx *= k; b.vy = b.vy * k + 260 * dt; const px = b.x, py = b.y; b.x += b.vx * dt; b.y += b.vy * dt; const f = 1 - b.a / b.l; g.strokeStyle = `rgba(255,190,90,${f * .7})`; g.lineWidth = b.r * .28; g.beginPath(); g.moveTo(px - b.vx * .02, py - b.vy * .02); g.lineTo(b.x, b.y); g.stroke(); dot(DOT[b.d], b.x, b.y, b.r * (.6 + f), f); return true; }); g.restore(); }

  // Слово: собирается из роя искр. Цвет — цвет нагретого металла, по нему собирают порядок
  const cache = {};
  function letters(w) {
    if (cache[w]) return cache[w];
    const F = '700 150px "Ruslan Display"', m = make(8, 8, () => 0).getContext('2d'); m.font = F; const xs = [0]; for (let i = 1; i <= w.length; i++) xs.push(m.measureText(w.slice(0, i)).width);
    const W = Math.ceil(xs[w.length]) + 80, c = make(W, 240, x => { x.font = F; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(w, 40, 120); }), d = c.getContext('2d').getImageData(0, 0, W, 240).data, p = [];
    for (let y = 0; y < 240; y += 5) for (let x = 0; x < W; x += 5) if (d[(y * W + x) * 4 + 3] > 130) p.push([x + rnd(-2, 2) - W / 2, y + rnd(-2, 2) - 120, rnd(0, 1), rnd(0, TAU), rnd(120, 420)]);
    return cache[w] = { xs, W, p, F };
  }
  function word() {
    if (S.done < 0) return;
    const [x, y, size] = S.wordAt, h = my(), [r, gg, b] = HEAT[h.heat], L = letters(h.word), a = T - S.done, k = size / 150, W2 = (L.W - 80) * k / 2 + 30;
    g.save(); g.translate(cl(x, TABLE[0] + 250 + W2, TABLE[0] + TABLE[2] + 500 - W2), cl(y, -1200, 4350)); g.scale(k, k); // слово целиком на столе
      const d = cl(a / 1.4); g.save(); g.scale(1, .5); g.globalAlpha = .7 * d; const q = g.createRadialGradient(0, 0, 0, 0, 0, L.W * .62); q.addColorStop(0, 'rgba(6,4,4,1)'); q.addColorStop(.55, 'rgba(6,4,4,.75)'); q.addColorStop(1, 'rgba(6,4,4,0)'); g.fillStyle = q; g.fillRect(-L.W, -L.W, 2 * L.W, 2 * L.W); g.restore();
      g.globalCompositeOperation = 'lighter';
      for (const p of L.p) { const e = ez((a - p[2] * 1.1) / 1.5), s = 1 - e, an = p[3] + s * 5, R = p[4] * s; const px = p[0] + Math.cos(an) * R + Math.sin(T * 2 + p[3]) * 1.6, py = p[1] + Math.sin(an) * R + s * 120 + Math.cos(T * 1.7 + p[3] * 2) * 1.6, al = cl((a - p[2] * 1.1) * 3) * (.62 + .38 * Math.sin(T * 4 + p[3] * 3)); dot(DOT[h.heat], px, py, 9 + 5 * s, al); }
    g.restore();
  }
  function flame(q, i) {
    const c = S.candles[i], e = T - c.off, f = c.on ? ez(e / .7) : cl(1 - e / .22), [x, y] = q;
    if (!c.on || e < .7) { const d = c.on ? 1 - ez(e / .7) : ez(e / .5); shade(x, y, 520, .80 * d); shade(x, y, 210, .45 * d); if (!c.on && e < 3) for (let j = 0; j < 7; j++) { const k = e / 3 - j * .06; if (k > 0 && k < 1) { g.globalAlpha = .28 * Math.sin(Math.PI * k); g.save(); const z = 30 + 90 * k; g.drawImage(smoke[j % 4], x + Math.sin(k * 6 + j) * 30 * k - z, y - 330 * k - z, 2 * z, 2 * z); g.restore(); g.globalAlpha = 1; } } }
    if (f <= 0) return;
    const fl = .82 + .18 * noise(T * 6, i * 7), sway = (noise(T * 2.2, i * 13 + 4) - .5) * .5;
    g.save(); g.globalCompositeOperation = 'lighter'; dot(DOT.fire, x, y - 14, 210 * fl, .30 * f); dot(DOT.fire, x, y - 14, 92 * fl, .42 * f);
    g.translate(x, y + 4); g.rotate(sway); g.scale(f, f * fl); for (const [w, h, col] of [[17, 74, 'rgba(255,120,20,.75)'], [11, 54, 'rgba(255,200,90,.9)'], [6, 32, 'rgba(255,250,225,1)']]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, 5); g.bezierCurveTo(w * 1.4, -h * .15, w * .7, -h * .55, 0, -h); g.bezierCurveTo(-w * .7, -h * .55, -w * 1.4, -h * .15, 0, 5); g.fill(); } g.restore();
  }
  function drawThing(n) {
    const o = S.it[n], t = THINGS[n]; if (o.gone) return;
    const sc = (1 + .10 * o.lift) * (o.sc || 1);
    if (o.lift > .01) shade(o.x + 46 * o.lift, o.y + 62 * o.lift, t.w * .42, .42 * o.lift);
    const lit = light(o.x, o.y); if (n === 'lantern') S.glow = 1 - lit;
    if (n === 'brand' && S.wet > 0) { g.save(); g.globalAlpha = .5 * S.wet * (1 - o.lift); g.translate(o.x - 110, o.y + 10); g.scale(1.5, .62); const q = g.createRadialGradient(0, 0, 30, 0, 0, 210); q.addColorStop(0, 'rgba(20,14,12,.9)'); q.addColorStop(.85, 'rgba(24,18,16,.6)'); q.addColorStop(1, 'rgba(20,14,12,0)'); g.fillStyle = q; g.fillRect(-220, -220, 440, 440); g.restore(); }
    if (n === 'lantern') { sprite(pics.lanternoff, o.x, o.y, t.w, o.rot, sc); g.globalAlpha = .82 * (1 - lit); sprite(dim[n], o.x, o.y, t.w, o.rot, sc); g.globalAlpha = 1; }
    else sprite(pics[n], o.x, o.y, t.w, o.rot, sc);
    if (n === 'brand' && !S.melt) sprite(pics.ice, o.x, o.y, t.w, o.rot, sc);
    else if (n === 'brand') { const f = S.melt * 14, i = Math.floor(f); if (i < 14) { g.globalAlpha = 1 - (f - i); sprite(melt[i], o.x, o.y, t.w, o.rot, sc); g.globalAlpha = f - i; sprite(melt[i + 1], o.x, o.y, t.w, o.rot, sc); g.globalAlpha = 1; } }
    if (n === 'lantern') { const p = headOf(o, t.w, .02, .13), k = .8 + .2 * noise(T * 1.7, 3); g.save(); g.globalCompositeOperation = 'lighter'; const q = 1 - lit; g.globalAlpha = q * (.34 + .5 * S.dark) * k; sprite(pics.lantern, o.x, o.y, t.w, o.rot, sc); dot(DOT.green, p[0], p[1], 520, q * (.10 + .4 * S.dark) * k); dot(DOT.marsh, p[0], p[1], 170, q * (.30 + .5 * S.dark) * k); g.restore(); }
  }
  function compass(dt) {
    const c = S.comp, home = HOME, o = thing();
    c.out += ((c.up && !c.back ? 1 : c.back ? .6 : 0) - c.out) * (1 - Math.exp(-dt * 6));
    if (c.back) { const k = 1 - Math.exp(-dt * 4.5); c.x += (home[0] - c.x) * k; c.y += (home[1] - c.y) * k; if (Math.hypot(c.x - home[0], c.y - home[1]) < 6) { c.x = home[0]; c.y = home[1]; c.back = c.up = false; } }
    const over = c.up && !c.back && !S.awake && !S.hold && (inside(my().item, c.x, c.y, 60) || Math.hypot(c.x - o.x, c.y - o.y) < 110);
    S.rest = over ? S.rest + dt : 0; // лежит на предмете, никто не держит
    if (S.rest >= 3 && !S.ask) { // слово знает база; нет связи — компас вернётся, и можно попробовать снова
      const me = S; S.ask = true;
      hooks.awake().then(t => { if (S === me && !S.awake) awaken(t); }, () => { if (S === me) { S.ask = false; S.rest = 0; c.back = true; } });
    }
    if (S.awake && c.up && !c.back && !S.hold && T - S.wake > 1.1) c.back = true;
    let d = (away() - c.ang) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
    const lazy = c.up ? 1 : 0; const lie = ez(S.rest / 3); c.spin = Math.max(c.spin * Math.exp(-dt * 1.3), lie * 26); c.vel += (d * 42 * lazy * (c.spin > 3 ? 0 : 1) - c.vel * 4.2 + Math.sin(T * 7.3) * 1.2 * lazy) * dt; c.ang += (c.vel + (c.spin > 3 ? c.spin : 0)) * dt;
    const w1 = Math.exp(-(T - S.wake) * 2.2);
    if (c.out > .01) {
      const w = 560 * mix(.92, 1.06, c.out), a = c.out; shade(c.x, c.y, w * .62, .82 * a); g.save(); g.globalAlpha = a; g.shadowColor = 'rgba(255,205,110,.9)'; g.shadowBlur = 26 / tr.k * cv.width / box.clientWidth; sprite(pics.sign, c.x, c.y, w, 0); g.translate(c.x, c.y); g.rotate(c.ang); g.globalCompositeOperation = 'lighter';
      for (const [L, W, col] of [[225, 15, 'rgba(255,150,40,.55)'], [215, 8, 'rgba(255,232,170,.95)']]) { g.fillStyle = col; g.beginPath(); g.moveTo(L, 0); g.lineTo(L - 62, -W * 1.9); g.lineTo(L - 48, -W * .5); g.lineTo(-88, -W * .34); g.lineTo(-88, W * .34); g.lineTo(L - 48, W * .5); g.lineTo(L - 62, W * 1.9); g.closePath(); g.fill(); } g.restore(); g.save(); g.globalCompositeOperation = 'lighter'; dot(DOT.fire, c.x, c.y, 46, a); g.restore();
    }
    if (S.awake && w1 > .01) { g.save(); g.globalCompositeOperation = 'lighter'; const r = 160 + (T - S.wake) * 520; g.strokeStyle = `rgba(120,190,255,${w1})`; g.lineWidth = 16 * w1; g.beginPath(); g.arc(o.x, o.y, r, 0, TAU); g.stroke(); dot(DOT.blue, o.x, o.y, 420, w1 * .8); g.restore(); }
  }
  function act(dt) {
    const h = my();
    for (const n in S.it) { const o = S.it[n], held = S.hold && S.hold.n === n && S.hold.moved; o.lift += ((held ? 1 : 0) - o.lift) * (1 - Math.exp(-dt * 9)); }
    if (S.strike >= 0) { // замах и удар
      const e = T - S.strike, o = S.it.hammer, a = S.it.anvil, arm = THINGS.hammer.w * .35, tx = a.x + 120 + arm * Math.sin(.62), ty = a.y + arm * Math.cos(.62), k = ez(e / .3);
      o.x = mix(S.from[0], tx, k); o.y = mix(S.from[1], ty, k); const back = ez(e / .42), hit = cl((e - .46) / .09); o.rot = mix(mix(S.from[2], .35, back), -.62, hit * hit); o.lift = mix(back * 1.6, 0, hit); 
      if (e > .55 && S.flash < S.strike) { S.flash = T; App.sound('anvil-gerda'); spark(a.x + 120, a.y, 120, 'fire', 1150, 240); }
      if (e > 1) finish(a.x + 100, a.y + 8, 440);
      if (e > .6) { const r = ez((e - .6) / .7); o.x = tx + 760 * r; o.y = ty + 60 * r; o.rot = mix(-.62, .5, r); }
      if (e > 1.4) S.strike = -1;
    }
    if (h.item === 'brand' && S.awake && S.melt < 1) {
      const o = S.it.brand, q = [headOf(o, 1010, -.33, 0), headOf(o, 1010, -.16, 0)], on = S.hold && S.hold.n === 'brand' && CANDLES.some((c, i) => S.candles[i].on && q.some(p => near(p[0], p[1], c, 230)));
      if (on) { S.melt = Math.min(1, S.melt + dt / 4.2); S.wet = S.melt; if (Math.random() < dt * 20) S.bits.push({ x: q[1][0] + rnd(-170, 120), y: q[1][1] + rnd(20, 80), vx: rnd(-20, 20), vy: 60, a: 0, l: .6, r: 9, d: 'blue' }); if (S.melt === 1) { S.flash = T; S.follow = true; finish(o.x, o.y - 400, 460); } }
    }
    if (S.follow) { S.wordAt[0] = S.it.brand.x; S.wordAt[1] = S.it.brand.y - 400; }
    if (h.item === 'lantern' && S.done >= 0) { S.wordAt[0] = S.it.lantern.x; S.wordAt[1] = S.it.lantern.y - 800; }
    if (S.snap >= 0 && h.item === 'ring') {
      const e = T - S.snap, o = S.it.ring, k = ez(e / .45); if (e < 1.25) { o.x = mix(S.from[0], SEAL[0], k); o.y = mix(S.from[1], SEAL[1] - 30, k); o.rot = mix(S.from[2], 0, k); o.sc = 1 + .25 * Math.sin(Math.PI * cl(e / .6)); }
      if (e > .6 && S.flash < S.snap) { S.flash = T; spark(...SEAL, 50, 'fire', 620, 60); }
      if (e > 1.25) { const r = ez((e - 1.25) / .8); o.x = SEAL[0] - 330 * r; o.y = SEAL[1] - 30 - 270 * r; o.rot = -.5 * r; o.sc = 1; }
      if (e > 1.5) finish(SEAL[0], SEAL[1] + 500, 350); if (e > 2.1) S.snap = -1;
    }
    if (S.snap >= 0 && h.item === 'lens' && !S.it.lens.gone) { const e = T - S.snap, o = S.it.lens, k = ez(e / .6); o.x = mix(S.from[0], SPY[1][0] + 15, k); o.y = mix(S.from[1], SPY[1][1], k); o.sc = mix(1, .42, k); if (e > .95) { o.gone = true; o.sc = 1; Lens.open(); } }
    const all = S.candles.every(c => !c.on); S.dark += ((all ? 1 : 0) - S.dark) * (1 - Math.exp(-dt * 1.6));
  }
  function seal() { const e = T - S.flash; if (my().item !== 'ring' || S.flash < 0 && !S.sealed) return; g.save(); g.globalCompositeOperation = 'lighter'; const a = .35 + .65 * Math.exp(-e * 1.4); dot(DOT.fire, SEAL[0], SEAL[1], 300, a * .8); g.strokeStyle = `rgba(255,190,90,${a})`; g.lineWidth = 7; g.lineCap = 'round'; for (let i = 0; i < 7; i++) { const an = i * .9 + .3; g.beginPath(); g.moveTo(SEAL[0], SEAL[1]); for (let j = 1; j < 5; j++) { const r = 42 * j * cl(e * 3), q = an + (hash(i, j) - .5) * .6; g.lineTo(SEAL[0] + Math.cos(q) * r, SEAL[1] + Math.sin(q) * r); } g.stroke(); } g.restore(); }
  function draw(dt) {
    const r = tr = rect(), d = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / Math.max(1, r.b.width * r.b.height))), w = Math.round(r.b.width * d), h = Math.round(r.b.height * d); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const q = d / r.k; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); const jolt = my().item === 'hammer' ? Math.exp(-(T - S.flash) * 9) * 16 : 0; g.setTransform(q, 0, 0, q, (-r.ox + Math.sin(T * 90) * jolt) * q, (-r.oy + Math.cos(T * 77) * jolt) * q);
    if (S.awake && my().item === 'lantern') CANDLES.forEach(flame);
    const top = my().item; for (const n in THINGS) if (n !== top) drawThing(n);
    if (top === 'hammer' && S.done >= 0) { word(); drawThing(top); } else drawThing(top);
    seal();
    if (S.dark > .005) { g.save(); const l = S.it.lantern; g.setTransform(1, 0, 0, 1, 0, 0); if (!night.width || night.width !== (w >> 2)) { night.width = w >> 2; night.height = h >> 2; } const n = night.getContext('2d'); n.setTransform(1, 0, 0, 1, 0, 0); n.globalCompositeOperation = 'source-over'; n.clearRect(0, 0, night.width, night.height); n.fillStyle = 'rgba(3,5,8,.9)'; n.fillRect(0, 0, night.width, night.height); n.globalCompositeOperation = 'destination-out'; const lx = (l.x - r.ox) * q / 4, ly = (l.y - 120 - r.oy) * q / 4, R = 1150 * q / 4, z = n.createRadialGradient(lx, ly, 0, lx, ly, R); z.addColorStop(0, 'rgba(0,0,0,.95)'); z.addColorStop(.4, 'rgba(0,0,0,.55)'); z.addColorStop(1, 'rgba(0,0,0,0)'); n.fillStyle = z; n.fillRect(0, 0, night.width, night.height); g.globalAlpha = S.dark; g.drawImage(night, 0, 0, w, h); g.restore(); g.save(); g.globalCompositeOperation = 'lighter'; dot(DOT.green, l.x, l.y, 900, .16 * S.dark); g.restore(); }
    if (S.dark > .02) { g.save(); g.globalCompositeOperation = 'lighter'; CANDLES.forEach((q, i) => { if (S.candles[i].on) return; const p = .75 + .25 * Math.sin(T * 1.6 + i * 2); dot(DOT.fire, q[0], q[1] - 6, 70, S.dark * .35 * p); dot(DOT.fire, q[0], q[1] - 6, 22, S.dark * .8 * p); }); g.restore(); }
    mist(dt); if (top !== 'hammer') word(); bits(dt); compass(dt);
    const f = Math.exp(-(T - S.flash) * 5); if (f > .01 && top === 'hammer') { g.save(); g.globalCompositeOperation = 'lighter'; dot(DOT.fire, S.it.anvil.x, S.it.anvil.y, 800, f); g.restore(); }
  }
  const night = document.createElement('canvas');
  function step(dt) { T += dt; act(dt); draw(dt); }

  // ---------- Когда рисовать ----------
  // Нетронутые предметы лежат картинками, холст спит. Когда ничего не движется, кадры реже или не нужны вовсе.
  let running = false, prev = 0, spent = 0, view = '';
  const live = () => !!(S && S.on && (S.hold || S.comp.up || S.awake));
  function quiet() { return !S.hold && !S.comp.up && !S.mist.length && !S.bits.length && thing().hov < .01 && S.hover === null && S.strike < 0 && S.snap < 0 && T - S.wake > 3 && T - S.flash > 6 && (S.done < 0 || T - S.done > 5) && S.candles.every(c => T - c.off > 4); }
  function wake() { if (!running && live()) { running = true; prev = performance.now(); requestAnimationFrame(frame); } }
  function frame(now) {
    if (!live()) { running = false; cv.hidden = true; box.classList.remove('forge-live'); return; }
    requestAnimationFrame(frame);
    spent += Math.max(0, (now - prev) / 1000); prev = now;
    const r = table.getBoundingClientRect(), v = [r.left, r.top, r.width, box.clientWidth, box.clientHeight].join();
    if (v === view && !cv.hidden && quiet() && (S.done < 0 && task.item !== 'lantern' || spent < .03)) return;
    view = v; cv.hidden = false;
    step(Math.min(.05, spent)); spent = 0;
    box.classList.add('forge-live');
  }
  // t: { item, state, heat, word } или null, если играть не во что
  function set(t) {
    if (!t) { if (S) { Lens.close(); if (S.hold) map.dragging.enable(); } S = task = null; box.classList.remove('grab', 'tap'); return; }
    if (S && task.item === t.item) {
      if (!S.on) { Object.assign(task, t); return; } // картинки ещё грузятся
      const now = S.done >= 0 ? 3 : S.awake ? 2 : 0, to = t.state < 2 ? 0 : t.state;
      if (to === now) return;
      if (to > now) { if (now < 2) awaken(t); if (to === 3) passed(false); wake(); return; }
    }
    if (S && S.hold) map.dragging.enable();
    task = Object.assign({}, t); reset();
    const me = S;
    load().then(() => document.fonts.load('150px "Ruslan Display"', 'горн')).then(() => table.decode()).then(() => {
      if (S !== me) return;
      prepare(task.item); S.on = true;
      if (task.state === 3 && S.done < 0) passed(true); else if (task.state === 2) S.awake = true;
      wake();
    }).catch(() => {});
  }
  return { set, Lens, step, snuff, use, get S() { return S; } };
};
