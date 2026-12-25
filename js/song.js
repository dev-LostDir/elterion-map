/* У наковальни: пять вещей, восемь ударов и то, что бывает потом. Рисуется внутри зала (hall.js).
   Правила, верный порядок и тексты знает только база (см. story.js). */
window.ElterionSong = function (App, hall, hooks) {
  'use strict';
  const map = App.map, LL = App.toLL, TAU = Math.PI * 2, dlg = hall.dlg, SEEN = 'elterion-map-crown', HOLD = 11;
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ez = x => (x = cl(x), x * x * (3 - 2 * x)), mix = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
  const rng = n => () => (n = Math.imul(n ^ n >>> 15, n | 1), n ^= n + Math.imul(n ^ n >>> 7, n | 61), ((n ^ n >>> 14) >>> 0) / 4294967296);
  const HEAT = { dark: '#ff4a5e', cherry: '#ff5a2a', orange: '#ffa52a', yellow: '#ffe75a', white: '#fff6e2' }, LEVEL = { play: 0, ash: 0, hush: 1, wake: 2 };
  const pics = {}, dot = hall.dot;
  let hum = null; // что сейчас звучит
  const play = (n, o) => { if (hum) hum.stop(n === 'crown' ? 2.5 : .4); hum = App.sound(n, o); };
  let task = null, S = null, T = 0, V = {}, bits = [], hits = [], g = null, glow = null, loading = null, timer = null;

  function load() {
    if (loading) return;
    const files = { cold: 'forge/near-cold.webp', fire: 'forge/near-fire.webp', hammer: 'forge/hammer.webp', lens: 'forge/lens.webp', brand: 'forge/brand.webp', ring: 'forge/ring.webp', lantern: 'forge/lantern.webp', map: 'map-web.jpg' };
    loading = Promise.all(Object.keys(files).map(n => new Promise((ok, no) => { const i = pics[n] = new Image(); i.onload = ok; i.onerror = no; i.src = 'assets/' + files[n]; })).concat(document.fonts.load('60px "Ruslan Display"', 'Горн').catch(() => {}), document.fonts.load('700 30px Philosopher', 'Горн').catch(() => {})));
    loading.catch(() => { loading = null; });
  }
  const has = n => pics[n] && pics[n].naturalWidth;
  const spot = (x, y, r, a) => { if (a <= .005) return; g.globalAlpha = Math.min(1, a); g.drawImage(dot, x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1; };
  const P = (x, y) => [V.x + x * V.k, V.y + y * V.k]; // точка картинки 1600×1000 на экране
  const who = id => task.cast.find(c => c.id === id), color = id => HEAT[who(id).heat] || HEAT.orange;

  // ---------- Каменный порог впереди ----------
  let sill = null;
  function makeSill(w, h, q) {
    if (sill && sill.width === w && sill.height === h) return sill;
    sill = document.createElement('canvas'); sill.width = w; sill.height = h; const c = sill.getContext('2d'), r = rng(9), lip = Math.round(h * .16);
    const l = c.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#4b423b'); l.addColorStop(.16, '#3a332e'); l.addColorStop(.17, '#25211e'); l.addColorStop(1, '#0d0b0a'); c.fillStyle = l; c.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h / (60 * q * q); i++) { const z = (.6 + r() * 1.6) * q; c.fillStyle = r() < .5 ? 'rgba(0,0,0,.16)' : 'rgba(255,240,215,.05)'; c.fillRect(r() * w, r() * h, z, z * .7); }
    c.fillStyle = 'rgba(255,220,170,.22)'; c.fillRect(0, 0, w, 1.5 * q); c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, lip, w, 2 * q); return sill;
  }

  // ---------- Кадр ----------
  function draw(ctx, w, h, q, dt) {
    if (!S) return; g = ctx; T += dt; tick(); if (!S) return;
    hits = []; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    if (S.crown >= 0) { const e = T - S.crown; if (e < 1.7 && S.ph === 'wake' && S.near) room(w, h, q, dt); crown(e, w, h, q); return; }
    room(w, h, q, dt);
  }
  function room(w, h, q, dt) {
    if (!has('cold') || !has('fire')) return; S.near = true;
    const sh = Math.round(Math.min(h * .27, 190 * q)), top = h - sh, k = Math.max(w / 1600, (top + 40 * q) / 860), kick = App.calm.matches ? 0 : S.shake;
    V = { k, x: w / 2 - 800 * k + rnd(-1, 1) * kick * 5 * q, y: Math.max(top - 860 * k, -k * 60, top - 1000 * k) + rnd(-1, 1) * kick * 4 * q }; if (V.y > 0) V.y = 0;
    S.shake = Math.max(0, S.shake - dt * 5); S.flash = Math.max(0, S.flash - dt * 2.6);
    const e = T - S.at, ph = S.ph, left = ph === 'ash' ? S.until - Date.now() : 0; let b = .30 + .14 * (.5 + .5 * Math.sin(T * 1.15)) + .025 * Math.sin(T * 7.1) * Math.sin(T * 3.7);
    if (ph === 'ash') b *= .3; if (ph === 'hush') b = mix(b, .02, ez(e / 1.6)); if (ph === 'wake') b = mix(.02, 1, ez((e - 1.2) / 1.4)) + (e > 1.2 ? .06 * Math.sin(T * 9) * Math.sin(T * 5.1) : 0);
    b = cl(b + S.flash * .45);
    const dim = ph === 'hush' ? 1 - .72 * ez(e / 1.6) : ph === 'wake' ? mix(.28, 1, ez((e - 1.2) / 1.2)) : 1;
    g.globalAlpha = dim; g.drawImage(pics.cold, V.x, V.y, 1600 * k, 1000 * k); g.globalCompositeOperation = 'lighter'; g.globalAlpha = b; g.drawImage(pics.fire, V.x, V.y, 1600 * k, 1000 * k); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    if (ph === 'wake') flames(e, k);
    if (ph === 'play') rule(k, ez(e / 1.2));
    if (S.swing >= 0) hammer(k);
    sparks(dt);
    if (ph === 'ash') ash(e, k);
    if (ph === 'hush' || ph === 'wake') word(e, k, w);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, top - 6 * q, w, 6 * q); g.drawImage(makeSill(w, sh, q), 0, top);
    g.globalCompositeOperation = 'lighter'; const l = g.createRadialGradient(w / 2, top, 0, w / 2, top, w * .5); l.addColorStop(0, `rgba(255,120,40,${.30 * b})`); l.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = l; g.fillRect(0, top, w, sh); g.globalCompositeOperation = 'source-over';
    things(w, top, sh, q, left);
    if (dim < 1) { g.fillStyle = `rgba(0,0,0,${.8 * (1 - dim)})`; g.fillRect(0, top, w, sh); }
  }
  function rule(k, a) { // правило тлеет в глубине горна
    const c = P(800, 455); g.save(); g.globalAlpha = .9 * a; const s = g.createRadialGradient(c[0], c[1], 20 * k, c[0], c[1], 190 * k); s.addColorStop(0, '#080302'); s.addColorStop(.75, 'rgba(8,3,2,.85)'); s.addColorStop(1, 'rgba(8,3,2,0)');
    g.beginPath(); g.moveTo(...P(632, 600)); g.lineTo(...P(632, 500)); g.arc(...P(800, 508), 168 * k, Math.PI, 0); g.lineTo(...P(968, 600)); g.closePath(); g.clip(); g.fillStyle = s; g.fillRect(c[0] - 200 * k, c[1] - 200 * k, 400 * k, 400 * k); g.restore();
    task.rule.forEach((t, i) => { const p = P(800, 418 + i * 42); g.save(); g.font = `700 ${29 * k}px Philosopher`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = a * (.86 + .14 * Math.sin(T * 2 + i)); g.fillStyle = '#ffc27a'; g.shadowColor = '#ff6a14'; g.shadowBlur = 14 * k; g.fillText(t, ...p); g.shadowBlur = 0; g.fillText(t, ...p); g.restore(); });
  }
  function hammer(k) { // замах, удар, отскок
    const e = T - S.swing, down = .2, a = e < down ? mix(1.05, 0, (e / down) ** 2.4) : .5 * ez((e - down) / .28), fade = 1 - ez((e - down - .12) / .3);
    if (e >= down && !S.done) { S.done = true; land(); } if (fade <= 0) { S.swing = -1; return; }
    if (!has('hammer')) return;
    g.save(); g.globalAlpha = fade * ez(e / .06); g.translate(...P(1225, 477)); g.rotate(a - Math.PI / 2); g.scale(.43 * k, .43 * k); g.drawImage(pics.hammer, -500, -1185, 1000, 1300); g.restore();
  }
  function burst(n, col, pow) { for (let i = 0; i < n; i++) { const a = rnd(-Math.PI * .97, -.03), v = rnd(.15, 1) * pow; bits.push({ x: 820 + rnd(-14, 14), y: 600, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .8, t: T, l: rnd(.35, 1.1), c: col }); } }
  function sparks(dt) {
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; bits = bits.filter(b => T - b.t < b.l);
    bits.forEach(b => { b.vy += 1500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.y > 860) { b.vy *= -.35; b.y = 860; } g.globalAlpha = cl(1 - (T - b.t) / b.l); g.strokeStyle = b.c; g.lineWidth = 3 * V.k; g.beginPath(); g.moveTo(...P(b.x - b.vx * .022, b.y - b.vy * .022)); g.lineTo(...P(b.x, b.y)); g.stroke(); });
    if (S.flash > 0) { const p = P(820, 602); spot(p[0], p[1], 330 * V.k * (1.2 - S.flash * .4), S.flash); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  function ash(e, k) { // пепел осыпается и лежит, пока горн не остынет
    const r = rng(4); g.fillStyle = '#8d8781'; for (let i = 0; i < 260; i++) { const x = 520 + r() * 580, v = 60 + r() * 120, y0 = 330 + r() * 260, a = .25 + .5 * r(), z = (1.5 + r() * 4) * k, on = i % 3 === 0, floor = on ? 592 + r() * 14 : 850, y = y0 + e * v - 50; if (!on && y > floor) { continue; } g.globalAlpha = a * ez(e / .5); const p = P((on ? 690 + (x - 520) * .43 : x) + (y < floor ? Math.sin(e * 2 + i) * 14 : 0), Math.min(y, floor)); g.fillRect(p[0], p[1], z, z * .7); } g.globalAlpha = 1;
  }
  function word(e, k, w) { // слово над горном
    const full = S.ph === 'hush', p = P(800, 300), t = full ? cl((T - S.quiet) / HOLD) : 1, a = full ? ez(e / .9) * mix(1, .16, t) : .16 * (1 - ez(e / .8)), hot = 1 - t, col = `rgb(255,${mix(40, 170, hot) | 0},${mix(10, 60, hot) | 0})`; if (a <= 0 || !task.word) return;
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; g.font = `400 ${Math.min(118 * k, w * .13)}px "Ruslan Display"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = g.shadowColor = col; [34, 10].forEach(b => { g.shadowBlur = b * k * (.3 + hot); g.fillText(task.word, w / 2, p[1]); }); g.restore();
  }
  function flames(e, k) { // камень отвечает: удар сердца, затем огонь
    g.globalCompositeOperation = 'lighter'; const c = P(800, 540), beat = Math.exp(-(((e - .45) / .16) ** 2)) + .8 * Math.exp(-(((e - .85) / .14) ** 2)); spot(c[0], c[1], 560 * k, beat); const u = ez((e - 1.2) / 1);
    if (u > 0) {
      for (let i = 0; i < 54; i++) { const r = rng(i * 77 + 5), s = r(), sp = .7 + r() * .8, q = (T * sp + s) % 1, x = 800 + (r() - .5) * 270 * (1 - q * .55) + Math.sin(T * 4 + i) * 8, y = 588 - q * (190 + 60 * r()), z = (62 + 40 * r()) * (1 - q * .7) * k, p = P(x, y); spot(p[0], p[1], z, u * Math.sin(Math.PI * Math.min(1, q + .15)) * .26); }
      spot(c[0], c[1], 620 * k, .16 * u);
      for (let i = 0; i < 40; i++) { const r = rng(i * 31 + 2), l = 2 + r() * 3, q = ((T + r() * 9) % l) / l, p = P(800 + (r() - .5) * 340 + Math.sin(T + i) * 40 * q, 560 - q * 620); spot(p[0], p[1], (3 + 5 * r()) * k * 2, u * (1 - q)); }
    }
    g.globalCompositeOperation = 'source-over';
  }
  function things(w, top, sh, q, left) { // пять вещей на пороге и восемь насечек
    const span = Math.min(w - 16 * q, 1000 * q), step = span / task.cast.length;
    task.cast.forEach((m, i) => {
      const x = w / 2 - span / 2 + step * (i + .5), y = top + sh * .55, box = Math.min(step * .92, sh * .72), c = color(m.id), hot = S.press === m.id ? Math.exp(-(T - S.pressAt) * 4) : 0;
      const l = g.createRadialGradient(x, y, 0, x, y, box * .75); l.addColorStop(0, c + (hot > .3 ? 'aa' : '38')); l.addColorStop(1, c + '00'); g.globalCompositeOperation = 'lighter'; g.fillStyle = l; g.fillRect(x - box, y - box, box * 2, box * 2); g.globalCompositeOperation = 'source-over';
      if (has(m.item)) { const im = pics[m.item], s = Math.min(box / im.width, box / im.height), tilt = m.item === 'brand'; g.save(); g.translate(x, y - hot * 7 * q - (tilt ? 6 * q : 0)); if (tilt) g.rotate(-.85); g.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s); g.restore(); }
      g.font = `700 ${Math.max(12 * q, Math.min(16 * q, step * .19))}px Philosopher`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = c; g.globalAlpha = .9; g.fillText(m.name, x, top + sh - 7 * q); g.globalAlpha = 1;
      if (S.ph === 'play') hits.push({ x, y, r: step / 2, id: m.id });
    });
    const ny = top + sh * .08, gap = Math.min(34 * q, w / 10);
    if (left > 0) { g.font = `700 ${14 * q}px Philosopher`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#c9bfb2'; g.fillText('Горн засыпало пеплом. ' + (left > 60000 ? 'Он очистится через ' + Math.ceil(left / 60000) + ' мин' : 'Ещё немного, и он очистится'), w / 2, ny); return; }
    for (let i = 0; i < 8; i++) { const x = w / 2 + (i - 3.5) * gap, id = S.seq[i]; g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(x - gap * .33, ny - 3 * q, gap * .66, 6 * q); if (id) { g.save(); g.fillStyle = g.shadowColor = color(id); g.shadowBlur = 9 * q; g.fillRect(x - gap * .3, ny - 2 * q, gap * .6, 4 * q); g.restore(); } }
  }

  // ---------- Удары ----------
  function strike(id) { if (S.ph !== 'play' || S.asked || S.seq.length >= 8 || S.swing >= 0 && !S.done) return; S.press = id; S.pressAt = T; S.blow = id; S.swing = T; S.done = false; }
  function land() {
    S.seq.push(S.blow); S.flash = S.shake = 1; App.sound('anvil-' + S.blow); burst(70, color(S.blow), 950); burst(30, '#fff3cf', 620);
    if (S.seq.length < 8) return;
    const me = S, t0 = T; S.asked = true;
    hooks.sing(S.seq.join()).then(r => {
      if (S !== me) return;
      if (r.word) task.word = r.word;
      S.next = { at: Math.max(T, t0 + .8), ph: r.ok ? 'hush' : 'ash' }; S.until = Date.now() + (r.wait || 0) * 1000;
    }, () => { if (S === me) { S.asked = false; S.seq = []; } });
  }
  function go(ph) { if (ph === 'ash' || ph === 'hush') play(ph); if (ph === 'wake') play(ph, { wait: .42 }); S.ph = ph; S.at = T; S.quiet = T + 1; S.next = null; S.asked = false; if (ph !== 'hush') S.seq = ph === 'wake' ? S.seq : []; }
  function noise() { if (S && S.ph === 'hush' && T - S.at > 1) { S.quiet = T; S.flash = .5; play('hush'); } }
  function tick() {
    if (S.next && T >= S.next.at) go(S.next.ph);
    if (S.ph === 'ash' && Date.now() > S.until && T - S.at > 4) go('play');
    if (S.ph === 'hush' && T - S.quiet > HOLD) { S.ahead = true; go('wake'); if (task.trial) task.crown = task.finale; const me = S; hooks.done().then(t => { if (S === me && t && t.crown) { task.crown = t.crown; light(); } }, () => {}); light(); }
    if (S.ph === 'wake' && S.crown < 0 && task.crown && !seen() && T - S.at > 5) show();
  }

  // ---------- Свет доходит до Венца Пламени ----------
  const text = document.createElement('div'); text.className = 'crown-text'; text.hidden = true; dlg.insertBefore(text, dlg.querySelector('button'));
  const DOOR = [3292, 1960], SPOTS = [[2893, 2048], [3072, 1971], [3328, 1997], [3405, 2099], [3405, 2227], [3226, 2304], [2970, 2278], [2867, 2176]];
  function area() { const o = task && task.crown && App.findById(task.crown.place), p = o && o.points && o.points.length > 2 ? o.points : SPOTS, xs = p.map(a => a[0]), ys = p.map(a => a[1]); return { p, x: (Math.min(...xs) + Math.max(...xs)) / 2 + 45, y: (Math.min(...ys) + Math.max(...ys)) / 2, a: Math.min(...xs), b: Math.min(...ys), c: Math.max(...xs), d: Math.max(...ys) }; }
  function seen() { if (S.saw) return true; if (task.trial) return false; try { return localStorage.getItem(SEEN) === '1'; } catch (e) { return false; } }
  function words() { return task.crown.lines.map(t => '<p>' + App.esc(t) + '</p>').join(''); }
  function show() {
    play('crown'); S.crown = T; S.saw = true; if (!task.trial) try { localStorage.setItem(SEEN, '1'); } catch (e) {}
    text.innerHTML = words(); text.hidden = false; Array.from(text.children).forEach((p, i) => { p.style.animationDelay = 4 + i * 1.2 + 's'; });
  }
  function crown(e, w, h, q) {
    const im = pics.map, a = ez(e / 1.6), A = area(), W = Math.max(1150, Math.min(1700, 1500 * w / h)) * mix(1.08, 1, ez(e / 6)), s = w / W, mx = Math.min(A.x, 4090 - W / 2), X = x => w / 2 + (x - mx) * s, Y = y => h * .25 + (y - A.y) * s;
    g.save(); g.globalAlpha = a; g.fillStyle = '#04060c'; g.fillRect(0, 0, w, h); if (has('map')) g.drawImage(im, X(0), Y(0), 4096 * s, 3072 * s); g.globalAlpha = a * .5; g.fillStyle = '#04060c'; g.fillRect(0, 0, w, h);
    const d = g.createLinearGradient(0, h * .36, 0, h * .56); d.addColorStop(0, 'rgba(5,4,6,0)'); d.addColorStop(1, 'rgba(4,5,8,.97)'); g.globalAlpha = a; g.fillStyle = d; g.fillRect(0, h * .36, w, h);
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1; spot(X(DOOR[0]), Y(DOOR[1]), 190 * s, a * (.8 + .15 * Math.sin(T * 5))); const u = ez((e - 1.8) / 1.6), L = ez((e - 3.2) / 1.4);
    if (u > 0) { const pt = t => [mix(DOOR[0], A.x, t) + Math.sin(t * 9) * 14, mix(DOOR[1] + 15, A.y, t)]; for (const [lw, c] of [[34, 'rgba(255,80,10,.25)'], [12, 'rgba(255,130,40,.8)'], [4, 'rgba(255,235,180,1)']]) { g.globalAlpha = 1 - .7 * L; g.beginPath(); for (let i = 0; i <= 30 * u; i++) { const p = pt(i / 30); i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])); } g.lineWidth = lw * s; g.lineCap = 'round'; g.strokeStyle = c; g.stroke(); } }
    if (L > 0) { A.p.forEach((p, i) => spot(X(mix(p[0], A.x, .55)), Y(mix(p[1], A.y, .55)), 150 * s, L * (.30 + .08 * Math.sin(T * 3 + i * 2)))); spot(X(A.x), Y(A.y), 380 * s, L * .32); for (let i = 0; i < 70; i++) { const r = rng(i * 13 + 1), l = 1.4 + r() * 2.4, t = ((T + r() * 7) % l) / l; spot(X(mix(A.a + 60, A.c - 30, r()) + Math.sin(T * 2 + i) * 12), Y(mix(A.b + 90, A.d - 50, r()) - t * 190), (5 + 11 * r()) * s, L * (1 - t)); } }
    g.restore();
  }
  function light() { // Венец горит на самой карте, пока загадка решена у всех
    const on = !!(task && task.crown && S && S.ph === 'wake');
    if (on && !glow) { const A = area(), r = 1.25, w = (A.c - A.a) / 2 * r, h = (A.d - A.b) / 2 * r * 1.15; glow = L.imageOverlay(dot.toDataURL(), L.latLngBounds([LL(A.x - w, A.y - h), LL(A.x + w, A.y + h)]), { pane: 'under', className: 'hall-glow' }).addTo(map); App.refreshPanel(); }
    else if (!on && glow) { glow.remove(); glow = null; App.refreshPanel(); }
  }
  function wait() { // остальным финал покажется сам, когда на экране ничего не открыто
    clearTimeout(timer);
    if (!S || !task.crown || S.ph !== 'wake' || dlg.open || seen()) return;
    const no = document.hidden || document.querySelector('dialog[open]') || App.editMode || document.documentElement.className.includes('intro') || map.getContainer().classList.contains('drawing') || !has('map');
    if (no) { timer = setTimeout(wait, 1500); return; }
    show(); hall.open();
  }

  const before = App.storyHtml;
  App.storyHtml = o => before(o) + (glow && task.crown && o.id === task.crown.place ? '<div class="crown-words">' + words() + '</div>' : '');

  // ---------- Состояние из базы ----------
  // t: { state, rule, cast, wait, word, crown } или null, если до наковальни ещё не дошли
  function set(t) {
    if (!t) { S = task = null; bits = []; text.hidden = true; clearTimeout(timer); light(); return; }
    load();
    if (t.trial && S && S.trial === t) return;
    const keep = S && S.ahead && t.state === 1; // шаг сделан, а база ещё не ответила
    task = Object.assign({}, t, keep || t.state && !t.word ? { word: task && task.word || t.word } : null);
    if (!S || !keep && t.state !== LEVEL[S.ph] && !S.asked && !S.next) {
      S = { ph: t.state === 2 ? 'wake' : t.state === 1 ? 'hush' : t.wait > 0 ? 'ash' : 'play', at: t.state === 2 ? T - 99 : T, seq: [], swing: -1, done: true, flash: 0, shake: 0, quiet: T + 1, until: Date.now() + (t.wait || 0) * 1000, crown: -1, trial: t.trial ? t : null };
      bits = []; text.hidden = true;
    }
    if (!t.crown && !t.trial) try { localStorage.removeItem(SEEN); } catch (e) {}
    light(); if (task.crown) { clearTimeout(timer); timer = setTimeout(wait, 1500); }
  }
  hall.guest = {
    on: () => !!S && has('cold') && has('fire'), awake: () => !!S && S.ph === 'wake', crown: () => !!S && S.crown >= 0, draw,
    enter: () => { if (S && S.ph === 'hush') { S.at = T; S.quiet = T + 1; play('hush'); } if (S && S.ph === 'play' && !S.asked) S.seq = []; },
    press: (x, y) => { if (!S || S.crown >= 0) return; if (S.ph === 'hush') { noise(); return; } const t = at(x, y); if (t) strike(t.id); },
    over: (x, y) => !!at(x, y), noise,
    leave: () => { if (hum) { hum.stop(1.2); hum = null; } const p = S && S.crown >= 0 ? task.crown.place : null; if (p) { S.crown = -1; text.hidden = true; light(); } return p; }
  };
  const at = (x, y) => hits.find(o => Math.abs(o.x - x) < o.r && Math.abs(o.y - y) < o.r * 1.3);
  return { set, get S() { return S; }, get task() { return task; } };
};
