/* Подзорная труба: лежит на столе над картой, по нажатию поворачивается к глазу. Стекло грязное, его протирают мышью или пальцем,
   за ним в тумане проступает незнакомец. Протёртое стекло остаётся чистым, пока не обновят страницу. */
(function () {
  'use strict';
  var App = window.ElterionApp;
  if (!App || !App.map) return;
  var map = App.map, DIR = 'assets/spy/';
  var SPOT = [2050, -520], SIZE = 1240; // середина трубы на карте и сторона квадрата, в котором она нарисована
  var FRAMES = 24;                      // кадры поворота f0…f23
  var HOLE = 0.42 / 0.85;               // какую часть последнего кадра занимает стекло
  var CLEAN = 0.84;                     // сколько протереть, чтобы остаток грязи исчез сам
  var N = 800;                          // размер холста с грязью

  // ---------- Труба на столе ----------
  var spot = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  spot.setAttribute('viewBox', '0 0 1240 1240');
  spot.setAttribute('class', 'spy-spot');
  spot.innerHTML = '<image href="' + DIR + 'rest.webp" width="1240" height="1240"/><path class="spy-hit" tabindex="0" role="button" aria-label="Посмотреть в подзорную трубу" d="M50 500H1194V716H50Z" transform="rotate(6.9 622 608)"/>';
  var layer = L.svgOverlay(spot, L.latLngBounds(App.toLL(SPOT[0] - SIZE / 2, SPOT[1] + SIZE / 2), App.toLL(SPOT[0] + SIZE / 2, SPOT[1] - SIZE / 2)),
    { pane: 'props', interactive: true, bubblingMouseEvents: false }).addTo(map);
  var hit = spot.querySelector('.spy-hit'), byKey = false;
  layer.on('click', function () { byKey = false; open(); });
  hit.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); byKey = true; open(); } });
  hit.addEventListener('pointerenter', function () { load(); });

  // ---------- Картинки: грузятся, только когда трубу трогают ----------
  var pics = {}, wait = null;
  function load() {
    if (wait) return wait;
    var names = ['dust', 'rim', 'hero', 'cloth', 'fog1', 'fog2'];
    for (var i = 0; i < FRAMES; i++) names.push('f' + i);
    wait = Promise.all(names.map(function (n) {
      return new Promise(function (ok, no) {
        var p = new Image();
        p.onload = function () { pics[n] = p; ok(); };
        p.onerror = no;
        p.src = DIR + n + '.webp';
      });
    }));
    wait.catch(function () { wait = null; }); // не загрузилось: в следующий раз попробуем снова
    return wait;
  }

  // ---------- Окно ----------
  var root, dim, fly, frames = [], view, glass, world, hero, veil, cv, g, cloth, shut, hint, brush, small;
  var W, H, D, from, state = 'table', part = 0, fade = -1, soiled = false, last = null, touched = false, since = 0, tested = 0, prev = 0;

  function build() {
    root = document.createElement('div');
    root.id = 'spy';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Подзорная труба');
    root.innerHTML = '<div class="dim"></div><div class="fly"></div><div class="view"><div class="glass"><div class="world"><div class="fog far"></div>' +
      '<img class="hero" src="' + DIR + 'hero.webp" alt="Незнакомец в накидке стоит в тумане"><div class="haze"></div><div class="fog mid"></div><div class="low"></div><div class="fog near"></div><div class="veil"></div></div>' +
      '<canvas width="' + N + '" height="' + N + '"></canvas><div class="shine"></div></div><img class="rim" src="' + DIR + 'rim.webp" alt=""></div>' +
      '<img class="cloth" src="' + DIR + 'cloth.webp" alt=""><p class="hint" hidden>Протри стекло</p><button class="shut" aria-label="Положить трубу на стол">✕</button>';
    document.body.appendChild(root);
    var q = function (s) { return root.querySelector(s); };
    dim = q('.dim'); fly = q('.fly'); view = q('.view'); glass = q('.glass'); world = q('.world'); hero = q('.hero'); veil = q('.veil');
    cv = q('canvas'); g = cv.getContext('2d', { willReadFrequently: true }); cloth = q('.cloth'); shut = q('.shut'); hint = q('.hint');
    for (var i = 0; i < FRAMES; i++) { pics['f' + i].alt = ''; frames.push(fly.appendChild(pics['f' + i])); }
    brush = document.createElement('canvas'); brush.width = brush.height = 160;
    var b = brush.getContext('2d');
    for (i = 0; i < 420; i++) { // неровная кисть: края протёртого как от тряпки
      var a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 68;
      b.fillStyle = 'rgba(0,0,0,' + 0.35 * (1 - r / 80) + ')';
      b.beginPath(); b.arc(80 + Math.cos(a) * r, 80 + Math.sin(a) * r, 4 + Math.random() * 9, 0, 7); b.fill();
    }
    small = document.createElement('canvas'); small.width = small.height = 40;
    small = small.getContext('2d', { willReadFrequently: true });
    glass.addEventListener('pointerdown', function (e) { last = null; rub(e); });
    glass.addEventListener('pointermove', rub);
    ['pointerleave', 'pointerup', 'pointercancel'].forEach(function (n) {
      glass.addEventListener(n, function (e) { if (n === 'pointerleave' || e.pointerType !== 'mouse') { last = null; cloth.style.visibility = 'hidden'; } });
    });
    root.addEventListener('click', function (e) { if (!glass.contains(e.target)) close(); });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function calm() { return App.calm && App.calm.matches; }
  function run(ms, fn) {
    if (calm()) ms = 1;
    return new Promise(function (done) {
      var a = performance.now();
      (function frame() {
        var t = clamp((performance.now() - a) / ms, 0, 1);
        fn(t);
        if (t < 1) requestAnimationFrame(frame); else done();
      })();
    });
  }
  function measure() {
    W = root.clientWidth; H = root.clientHeight; D = Math.min(H * 0.88, W * 0.94);
    var r = map.getContainer().getBoundingClientRect(), a = map.latLngToContainerPoint(App.toLL(SPOT[0], SPOT[1]));
    from = { x: a.x + r.left, y: a.y + r.top, size: (map.latLngToContainerPoint(App.toLL(SPOT[0] + SIZE, SPOT[1])).x - a.x) };
    view.style.width = view.style.height = D + 'px';
    root.querySelector('.rim').style.width = D / HOLE + 'px';
    cloth.style.width = D * 0.2 + 'px';
  }
  function pose(u) { // 0 — на столе, 1 — у глаза
    var f = ease(u / 0.86), c = ease(f * 1.15), size = from.size * Math.pow(D / HOLE / from.size, f), n = Math.round(f * (FRAMES - 1));
    fly.style.width = fly.style.height = size + 'px';
    fly.style.transform = 'translate(' + (from.x + (W / 2 - from.x) * c - size / 2) + 'px,' + (from.y + (H / 2 - from.y) * c - size / 2 - Math.sin(c * Math.PI) * H * 0.04) + 'px)';
    frames.forEach(function (e, i) { e.style.visibility = i === n && u < 1 ? 'visible' : 'hidden'; });
    dim.style.opacity = ease(u * 1.25) * 0.94;
    var on = ease((u - 0.84) / 0.16);
    view.style.opacity = on; view.style.visibility = on ? 'visible' : 'hidden';
  }

  // ---------- Стекло ----------
  function soil() {
    soiled = true;
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.drawImage(pics.dust, 0, 0, N, N);
  }
  function emerge() { // сначала силуэт, потом туман расступается
    var m = ease(part);
    hero.style.filter = 'saturate(' + (0.15 + 0.65 * m) + ') contrast(' + (0.6 + 0.34 * m) + ') brightness(' + (0.3 + 0.7 * m) + ')';
    veil.style.opacity = 0.55 * (1 - m);
  }
  function rub(e) {
    if (state !== 'view' || fade >= 0) return;
    var b = view.getBoundingClientRect();
    cloth.style.visibility = 'visible';
    cloth.style.transform = 'translate(' + (e.clientX - D * 0.1) + 'px,' + (e.clientY - D * 0.1) + 'px) rotate(' + (e.clientX + e.clientY) * 0.12 + 'deg)';
    var list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (list.length ? list : [e]).forEach(function (p) { wipe((p.clientX - b.left) / D * N, (p.clientY - b.top) / D * N); });
    touched = true; hint.hidden = true;
  }
  function wipe(x, y) {
    var a = last || { x: x, y: y }, n = Math.max(1, Math.ceil(Math.hypot(x - a.x, y - a.y) / 16));
    last = { x: x, y: y };
    g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.62;
    for (var i = 1; i <= n; i++) {
      g.save();
      g.translate(a.x + (x - a.x) * i / n, a.y + (y - a.y) * i / n); g.rotate(Math.random() * 6.28);
      g.drawImage(brush, -90, -90, 180, 180);
      g.restore();
    }
  }
  function clean() { // доля протёртого, считаем по уменьшенной копии
    small.clearRect(0, 0, 40, 40); small.drawImage(cv, 0, 0, 40, 40);
    var d = small.getImageData(0, 0, 40, 40).data, sum = 0, n = 0;
    for (var i = 0; i < 1600; i++) if (Math.hypot(i % 40 - 19.5, (i / 40 | 0) - 19.5) < 19) { n++; sum += d[i * 4 + 3] / 255; }
    return 1 - sum / n;
  }
  function live(now) {
    if (state !== 'view') return;
    var dt = Math.min(0.05, (now - prev) / 1000), s = now / 1000;
    prev = now;
    if (fade < 0) {
      since += dt; tested += dt;
      if (!touched && since > 4) hint.hidden = false;
      if (touched && tested > 0.25) { tested = 0; if (clean() > CLEAN) { fade = 0; cloth.style.visibility = 'hidden'; glass.classList.add('clean'); } }
    } else if (part < 1) {
      fade = calm() ? 1 : Math.min(1, fade + dt / 1.4); part = calm() ? 1 : Math.min(1, part + dt / 4);
      cv.style.opacity = 1 - ease(fade); emerge();
    }
    if (!calm()) world.style.transform = 'translate(' + (Math.sin(s * 0.7) * 0.7 + Math.sin(s * 1.9) * 0.25) + '%,' + Math.sin(s * 0.9 + 1) * 0.6 + '%)';
    requestAnimationFrame(live);
  }

  // ---------- Взять и положить ----------
  function others(off) {
    Array.prototype.forEach.call(document.body.children, function (e) { if (e !== root && e.tagName !== 'SCRIPT') e.inert = off; });
  }
  async function open() {
    if (state !== 'table') return;
    state = 'move';
    try { await load(); } catch (e) { state = 'table'; return; }
    if (!root) build();
    if (!soiled) soil();
    root.style.display = 'block';
    others(true);
    root.tabIndex = -1; root.focus();
    measure(); emerge(); pose(0);
    spot.classList.add('away');
    await run(1500, pose);
    root.classList.add('open');
    shut.focus({ preventScroll: true });
    state = 'view'; since = tested = 0; last = null; prev = performance.now();
    requestAnimationFrame(live);
  }
  async function close() {
    if (state !== 'view') return;
    state = 'move'; hint.hidden = true;
    cloth.style.visibility = 'hidden';
    root.classList.remove('open');
    measure();
    await run(1100, function (t) { pose(1 - t); });
    spot.classList.remove('away');
    root.style.display = 'none';
    others(false);
    state = 'table';
    if (byKey) hit.focus({ preventScroll: true }); else document.activeElement.blur();
  }
  window.addEventListener('keydown', function (e) {
    if (!root || root.style.display !== 'block') return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    e.stopPropagation();
  }, true);
  window.addEventListener('resize', function () { if (state === 'view') { measure(); pose(1); } });
})();
