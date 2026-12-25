/* Диск затмения на столе: нажми на затмение, проведи по дракону от хвоста к голове, и загорятся стрелки и руны.
   Всё видит только тот, кто трогает диск. Подсказок нет нарочно: игроки должны догадаться сами. */
(function () {
  'use strict';
  var App = window.ElterionApp;
  if (!App || !App.map) return;
  var map = App.map, box = map.getContainer(), DIR = 'assets/disc/', NS = 'http://www.w3.org/2000/svg';

  var FADE = 5, HOLD = 1.2, WAIT = 20; // гаснет, горит целиком перед этим, ждёт брошенного дракона (секунды)
  var RINGS = 2.5;                     // сколько загораются стрелки и руны

  // Всё в точках картинки disc.webp, её левый верхний угол на карте — AT
  var AT = [-1469, 1174], W = 1433, H = 1380, TAU = 2 * Math.PI;
  // Где на диске лежит каждая картинка свечения: x, y, ширина, высота
  var BOX = { ecl: [432, 262, 607, 611], eclline: [432, 262, 607, 611], dragline: [453, 226, 816, 783], runes: [0, 0, 1433, 1379], stars: [0, 0, 1433, 1379] };
  // Сегменты дракона от хвоста к голове: место на диске, потом место в картинке seg.webp
  var SEG = [
    [457, 719, 167, 185, 0, 0, 134, 148],
    [519, 794, 127, 129, 134, 0, 102, 103],
    [544, 808, 131, 137, 236, 0, 105, 110],
    [575, 821, 138, 143, 341, 0, 110, 114],
    [615, 836, 141, 149, 451, 0, 113, 119],
    [665, 843, 141, 158, 564, 0, 113, 126],
    [720, 843, 162, 162, 677, 0, 130, 130],
    [780, 829, 184, 176, 807, 0, 147, 141],
    [850, 795, 206, 191, 0, 148, 165, 153],
    [925, 747, 206, 196, 165, 148, 165, 157],
    [986, 682, 205, 193, 330, 148, 164, 154],
    [1037, 591, 194, 194, 494, 148, 155, 155],
    [1070, 500, 176, 187, 649, 148, 141, 150],
    [1077, 409, 179, 194, 790, 148, 143, 155],
    [1066, 351, 199, 183, 933, 148, 159, 146],
    [936, 230, 326, 350, 0, 305, 261, 280]];
  var CENTER = [[528, 802], [582, 857], [609, 875], [645, 892], [686, 909], [736, 920], [796, 924], [870, 915], [954, 886], [1030, 836], [1091, 768], [1137, 681], [1156, 588], [1158, 500], [1158, 432], [1085, 340]];
  var PATH = CENTER.slice(0, 14).concat([[1160, 425], [1110, 350], [1030, 320]]);
  // Стрелки: верх, право, низ, лево. Угол на кольце рун и середина
  var ARROWS = [[4.91, 850, 115], [0.12, 1300, 655], [1.76, 715, 1085], [3.37, 265, 490]];
  var RING = [545, 0, 32, 516.5, 779, 601.5]; // круг, растянутый в эллипс кольца рун
  var N = SEG.length;

  // ---------- Слои ----------
  var bounds = L.latLngBounds(App.toLL(AT[0], AT[1] + H), App.toLL(AT[0] + W, AT[1]));
  var cv = document.createElement('canvas'), g = cv.getContext('2d'), off = document.createElement('canvas'), o = off.getContext('2d');
  cv.className = 'disc-glow';
  L.svgOverlay(cv, bounds, { pane: 'props' }).addTo(map);
  var spot = document.createElementNS(NS, 'svg');
  spot.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  spot.setAttribute('class', 'disc-spot');
  spot.innerHTML = '<ellipse class="disc-eclipse" cx="736" cy="567" rx="250" ry="252"/><polyline class="disc-dragon" points="' + PATH.join(' ') + '"/>';
  // Щелчок через слой Leaflet: после перетаскивания карты он не срабатывает
  L.svgOverlay(spot, bounds, { pane: 'props', interactive: true, bubblingMouseEvents: false }).addTo(map).on('click', function (e) {
    var p = at(e.originalEvent);
    if (inEclipse(p)) press();
  });

  // ---------- Картинки: грузятся, когда к диску прикоснулись ----------
  var pics = {}, wait = null;
  function load() {
    if (!wait) wait = Promise.all(['ecl', 'eclline', 'dragline', 'seg', 'runes', 'stars'].map(function (n) {
      return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { pics[n] = i; ok(); }; i.onerror = no; i.src = DIR + n + '.webp'; });
    })).then(function () { wait.done = true; wake(); }, function () { wait = null; });
    return wait;
  }

  // ---------- Состояние ----------
  var T = 0, S, ptr = null, last = null, running = false, prev = 0;
  function reset() { S = { ph: 'idle', ecl: -1, seg: [], n: 0, head: -1, ring: -1, out: -1, act: 0, he: 0, hd: 0 }; }
  reset();
  function clamp(x) { return Math.min(1, Math.max(0, x)); }
  function smooth(x) { x = clamp(x); return x * x * (3 - 2 * x); }
  function scale() { return map.latLngToContainerPoint(App.toLL(1000, 0)).x / 1000 - map.latLngToContainerPoint(App.toLL(0, 0)).x / 1000; }
  function at(e) {
    var a = map.latLngToContainerPoint(App.toLL(AT[0], AT[1])), r = box.getBoundingClientRect(), k = scale();
    return { x: (e.clientX - r.left - a.x) / k, y: (e.clientY - r.top - a.y) / k };
  }
  function inDisc(p) { return p.x > 0 && p.y > 0 && p.x < W && p.y < H; }
  function inEclipse(p) { return Math.pow((p.x - 736) / 250, 2) + Math.pow((p.y - 567) / 252, 2) < 1; }
  function segment(p) { // ближайший сегмент дракона или -1; на мелкой карте попасть проще
    var best = -1, r = Math.max(75, 26 / scale()), d = r * r;
    PATH.forEach(function (c, i) { var q = Math.pow(c[0] - p.x, 2) + Math.pow(c[1] - p.y, 2); if (q < d) { d = q; best = i; } });
    return Math.min(best, N - 1);
  }
  function busy() { return box.classList.contains('drawing') || document.documentElement.classList.contains('intro'); }

  function press() {
    if (S.ph !== 'idle' || busy()) return;
    S.ph = 'load';
    var w = load();
    w.then(function () {
      if (S.ph !== 'load') return;
      if (!w.done) { S.ph = 'idle'; return; }
      wake();
      S.ph = 'lit'; S.ecl = S.act = T;
      spot.classList.add('lit');
    });
  }
  function track(p) { // сегменты загораются только по порядку, даже если вести быстро
    if (S.ph === 'lit' && T - S.ecl > 0.3) {
      var a = last || p, n = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / 12));
      for (var j = 1; j <= n && S.ph === 'lit'; j++) {
        var i = segment({ x: a.x + (p.x - a.x) * j / n, y: a.y + (p.y - a.y) * j / n });
        if (i < S.n || i > S.n + 1) continue;
        while (S.n <= i) S.seg[S.n++] = T;
        S.act = T;
        if (S.n === N) { S.ph = 'full'; S.head = T; S.ring = T + 0.8; spot.classList.remove('lit'); }
      }
    }
    last = p;
  }

  // ---------- Указатель ----------
  function move(e) {
    if (!e.isPrimary || busy()) { ptr = last = null; return; }
    (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]).forEach(function (q) {
      var p = at(q);
      if (!inDisc(p)) { ptr = last = null; return; }
      ptr = p; track(p);
    });
    if (ptr) { load(); wake(); }
  }
  function leave() { ptr = last = null; }
  box.addEventListener('pointermove', move);
  box.addEventListener('pointerdown', function (e) { last = null; if (e.pointerType !== 'mouse') move(e); }, true);
  box.addEventListener('pointerleave', leave);
  ['pointerup', 'pointercancel'].forEach(function (n) { box.addEventListener(n, function (e) { if (e.pointerType !== 'mouse') leave(); }); });
  // Пока ведут по дракону, карта под пальцем не двигается
  ['pointerdown', 'mousedown', 'touchstart'].forEach(function (n) {
    spot.querySelector('.disc-dragon').addEventListener(n, function (e) {
      if (S.ph === 'lit' && !(e.touches && e.touches.length > 1)) e.stopPropagation();
    }, { passive: true });
  });

  // ---------- Рисование ----------
  function put(img, b, a) { // яркость больше единицы — вспышка
    for (; a > 0.004; a--) { g.globalAlpha = Math.min(1, a); g.drawImage(img, b[0], b[1], b[2], b[3]); }
  }
  function masked(img, b, a, style, m) { // картинка, открытая градиентом
    if (a <= 0.004) return;
    var q = off.width / W;
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-over';
    o.clearRect(0, 0, off.width, off.height);
    o.setTransform(q, 0, 0, q, 0, 0);
    o.drawImage(img, b[0], b[1], b[2], b[3]);
    o.globalCompositeOperation = 'destination-in';
    if (m) o.transform.apply(o, m);
    o.fillStyle = style;
    o.fillRect(-3000, -3000, 6000, 6000);
    put(off, [0, 0, W, H], a);
  }
  function flare(t, keep, peak, d) { // вспыхнуть и остаться гореть с яркостью keep
    if (App.calm.matches) peak = Math.max(keep, 0.4);
    return t < 0 ? 0 : t < 0.12 ? peak * t / 0.12 : keep + (peak - keep) * Math.exp(-(t - 0.12) / d);
  }
  function draw() {
    var px = Math.max(1, Math.min(W, Math.round(W * scale() * Math.min(2, window.devicePixelRatio || 1))));
    if (cv.width !== px) [cv, off].forEach(function (c) { c.width = px; c.height = Math.round(px * H / W); });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    if (!wait || !wait.done) return;
    g.setTransform(px / W, 0, 0, px / W, 0, 0);
    g.globalCompositeOperation = 'lighter';
    var fade = S.out < 0 ? 1 : 1 - smooth((T - S.out) / FADE);
    put(pics.eclline, BOX.eclline, S.he * 0.4);
    put(pics.dragline, BOX.dragline, S.hd * 0.4);

    if (S.ecl >= 0) { // вспыхивает солнце, потом свет заливает месяц
      var e = T - S.ecl, a = (flare(e, 0.85, 2, 0.35) + flare(e - 1.05, 0, 0.7, 0.35)) * fade;
      if (e > 2) put(pics.ecl, BOX.ecl, a);
      else {
        var c = o.createRadialGradient(828, 564, 0, 828, 564, 60 + smooth(e - 0.25) * 420);
        c.addColorStop(0, '#000'); c.addColorStop(0.8, '#000'); c.addColorStop(1, 'rgba(0,0,0,0)');
        masked(pics.ecl, BOX.ecl, a, c);
      }
    }

    S.seg.forEach(function (t, i) { // волна за курсором, на голове загорается весь дракон
      var s = SEG[i], l = flare(T - t, 0.22, 1.9, 0.5);
      if (S.head >= 0) l = Math.max(l, flare(T - S.head - (N - 1 - i) * 0.02, 0.85, 2, 0.45));
      for (l *= fade; l > 0.004; l--) { g.globalAlpha = Math.min(1, l); g.drawImage(pics.seg, s[4], s[5], s[6], s[7], s[0], s[1], s[2], s[3]); }
    });

    var r = T - S.ring;
    if (S.ring >= 0 && r >= 0) { // сначала стрелки, от них в обе стороны разбегаются руны
      ARROWS.forEach(function (w, i) {
        g.save(); g.beginPath(); g.rect(w[1] - 150, w[2] - 150, 300, 300); g.clip();
        put(pics.stars, BOX.stars, flare(r - i * 0.22, 0.9, 2, 0.45) * fade);
        g.restore();
      });
      var far = smooth((r - 1) / 1.3) * 1.05;
      if (r > 2.4 || !o.createConicGradient) put(pics.runes, BOX.runes, clamp(far) * 0.95 * fade);
      else if (r > 1) {
        var cone = o.createConicGradient(0, 0, 0);
        for (var i = 0; i <= 120; i++) {
          var an = i / 120 * TAU, d = Math.min.apply(null, ARROWS.map(function (w) { return Math.abs((an - w[0] + 3 * Math.PI) % TAU - Math.PI); }));
          cone.addColorStop(i / 120, 'rgba(0,0,0,' + clamp((far - d) / 0.2).toFixed(3) + ')');
        }
        masked(pics.runes, BOX.runes, 0.95 * fade, cone, RING);
      }
    }
  }

  // Другим загадкам: горит ли сейчас затмение целиком
  window.ElterionDisc = { burning: function () { return S.head >= 0 && T > S.head && (S.ph === 'full' || S.ph === 'out' && T - S.out < 3); } };

  // ---------- Время: кадры идут, только пока диск светится ----------
  function step(dt) {
    T += dt;
    var idle = S.ph === 'idle', he = ptr && idle && inEclipse(ptr) ? 1 : 0;
    var hd = ptr && !he && (idle || S.ph === 'lit' && !S.n) && segment(ptr) >= 0 ? 1 : 0;
    S.he += (he - S.he) * Math.min(1, dt * 7);
    S.hd += (hd - S.hd) * Math.min(1, dt * 7);
    if (S.ph === 'full' && T > S.ring + RINGS + (App.longEclipse ? 25 : HOLD) || S.ph === 'lit' && T - S.act > WAIT) { S.ph = 'out'; S.out = T; spot.classList.remove('lit'); }
    if (S.ph === 'out' && T - S.out >= FADE) reset();
    draw();
    return S.ecl >= 0 || he || hd || S.he > 0.01 || S.hd > 0.01;
  }
  function wake() {
    if (running || !wait || !wait.done) return;
    running = true; prev = performance.now();
    requestAnimationFrame(frame);
  }
  function frame(now) {
    var dt = Math.max(0, (now - prev) / 1000);
    prev = now;
    // Вкладку прятали: время прошло, большой скачок допустим только для угасания
    running = step(S.ph === 'lit' || S.ph === 'out' ? Math.min(dt, 30) : Math.min(dt, 0.1));
    if (running) requestAnimationFrame(frame); else { S.he = S.hd = 0; draw(); }
  }
})();
