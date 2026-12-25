/* Надпись на воротах, стук и обрывки листа. Что написано и у кого, знает только база (см. story.js).
   Подсказок для игроков нет нарочно. */
window.ElterionGate = function (App, hooks) {
  'use strict';
  const map = App.map, LL = App.toLL, box = map.getContainer(), Disc = window.ElterionDisc, TAU = Math.PI * 2;
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ez = x => (x = cl(x), x * x * (3 - 2 * x)), mix = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
  const HEAT = { dark: '#ff4a5e', cherry: '#ff5a2a', orange: '#ffa52a', yellow: '#ffe75a', white: '#fff6e2' };
  const DOOR = [3292, 1958];
  // Тайники: середина обрывка, поворот, с какой стороны он торчит (нормаль) и где кончается предмет
  const HIDE = [[-880, -100, .5, 0, 1, -85], [5090, -230, -.45, 1, 0, 5165], [5340, 2560, .35, 0, 1, 2600], [4680, 2630, -.5, 0, -1, -2550], [-610, 3880, .4, -1, 0, 690], [2590, 3930, .6, 0, 1, 3965], [3760, 3960, -.3, 1, 0, 3850]];
  const W = 1000, H = 1300, HS = .8, OPEN = { k: 1.3, x: 1400, y: 690 }, REST = { k: .6, x: 300, y: 3440 }; // лист на карте и на столе
  const SEEN = 'elterion-map-bits';
  map.createPane('under').style.zIndex = 400;  // под предметами стола
  map.createPane('loose').style.zIndex = 630;  // поверх всего, что есть на карте
  let task = null, S = null, bits = [], leaf = null, T = 0;

  // ---------- Лист и линии разрыва ----------
  function rng(n) { return () => (n = Math.imul(n ^ n >>> 15, n | 1), n ^= n + Math.imul(n ^ n >>> 7, n | 61), ((n ^ n >>> 14) >>> 0) / 4294967296); }
  function make(w, h, f) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); f(c.getContext('2d'), w, h); return c; }
  const V = { t0: [0, 0], t1: [440, 0], t2: [W, 0], a0: [0, 400], a1: [300, 455], a2: [470, 420], a3: [700, 475], a4: [W, 405], b0: [0, 850], b1: [350, 790], b2: [570, 850], b3: [715, 780], b4: [W, 845], c0: [0, H], c1: [540, H], c2: [W, H] };
  const CELLS = ['t0 t1 a2 a1 a0', 't1 t2 a4 a3 a2', 'a0 a1 b1 b0', 'a1 a2 a3 b3 b2 b1', 'a3 a4 b4 b3', 'b0 b1 b2 c1 c0', 'b2 b3 b4 c2 c1'].map(s => s.split(' '));
  const outer = (a, b) => a[0] === b[0] && (a[0] === 't' || a[0] === 'c') || /[abct]0/.test(a) && /[abct]0/.test(b) || (/t2|a4|b4|c2/.test(a) && /t2|a4|b4|c2/.test(b));
  const edges = {};
  function edge(a, b) {
    if (a > b) return edge(b, a).slice().reverse();
    if (edges[a + b]) return edges[a + b];
    const r = rng((a.charCodeAt(0) * 91 + +a[1] * 17 + b.charCodeAt(0) * 53 + +b[1] * 7) * 7919), amp = outer(a, b) ? 7 : 30;
    let p = [V[a], V[b]];
    for (let k = 0, m = amp; k < 6; k++, m *= .56) p = p.flatMap((q, i) => { if (!i) return [q]; const o = p[i - 1], dx = q[0] - o[0], dy = q[1] - o[1], d = Math.hypot(dx, dy) || 1, s = (r() * 2 - 1) * Math.min(m, d * .3); return [[(o[0] + q[0]) / 2 - dy / d * s, (o[1] + q[1]) / 2 + dx / d * s], q]; });
    return edges[a + b] = p;
  }
  const line = (c, p, first) => p.forEach((q, i) => i || !first ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]));
  const SHAPE = CELLS.map(v => {
    const sides = v.map((a, i) => { const b = v[(i + 1) % v.length]; return { p: edge(a, b), out: outer(a, b) }; }), pts = sides.flatMap(s => s.p), path = new Path2D();
    line(path, pts, true); path.closePath();
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x = Math.min(...xs) - 24, y = Math.min(...ys) - 24;
    return { sides, path, x, y, w: Math.max(...xs) + 24 - x, h: Math.max(...ys) + 24 - y };
  });
  let sheetPaper = null;
  const paper = () => sheetPaper || (sheetPaper = make(W + 40, H + 40, (c, w, h) => {
    const r = rng(4242); c.fillStyle = '#d9c08b'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, q = 30 + r() * 170, d = r() < .5, k = c.createRadialGradient(x, y, 0, x, y, q); k.addColorStop(0, d ? 'rgba(120,80,30,.075)' : 'rgba(255,240,195,.1)'); k.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = k; c.fillRect(x - q, y - q, 2 * q, 2 * q); }
    for (let i = 0; i < 5200; i++) { const x = r() * w, y = r() * h, a = r() * 6.3, l = 3 + r() * 14; c.strokeStyle = r() < .5 ? 'rgba(90,58,20,.1)' : 'rgba(255,244,208,.13)'; c.lineWidth = .6 + r(); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
    const k = c.createRadialGradient(w / 2, h / 2, w * .35, w / 2, h / 2, w * .85); k.addColorStop(0, 'rgba(90,50,10,0)'); k.addColorStop(1, 'rgba(90,50,10,.42)'); c.fillStyle = k; c.fillRect(0, 0, w, h);
  }));
  function written() { // лист с записями, без разрывов
    const t = task.sheet;
    return make(W + 40, H + 40, c => {
      c.drawImage(paper(), 0, 0); c.translate(20, 20); c.textAlign = 'center'; c.fillStyle = c.strokeStyle = '#3a2210';
      c.font = '400 64px "Ruslan Display"'; c.globalAlpha = .82; c.fillText(t.title, W / 2, 150);
      c.lineWidth = 3; c.beginPath(); c.moveTo(250, 190); c.quadraticCurveTo(500, 204, 750, 188); c.stroke();
      const r = rng(76 + task.line); c.font = '400 98px "Ruslan Display"'; c.globalAlpha = .92;
      t.lines.forEach((l, i) => { c.save(); c.translate(W / 2 + (r() - .5) * 90, 335 + i * 178); c.rotate((r() - .5) * .035); c.fillText(l, 0, 0); c.restore(); });
      c.translate(W / 2, 1175); c.globalAlpha = .6; c.lineWidth = 5; // клеймо мастера
      c.beginPath(); c.arc(0, 0, 48, 0, TAU); c.stroke(); c.fillRect(-26, -26, 52, 20); c.fillRect(-5, -8, 10, 38);
    });
  }
  function trim(c, s, burn) { // край внутри уже обрезанного обрывка
    c.lineJoin = c.lineCap = 'round';
    const go = (w, st, all) => s.sides.forEach(e => { if (e.out && !all) return; c.beginPath(); line(c, e.p, true); c.lineWidth = w; c.strokeStyle = st; c.stroke(); });
    if (burn) { for (let i = 0; i < 9; i++) go(96 - i * 10, 'rgba(70,30,6,.13)', true); go(18, 'rgba(24,12,6,.75)', true); go(8, '#120a06', true); }
    else { go(20, 'rgba(255,244,212,.38)'); go(11, 'rgba(255,247,222,.72)'); go(2.5, 'rgba(110,72,30,.7)', true); }
  }
  function cut(full) {
    return SHAPE.map(s => make(s.w, s.h, c => {
      c.translate(-s.x, -s.y); c.save(); c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 12; c.shadowOffsetY = 5; c.fillStyle = '#6b4a22'; c.fill(s.path); c.restore();
      c.save(); c.clip(s.path); c.drawImage(full, -20, -20); trim(c, s, true); c.restore();
    }));
  }
  function whole(full) { // лист, сросшийся из обрывков: вместо разрывов тонкие складки
    return make(W + 60, H + 60, c => {
      c.translate(30, 30); const p = new Path2D(); line(p, [...edge('t0', 't1'), ...edge('t1', 't2'), ...edge('t2', 'a4'), ...edge('a4', 'b4'), ...edge('b4', 'c2'), ...edge('c2', 'c1'), ...edge('c1', 'c0'), ...edge('c0', 'b0'), ...edge('b0', 'a0'), ...edge('a0', 't0')], true); p.closePath();
      c.save(); c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 16; c.shadowOffsetY = 6; c.fill(p); c.restore();
      c.clip(p); c.drawImage(full, -20, -20); c.lineJoin = 'round';
      for (const k in edges) { c.beginPath(); line(c, edges[k], true); c.strokeStyle = 'rgba(90,55,20,.34)'; c.lineWidth = 2.5; c.stroke(); c.strokeStyle = 'rgba(60,28,8,.1)'; [40, 26, 14].forEach(w => { c.lineWidth = w; c.stroke(); }); }
    });
  }

  // ---------- Надпись в карточке места ----------
  function slab(cv) { // плита из пяти кусков, трещины идут между строками
    const w = 660, h = 700, r = rng(911), c = cv.getContext('2d'), mine = task.line - 1, rh = h / 5; cv.width = w; cv.height = h; c.textAlign = 'center'; c.textBaseline = 'middle';
    const crack = [...Array(6)].map((_, i) => { const p = []; for (let x = 0; x <= w; x += 22) p.push([x, i === 0 ? 10 + r() * 8 : i === 5 ? h - 14 - r() * 8 : rh * i + Math.sin(i * 2.1) * 16 * (x / w - .5) * 2 + (r() - .5) * 20]); return p; });
    [0, 1, 2, 3, 4].forEach(i => {
      const on = i === mine, p = new Path2D(), top = crack[i], bot = crack[i + 1], dx = [4, -6, 5, -3, 6][i];
      c.save(); c.translate(dx, 0);
      top.forEach((q, k) => { const y = q[1] + (i ? 4 : 0), x = cl(q[0], 14 + (k ? 0 : r() * 8), w - 14); k ? p.lineTo(x, y) : p.moveTo(x, y); }); bot.slice().reverse().forEach(q => p.lineTo(cl(q[0], 14, w - 14), q[1] - 4)); p.closePath();
      c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 8; c.shadowOffsetY = 4; c.fillStyle = '#5d5a55'; c.fill(p); c.restore();
      c.save(); c.clip(p); const g = c.createLinearGradient(0, rh * i, 0, rh * (i + 1)); g.addColorStop(0, on ? '#726c64' : '#6c6862'); g.addColorStop(1, on ? '#4a453f' : '#4b4844'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (let k = 0; k < 900; k++) { c.fillStyle = r() < .5 ? 'rgba(0,0,0,.13)' : 'rgba(255,250,235,.09)'; const q = 1 + r() * 4; c.fillRect(r() * w, rh * i - 20 + r() * (rh + 40), q, q * .7); }
      const y = rh * (i + .5) + 2;
      if (on) {
        c.font = '400 60px "Ruslan Display"'; const t = task.text, col = HEAT[task.heat];
        c.fillStyle = 'rgba(255,255,255,.25)'; c.fillText(t, w / 2 + 2, y + 3); c.fillStyle = '#17120e'; c.fillText(t, w / 2 - 1, y - 2);
        c.shadowColor = col; c.fillStyle = col; [34, 16, 5].forEach(b => { c.shadowBlur = b; c.fillText(t, w / 2, y); });
      } else { // сколы на месте чужих слов
        const n = 8 + Math.floor(r() * 5); for (let k = 0; k < n; k++) { const x = w / 2 + (k - (n - 1) / 2) * 40; for (let j = 0; j < 3; j++) { const a = [x - 14 + r() * 28, y - 22 + r() * 20], b = [x - 14 + r() * 28, y + r() * 22]; c.lineWidth = 2 + r() * 3; [['rgba(255,250,235,.16)', 1.6], ['rgba(20,16,12,.5)', 0]].forEach(([s, o]) => { c.strokeStyle = s; c.beginPath(); c.moveTo(a[0], a[1] + o); c.lineTo(b[0], b[1] + o); c.stroke(); }); } }
      }
      c.lineWidth = 3; c.strokeStyle = 'rgba(255,250,235,.24)'; c.beginPath(); top.forEach((q, k) => k ? c.lineTo(q[0], q[1] + 6) : c.moveTo(q[0], q[1] + 6)); c.stroke();
      c.restore(); c.restore();
    });
  }

  function html(o) { return task && o.id === task.place ? '<canvas class="gate-slab" role="img" aria-label="Надпись на воротах: ' + App.esc(task.text) + '"></canvas>' : ''; }
  function panel() { const cv = document.querySelector('#panel .gate-slab'); if (cv && task) document.fonts.load('60px "Ruslan Display"', 'Горн').then(() => { if (task) slab(cv); }, () => {}); }

  // ---------- Обрывки ----------
  const K = () => map.getZoomScale(map.getZoom(), 0);
  function put(b, pane) { // b: { cv, x, y, k, rot, w, h }, x и y — середина
    if (b.pane !== pane) {
      if (b.ov) b.ov.remove();
      const d = document.createElement('div'); d.className = 'gate-bit'; d.appendChild(b.cv); b.el = d; b.pane = pane;
      b.ov = L.svgOverlay(d, L.latLngBounds(LL(0, 1), LL(1, 0)), { pane }).addTo(map);
    }
    const w = b.w * b.k / 2, h = b.h * b.k / 2;
    b.ov.setBounds(L.latLngBounds(LL(b.x - w, b.y + h), LL(b.x + w, b.y - h)));
    b.cv.style.transform = b.rot ? `rotate(${b.rot}rad)` : '';
  }
  function fly(b, to, dur, pane, end, opt) { b.fly = Object.assign({ t: T, dur, x: b.x, y: b.y, k: b.k, rot: b.rot, to, pane, end }, opt); wake(); }
  const ORDER = [3, 0, 5, 2, 6, 1, 4];
  function build() {
    const full = written(), cs = cut(full); S.whole = whole(full);
    bits = SHAPE.map((s, i) => ({ i, cv: cs[i], x: DOOR[0], y: DOOR[1], k: .05, rot: 0, w: s.w, h: s.h, st: 'gone', g: i, hide: HIDE[ORDER[i]] }));
  }
  function burst() {
    App.sound('paper'); build(); if (App.calm.matches) { settle(); return; }
    const turn = rnd(0, TAU), way = bits.map((_, i) => i).sort(() => Math.random() - .5);
    // Ветер уносит обрывки в случайные стороны за край стола: полёт не выдаёт тайники
    bits.forEach((b, i) => {
      const a = turn + (way[i] + rnd(-.25, .25)) / 7 * TAU, side = Math.random() < .5 ? 1 : -1; b.cv.style.opacity = 0; b.st = 'mv'; put(b, 'loose');
      fly(b, [2048 + Math.cos(a) * 4700, 1536 + Math.sin(a) * 3900, .9, rnd(-2, 2)], 2.4 + i * .1, 'loose', () => { b.st = 'gone'; if (bits.every(q => q.st === 'gone')) settle(); }, { spin: side * TAU * 1.5, bend: side * 520, late: i * .12 });
    });
  }
  function hide(b) { [b.x, b.y, b.rot] = b.hide; b.k = HS; put(b, 'under'); }
  function settle() { // когда всё стихло, уголки медленно проступают под вещами
    const me = S;
    bits.forEach(b => { b.cv.style.opacity = 0; hide(b); });
    setTimeout(() => { if (S !== me) return; bits.forEach(b => { b.cv.style.transition = 'opacity 3s'; b.cv.style.opacity = 1; b.st = 'hid'; }); S.ph = 'find'; }, 900);
  }
  // Куда ложатся найденные обрывки: вперемешку, чтобы не вышел готовый лист
  const SPOTS = [[.8, .73], [.63, .25], [.2, .74], [.12, .27], [.88, .28], [.5, .76], [.37, .22]].map(p => [mix(650, 3450, p[0]), mix(480, 2600, p[1])]);
  function lay(b) { b.st = 'mv'; fly(b, [...SPOTS[b.i], OPEN.k, 0], .8, 'loose', () => { b.st = 'free'; ready(); }); }
  function pile(b) { b.st = 'pile'; b.x = REST.x + 230 + (b.i % 3) * 70; b.y = REST.y + 260 + (b.i % 4) * 60; b.k = REST.k; b.rot = (b.i - 3) * .13; put(b, 'loose'); }
  function take(b) {
    b.st = 'mv'; b.got = true; keep(); b.cv.style.transition = ''; b.cv.style.opacity = 1;
    fly(b, [b.x + b.hide[3] * 330, b.y + b.hide[4] * 330, HS, 0], .45, 'under', () => lay(b)); // сначала выскользнуть из-под предмета
  }
  function ready() { if (S.ph === 'find' && bits.every(b => b.got && b.st !== 'mv')) { S.ph = 'join'; hooks.found(); } }
  // Найденные обрывки помнит браузер, чтобы не искать их снова
  const mark = () => task.line + ':' + task.sheet.lines.join();
  function keep() { if (task.trial) return; try { localStorage.setItem(SEEN, JSON.stringify([mark(), bits.filter(b => b.got).map(b => b.i)])); } catch (e) {} }
  function kept() { if (task.trial) return []; try { const v = JSON.parse(localStorage.getItem(SEEN)); return v[0] === mark() ? v[1] : []; } catch (e) { return []; } }
  const org = b => [b.x - (SHAPE[b.i].x + b.w / 2) * b.k, b.y - (SHAPE[b.i].y + b.h / 2) * b.k]; // где был бы угол листа
  const NEAR = CELLS.map((c, i) => CELLS.map((d, j) => i !== j && c.filter(v => d.includes(v)).length > 1));
  function snap(g) {
    let again = true, hit = false;
    while (again) {
      again = false;
      for (const a of bits) {
        if (a.g !== g) continue;
        for (const b of bits) {
          if (b.g === g || b.st !== 'free' || !NEAR[a.i][b.i]) continue;
          const p = org(a), q = org(b), dx = q[0] - p[0], dy = q[1] - p[1]; if (Math.hypot(dx, dy) > 62 * a.k) continue;
          bits.forEach(c => { if (c.g === g) { c.x += dx; c.y += dy; put(c, c.pane); } });
          const old = b.g; bits.forEach(c => { if (c.g === old) c.g = g; }); again = hit = true; break;
        }
        if (again) break;
      }
    }
    if (hit) bits.forEach(c => { if (c.g === g) { c.el.classList.remove('join'); void c.el.offsetWidth; c.el.classList.add('join'); } });
    if (hit && bits.every(b => b.g === g)) finish();
  }
  function finish() {
    if (S.ph === 'find') hooks.found();
    S.ph = 'done'; hooks.done(); const p = org(bits[0]);
    bits.forEach(b => { b.st = 'mv'; fly(b, [b.x + OPEN.x - p[0], b.y + OPEN.y - p[1], b.k, 0], .7, 'loose', () => { b.st = 'end'; if (bits.every(q => q.st === 'end')) grow(); }); });
  }
  const lying = o => [o.x + W * o.k / 2, o.y + H * o.k / 2, o.k, o === OPEN ? 0 : -.06];
  function page(at) { const p = lying(at); leaf = { cv: S.whole, w: W + 60, h: H + 60, x: p[0], y: p[1], k: p[2], rot: p[3], open: at === OPEN }; put(leaf, 'loose'); }
  function grow() {
    S.whole.style.opacity = 0; page(OPEN); S.whole.style.transition = 'opacity 1.4s'; void S.whole.offsetWidth; S.whole.style.opacity = 1;
    const me = S; setTimeout(() => { if (S === me) { bits.forEach(b => b.ov.remove()); bits = []; } }, 1500);
  }
  function fold() { if (leaf.fly || bits.length) return; leaf.open = !leaf.open; fly(leaf, lying(leaf.open ? OPEN : REST), .7, 'loose'); }

  // ---------- Указатель ----------
  const unit = e => { const r = box.getBoundingClientRect(), l = map.containerPointToLatLng([e.clientX - r.left, e.clientY - r.top]); return [l.lng, -l.lat]; };
  const probe = document.createElement('canvas').getContext('2d');
  const busy = () => box.classList.contains('drawing') || App.editMode || document.documentElement.classList.contains('intro');
  function hits(b, p) {
    const c = Math.cos(-b.rot), s = Math.sin(-b.rot), dx = (p[0] - b.x) / b.k, dy = (p[1] - b.y) / b.k, q = SHAPE[b.i];
    return probe.isPointInPath(q.path, dx * c - dy * s + q.x + b.w / 2, dx * s + dy * c + q.y + b.h / 2);
  }
  function find(p) { // обрывок под указателем; у спрятанного откликается только торчащий уголок
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; if ((b.st === 'free' || b.st === 'pile') && hits(b, p)) return b; }
    const pad = 14 / K();
    return bits.find(b => { if (b.st !== 'hid') return false; const h = b.hide, out = p[0] * h[3] + p[1] * h[4] - h[5]; return out > -pad && (hits(b, p) || out < pad * 2 && Math.hypot(p[0] - b.x, p[1] - b.y) < 200); }) || null;
  }
  const onLeaf = p => !!leaf && Math.abs(p[0] - leaf.x) < W * leaf.k / 2 && Math.abs(p[1] - leaf.y) < H * leaf.k / 2;
  const atDoor = p => S.ph === 'gate' && Disc.burning() && Math.hypot(p[0] - DOOR[0], p[1] - DOOR[1]) < Math.max(90, 26 / K());
  let drag = null, down = null, mute = 0;
  function cursor(c) { box.classList.toggle('gate-tap', c === 'tap'); box.classList.toggle('gate-grab', c === 'grab'); }
  // Слушаем раньше остальных: обрывок лежит поверх вещей и названий, и нажатие достаётся ему
  window.addEventListener('pointerdown', e => {
    down = null; if (!S || !e.isPrimary || drag || busy() || !box.contains(e.target) || e.target.closest('.leaflet-control') || e.pointerType === 'mouse' && e.button) return;
    const p = unit(e), b = find(p); down = { x: e.clientX, y: e.clientY, p, b };
    if (b && b.st === 'free') {
      e.stopImmediatePropagation(); map.dragging.disable(); cursor('grab');
      const all = bits.filter(q => q.g === b.g); drag = { b, p, id: e.pointerId, all: all.map(q => ({ q, x: q.x, y: q.y })) };
      all.forEach(q => q.el.parentNode.appendChild(q.el)); bits = bits.filter(q => q.g !== b.g).concat(all);
    } else if (b || onLeaf(p)) e.stopImmediatePropagation();
  }, true);
  window.addEventListener('pointermove', e => {
    if (drag) { if (e.pointerId !== drag.id) return; const p = unit(e); drag.all.forEach(a => { a.q.x = a.x + p[0] - drag.p[0]; a.q.y = a.y + p[1] - drag.p[1]; put(a.q, 'loose'); }); e.stopImmediatePropagation(); return; }
    if (!S || !bits.length && !leaf || e.pointerType !== 'mouse') return;
    if (busy() || !box.contains(e.target)) { cursor(''); return; }
    const p = unit(e), b = find(p); cursor(b ? b.st === 'free' ? 'grab' : 'tap' : onLeaf(p) ? 'tap' : '');
  }, true);
  function drop() { map.dragging.enable(); drag = null; cursor(''); }
  function up(e) {
    if (drag) { if (e.pointerId !== drag.id) return; const g = drag.b.g; drop(); mute = performance.now(); down = null; snap(g); return; }
    const d = down; down = null;
    if (!S || !d || !e.isPrimary || e.type === 'pointercancel' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7) return;
    if (d.b && d.b.st === 'hid') take(d.b);
    else if (d.b && d.b.st === 'pile') bits.forEach(b => { if (b.st === 'pile') lay(b); });
    else if (onLeaf(d.p)) fold();
    else if (atDoor(d.p)) knock();
    else return;
    mute = performance.now();
  }
  window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  window.addEventListener('click', e => { if (mute && performance.now() - mute < 400 && box.contains(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); } mute = 0; }, true);

  // ---------- Стук и порыв ветра ----------
  function knock() {
    if (App.selected) App.closePanel();
    S.k++; S.hit.push(T); App.sound('knock'); dust(34, S.k); wake();
    if (S.k < 3) return;
    const me = S; S.ph = 'wind'; S.open = T; App.longEclipse = false; App.sound('doors', { wait: .45 });
    Promise.all([hooks.open(), document.fonts.load('60px "Ruslan Display"', 'Горн'), new Promise(ok => setTimeout(ok, 1300))]).then(r => {
      if (S !== me) return; Object.assign(task, r[0]); S.gust = T; burst(); wake();
    }).catch(() => { if (S === me) shut(); }); // нет связи: ворота закрылись, можно постучать снова
  }
  function shut() { S.ph = 'gate'; S.k = 0; S.hit = []; S.open = S.gust = null; App.longEclipse = true; }
  App.onKnock = o => { if (!S || S.ph !== 'gate' || o.id !== task.place || busy() || !Disc.burning()) return false; knock(); return true; };
  setInterval(() => { if (S && S.ph === 'gate' && S.k && !Disc.burning()) { S.k = 0; S.hit = []; } }, 200); // затмение погасло раньше третьего стука

  // ---------- Рисование ----------
  let motes = [];
  function dust(n, k) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), r = rnd(10, 130), st = Math.random() < .3; motes.push({ x: DOOR[0] + Math.cos(a) * r, y: DOOR[1] + Math.sin(a) * r * .55, vx: Math.cos(a) * rnd(30, 170) * (.6 + k * .25), vy: Math.sin(a) * rnd(15, 80) - 40, r: st ? rnd(4, 10) : rnd(30, 75), st, t: T, life: st ? rnd(.6, 1.1) : rnd(1, 2.1) }); } }
  const puff = make(96, 96, c => { const g = c.createRadialGradient(48, 48, 0, 48, 48, 48); g.addColorStop(0, 'rgba(186,170,142,.75)'); g.addColorStop(.5, 'rgba(170,154,126,.3)'); g.addColorStop(1, 'rgba(160,145,120,0)'); c.fillStyle = g; c.fillRect(0, 0, 96, 96); });
  const winds = [...Array(46)].map((_, i) => ({ a: i / 46 * TAU + rnd(-.1, .1), l: rnd(.5, 1.1), t: rnd(0, 1.5), c: rnd(-.7, .7), w: rnd(5, 13) }));
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.className = 'gate-fx'; cv.hidden = true; box.appendChild(cv);
  function doorway(c, wide) { c.beginPath(); c.moveTo(3276 - wide, 1976); c.lineTo(3276 - wide, 1957); c.quadraticCurveTo(3277 - wide, 1949, 3287, 1948); c.lineTo(3298, 1948); c.quadraticCurveTo(3307 + wide, 1949, 3308 + wide, 1957); c.lineTo(3308 + wide, 1976); }
  function glow(x, y, r, col, a) { if (a <= .004) return; const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(${col},${a})`); k.addColorStop(.35, `rgba(${col},${a * .35})`); k.addColorStop(1, `rgba(${col},0)`); g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  function draw(dt) {
    const w = box.clientWidth, h = box.clientHeight, q = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * q) || cv.height !== Math.round(h * q)) { cv.width = Math.round(w * q); cv.height = Math.round(h * q); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    const a = map.latLngToContainerPoint(LL(0, 0)), k = K(); g.setTransform(q * k, 0, 0, q * k, q * a.x, q * a.y);
    const [X, Y] = DOOR, opened = S.open == null ? 0 : ez((T - S.open) / 1.1) * (1 - ez((T - S.open - 5) / 2)), last = S.hit.length ? T - S.hit[S.hit.length - 1] : 9, big = cl(.4 / k, 1, 3);
    if (opened > 0) { doorway(g, 5 * opened); g.fillStyle = `rgba(5,4,4,${opened})`; g.fill(); glow(X, Y + 12, 60, '0,0,0', .6 * opened); }
    S.hit.forEach((t, i) => { const e = (T - t) / 1.5; if (e > 1) return; [0, .16].forEach(d => { const z = cl(e - d); if (!z) return; g.strokeStyle = `rgba(235,222,196,${.55 * (1 - z) ** 1.5})`; g.lineWidth = (26 * (1 - z) + 3) * Math.sqrt(big); g.beginPath(); g.ellipse(X, Y + 10, (30 + (260 + i * 130) * ez(z)) * big ** .6, (20 + (170 + i * 80) * ez(z)) * big ** .6, 0, 0, TAU); g.stroke(); }); });
    motes = motes.filter(m => T - m.t < m.life);
    motes.forEach(m => { const e = (T - m.t) / m.life; m.x += m.vx * dt; m.y += m.vy * dt; if (m.st) { m.vy += 420 * dt; g.fillStyle = `rgba(74,68,62,${1 - e * e})`; g.beginPath(); g.arc(m.x, m.y, m.r, 0, TAU); g.fill(); } else { m.vx *= 1 - dt * 1.6; const r = m.r * (1 + e * 1.8); g.globalAlpha = (1 - e) * Math.min(1, e * 8); g.drawImage(puff, m.x - r, m.y - r, 2 * r, 2 * r); g.globalAlpha = 1; } });
    if (S.gust != null) { // ветер из ворот
      g.lineCap = 'round'; const G = T - S.gust;
      winds.forEach(v => { const e = (G - v.t) / 1.5; if (e <= 0 || e >= 1) return; const R = 3300 * v.l; let p0 = null; for (let i = 0; i <= 18; i++) { const u = cl(ez(e) * 1.25 - (18 - i) / 18 * .25), an = v.a + v.c * u, p = [X + Math.cos(an) * R * u, Y + Math.sin(an) * R * u * .8]; if (p0) { g.strokeStyle = `rgba(240,232,212,${.55 * Math.sin(Math.PI * e) * i / 18})`; g.lineWidth = (v.w * i / 18 + 1) * big ** .7; g.beginPath(); g.moveTo(...p0); g.lineTo(...p); g.stroke(); } p0 = p; } });
    }
    const sh = !App.calm.matches && last < .45 ? (1 - last / .45) * 5 * S.k / 2 : 0; box.style.transform = sh ? `translate(${rnd(-sh, sh)}px,${rnd(-sh, sh)}px)` : '';
  }

  // ---------- Время: кадры идут, только пока что-то движется ----------
  let running = false, prev = 0;
  function wake() { if (!running) { running = true; prev = performance.now(); requestAnimationFrame(frame); } }
  function frame(now) {
    const dt = cl((now - prev) / 1000, 0, .3); prev = now; T += dt; let live = false;
    if (S) [...bits, leaf].forEach(b => {
      if (!b || !b.fly) return; live = true; const f = b.fly, u = cl((T - f.t - (f.late || 0)) / f.dur), e = f.bend ? 1 - (1 - u) ** 1.4 : ez(u), n = f.bend ? Math.sin(Math.PI * e) : 0, dx = f.to[0] - f.x, dy = f.to[1] - f.y, d = Math.hypot(dx, dy) || 1;
      b.x = f.x + dx * e - dy / d * n * (f.bend || 0); b.y = f.y + dy * e + dx / d * n * (f.bend || 0) - n * 160 * (f.bend ? 1 : 0); b.k = mix(f.k, f.to[2], f.bend ? ez(u * 2) : e) + (f.bend ? n * .25 : 0); b.rot = mix(f.rot, f.to[3], e) + (f.spin || 0) * (1 - e);
      if (f.bend) b.cv.style.opacity = cl(u * 12) * cl((1 - u) * 5);
      put(b, f.pane); if (u >= 1) { b.fly = null; if (f.end) f.end(); }
    });
    const show = S && (motes.length || S.hit.length && T - S.hit[S.hit.length - 1] < 2 || S.gust != null && T - S.gust < 4 || S.open != null && T - S.open < 8);
    cv.hidden = !show; if (show) draw(dt); else box.style.transform = '';
    running = !!(S && (live || show));
    if (running) requestAnimationFrame(frame);
  }

  // ---------- Состояние из базы ----------
  function clear() {
    if (drag) drop(); cursor(''); bits.forEach(b => b.ov && b.ov.remove()); if (leaf) leaf.ov.remove();
    bits = []; leaf = S = null; motes = []; down = null; cv.hidden = true; box.style.transform = ''; App.longEclipse = false;
  }
  const LEVEL = { gate: 0, wind: 1, find: 1, join: 2, done: 3 };
  // t: { state, text, heat, line, place, sheet } или null, если до надписи ещё не дошли
  function set(t) {
    const old = task && task.text + task.line, now = t && t.text + t.line;
    if (!t) { clear(); task = null; }
    else if (!S || old !== now || LEVEL[S.ph] !== t.state) {
      clear(); task = Object.assign({}, t);
      S = { ph: 'gate', k: 0, hit: [], open: null, gust: null };
      if (!t.state) { if (!t.trial) try { localStorage.removeItem(SEEN); } catch (e) {} App.longEclipse = true; }
      else {
        const me = S; S.ph = t.state === 1 ? 'find' : t.state === 2 ? 'join' : 'done';
        document.fonts.load('60px "Ruslan Display"', 'Горн').catch(() => {}).then(() => {
          if (S !== me) return;
          build();
          if (t.state === 3) { bits = []; page(REST); return; }
          const got = kept();
          bits.forEach(b => { b.got = t.state === 2 || got.includes(b.i); if (b.got) pile(b); else { hide(b); b.st = 'hid'; } });
          ready();
        });
      }
    }
    if (old !== now) App.refreshPanel();
  }
  App.storyHtml = html; App.onPanel = panel;
  return { set, get S() { return S; }, get bits() { return bits; }, get leaf() { return leaf; } };
};
