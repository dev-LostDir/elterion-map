/* Книга алхимика: лежит на столе над картой, по нажатию поднимается и раскрывается. Листается за уголок, мелкий текст читается лупой. */
(function () {
  'use strict';
  var App = window.ElterionApp;
  if (!App || !App.map) return;
  var map = App.map, DIR = 'assets/book/';

  // Развороты: 0 — книга закрыта, дальше пары страниц. Чтобы добавить страницы, допиши их парами.
  var LEFT = [null, 'end', 'p2', 'p4', 'p6'];
  var RIGHT = ['cover', 'p1', 'p3', 'p5', 'end'];
  var LAST = LEFT.length - 1;
  var ALT = { end: 'Форзац со знаком луны', p1: 'Предисловие автора', p2: 'Раздел I, компоненты 1–30', p3: 'Раздел I, компоненты 31–45',
    p4: 'Раздел II, зельеварение', p5: 'Раздел III, алхимические изделия', p6: 'Заключение' };

  // ---------- Книга на столе ----------
  var SPOT = [3000, -780], ANGLE = 9.17;   // середина книги на карте и наклон
  var PIC = [765, 1008], PIVOT = [434, 471]; // размер картинки closed.webp на карте и точка поворота в ней
  var spot = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  spot.setAttribute('viewBox', '0 0 1400 1400');
  spot.setAttribute('class', 'book-spot');
  spot.innerHTML = '<g transform="rotate(' + ANGLE + ' 700 700)"><image href="' + DIR + 'closed.webp" x="' + (700 - PIVOT[0]) + '" y="' + (700 - PIVOT[1]) +
    '" width="' + PIC[0] + '" height="' + PIC[1] + '"/><path class="book-hit" tabindex="0" role="button" aria-label="Открыть книгу алхимика" d="M368 278H993V1084H368Z"/></g>';
  var layer = L.svgOverlay(spot, L.latLngBounds(App.toLL(SPOT[0] - 700, SPOT[1] + 700), App.toLL(SPOT[0] + 700, SPOT[1] - 700)),
    { pane: 'props', interactive: true, bubblingMouseEvents: false }).addTo(map);
  var hit = spot.querySelector('.book-hit');
  var byKey = false; // открыли клавишей: после закрытия вернуть фокус на книгу
  layer.on('click', function () { byKey = false; open(); });
  hit.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); byKey = true; open(); } });
  hit.addEventListener('pointerenter', function () { load(['cover', 'end', 'p1']); });

  // ---------- Картинки: грузятся, только когда книгу трогают ----------
  var pics = {};
  function load(names) {
    return Promise.all(names.filter(Boolean).map(function (n) {
      if (!pics[n]) {
        var i = new Image(), p = { ok: false };
        i.src = DIR + n + '.webp';
        p.wait = i.decode().then(function () { p.ok = true; p.img = i; }, function () { delete pics[n]; });
        pics[n] = p;
      }
      return pics[n].wait;
    }));
  }
  function loaded(names) { return names.every(function (n) { return !n || (pics[n] && pics[n].ok); }); }
  function url(n) { return 'url(' + DIR + n + '.webp)'; }

  // ---------- Окно ----------
  var root, stage, dim, flyer, wrap, book, lens, prev, next, shut, hint;
  var W, H, w, h, cy, one, land;
  var at = 0, side = 1, mark = [1, 1], shift = 0, turn = null, busy = false, opened = false, peek = false, hinted = false;

  function build() {
    root = document.createElement('div');
    root.id = 'book';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Книга алхимика');
    root.innerHTML = '<div class="dim"></div><div class="flyer"></div><div class="pages"></div><div class="lens"></div><p class="hint" hidden></p>' +
      '<button class="prev" aria-label="Предыдущая страница">‹</button><button class="next" aria-label="Следующая страница">›</button><button class="shut" aria-label="Закрыть книгу">✕</button>' +
      '<div class="say" aria-live="polite"></div>';
    document.body.appendChild(root);
    var q = function (s) { return root.querySelector(s); };
    dim = q('.dim'); flyer = q('.flyer'); book = q('.pages'); lens = q('.lens'); prev = q('.prev'); next = q('.next'); shut = q('.shut'); hint = q('.hint');
    flyer.style.backgroundImage = url('closed');
    prev.onclick = function () { go(-1); };
    next.onclick = function () { go(1); };
    shut.onclick = close;
    root.addEventListener('pointerdown', down);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    root.addEventListener('pointerleave', function () { if (!grab) { noLens(); unpeek(); } });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function measure() {
    W = root.clientWidth; H = root.clientHeight;
    one = W < H * 0.95; // узкий экран: по одной странице
    cy = one ? (H - 56) / 2 : H / 2;
    h = one ? Math.min((H - 56) * 0.94, W * 0.95 / 0.68) : Math.min(H * 0.93, W * 0.45 / 0.68);
    w = h * 0.68;
    book.style.cssText = 'width:' + 2 * w + 'px;height:' + h + 'px;left:' + (W / 2 - w) + 'px;top:' + (cy - h / 2) + 'px';
    // Где книга лежит сейчас на экране и куда ей лететь
    var r = map.getContainer().getBoundingClientRect(), a = map.latLngToContainerPoint(App.toLL(SPOT[0], SPOT[1]));
    var k = map.latLngToContainerPoint(App.toLL(SPOT[0] + 1000, SPOT[1])).x - a.x;
    k /= 1000;
    var pw = PIC[0] * k, ph = PIC[1] * k, sx = w * 1.02 / (0.761 * pw), sy = h * 1.02 / (0.777 * ph);
    var big = Math.max(sx, sy, 1); // рисуем сразу крупно, чтобы в полёте не мылилось
    land = { x: a.x + r.left, y: a.y + r.top, sx: sx, sy: sy, big: big, dx: W / 2 - (a.x + r.left) - 0.002 * pw * sx, dy: cy - (a.y + r.top) + 0.0295 * ph * sy };
    flyer.style.width = pw * big + 'px'; flyer.style.height = ph * big + 'px';
    flyer.style.left = land.x - 0.5676 * pw * big + 'px'; flyer.style.top = land.y - 0.467 * ph * big + 'px';
  }
  function fly(q) { // 0 — на столе, 1 — перед глазами
    var up = -Math.sin(Math.PI * q) * H * 0.05;
    flyer.style.transform = 'translate(' + land.dx * q + 'px,' + (land.dy * q + up) + 'px) rotate(' + ANGLE * (1 - q) + 'deg) scale(' +
      (1 + (land.sx - 1) * q) / land.big + ',' + (1 + (land.sy - 1) * q) / land.big + ')';
    dim.style.opacity = q;
  }

  // ---------- Разворот ----------
  function el(cls, parent, pic) {
    var e = document.createElement('div');
    e.className = cls;
    if (pic) e.style.backgroundImage = url(pic);
    parent.appendChild(e);
    return e;
  }
  function edges(n, d) { // видимая толщина стопки страниц
    var r = [];
    for (var i = 1; i <= n; i++) r.push(d * i * 1.4 + 'px 0 0 ' + (i % 2 ? '#cdb488' : '#7d6340'));
    return r.join(',') || 'none';
  }
  function under(l, r, nl, nr) {
    book.textContent = '';
    if (nl) el('side board left', book);
    el('side board right', book);
    if (l) el('side page left', book, l).style.boxShadow = edges(nl, -1);
    if (r === 'cover') el('side front right', book, r);
    else if (r) el('side page right', book, r).style.boxShadow = edges(LAST - nr, 1);
  }
  function home(s, sd) { return !s ? -w / 2 : one ? (sd ? -w / 2 : w / 2) : 0; }
  function place(x) { shift = x; book.style.transform = 'translateX(' + x + 'px)'; }
  function still() {
    turn = null; peek = false;
    under(LEFT[at], RIGHT[at], at, at);
    place(home(at, side));
    buttons();
  }
  function atEnd() { return at === LAST && (!one || !side); }
  function atStart() { return at <= 1 && (!one || side === 1); }
  function buttons() {
    root.classList.toggle('open', opened);
    prev.disabled = atStart(); next.disabled = atEnd();
    if (!opened) return;
    var t = (one ? [side ? RIGHT[at] : LEFT[at]] : [LEFT[at], RIGHT[at]]).map(function (n) { return ALT[n]; }).join('. ');
    var say = root.querySelector('.say');
    if (say.textContent !== t) say.textContent = t;
  }

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(2 - 2 * t, 2) / 2; }
  function run(ms, fn) {
    if (App.calm && App.calm.matches) ms = 1;
    return new Promise(function (done) {
      var a = performance.now();
      (function frame() {
        var t = clamp((performance.now() - a) / ms, 0, 1);
        fn(t);
        if (t < 1) requestAnimationFrame(frame); else done();
      })();
    });
  }

  // Обложка: твёрдая, вращается вокруг корешка. s — разворот, на котором книга открыта.
  function cover(s) {
    under(null, RIGHT[s], 0, s);
    var leaf = el('leaf', book), a = el('face', leaf, 'cover'), b = el('face back', leaf), p = el('inner', b, LEFT[s]);
    var sa = el('shade', a), sb = el('shade', p);
    return function (t) {
      leaf.style.transform = 'translateZ(1px) rotateY(' + -180 * t + 'deg)';
      sa.style.opacity = 0.5 * Math.sin(Math.PI * Math.min(t, 0.5));
      sb.style.opacity = 0.5 * Math.sin(Math.PI * Math.max(t, 0.5));
    };
  }

  // Лист между разворотами s и s+1, загибается за уголок.
  function begin(s, top) {
    under(LEFT[s], RIGHT[s + 1], s, s + 1);
    turn = { s: s, top: top, front: el('fold', book, RIGHT[s]), back: el('fold', book, LEFT[s + 1]), cast: el('fold cast', book), t: 0 };
    turn.shade = el('shade', turn.back);
  }
  function path(t) { // путь уголка, когда листают кнопкой
    var lift = Math.sin(Math.PI * t) * h * 0.16;
    return [w * (1 - 2 * t), turn.top ? lift : h - lift];
  }
  // Уголок оказался в точке (x, y) от верха корешка: сгиб идёт посередине между ним и прежним местом.
  function fold(x, y) {
    var c = turn.top ? 0 : h;
    [[c, w], [h - c, Math.hypot(w, h)]].forEach(function (r) { // бумага не тянется
      var dy = y - r[0], l = Math.hypot(x, dy);
      if (l > r[1]) { x *= r[1] / l; y = r[0] + dy * r[1] / l; }
    });
    turn.t = clamp((w - x) / (2 * w), 0, 1);
    turn.at = [x, y];
    var d = Math.hypot(w - x, c - y), on = d >= 1;
    turn.back.style.visibility = turn.cast.style.visibility = on ? 'visible' : 'hidden';
    if (!on) { turn.front.style.clipPath = 'none'; return; }
    var nx = (w - x) / d, ny = (c - y) / d, mx = (w + x) / 2, my = (c + y) / 2;
    function dist(p) { return (p[0] - mx) * nx + (p[1] - my) * ny; }
    function flip(p) { var k = 2 * dist(p); return [p[0] - k * nx, p[1] - k * ny]; }
    function cut(sign) {
      var b = [[0, 0], [w, 0], [w, h], [0, h]], out = [];
      b.forEach(function (p, i) {
        var q = b[(i + 1) % 4], u = sign * dist(p), v = sign * dist(q);
        if (u >= 0) out.push(p);
        if (u * v < 0) out.push([p[0] + (q[0] - p[0]) * u / (u - v), p[1] + (q[1] - p[1]) * u / (u - v)]);
      });
      return out;
    }
    function poly(a) { return a.length < 3 ? 'polygon(0 0,0 0,0 0)' : 'polygon(' + a.map(function (p) { return p[0].toFixed(2) + 'px ' + p[1].toFixed(2) + 'px'; }) + ')'; }
    var off = cut(1), o = flip([w, 0]), a = flip([w - 1, 0]), b = flip([w, 1]);
    turn.front.style.clipPath = poly(cut(-1));
    turn.back.style.clipPath = poly(off.map(function (p) { return [w - p[0], p[1]]; }));
    turn.back.style.transform = 'matrix(' + [a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]] + ')';
    // Тень вдоль сгиба: где она начинается на градиенте
    function from(gx, px) { return (Math.abs(w * gx) + Math.abs(h * ny)) / 2 + (px - w / 2) * gx + (my - h / 2) * ny; }
    function deg(gx) { return Math.atan2(gx, -ny) * 180 / Math.PI; }
    var p = from(-nx, w - mx), q = from(nx, mx);
    turn.shade.style.background = 'linear-gradient(' + deg(-nx) + 'deg,#0000 ' + p + 'px,#1c0f0677 ' + p + 'px,#1c0f0611 ' + (p + w * 0.07) + 'px,#fff3 ' + (p + w * 0.11) + 'px,#0000 ' + (p + w * 0.2) + 'px)';
    turn.cast.style.clipPath = poly(off);
    turn.cast.style.background = 'linear-gradient(' + deg(nx) + 'deg,#0000 ' + q + 'px,#120a0599 ' + q + 'px,#0000 ' + (q + w * 0.16) + 'px)';
    turn.cast.style.opacity = Math.min(1, d / w * 2) * Math.min(1, (x + w) / w * 2 + 0.05);
  }

  // Дотянуть лист до конца (ahead) или вернуть назад. dragged — лист ведут рукой.
  async function settle(ahead, dragged) {
    var s = ahead ? turn.s + 1 : turn.s, sd = one && ahead ? 0 : 1, x0 = shift, x1 = home(s, sd);
    var p0 = turn.at, e = [ahead ? -w : w, turn.top ? 0 : h], t0 = turn.t;
    await run(850 * (0.35 + 0.65 * Math.abs((ahead ? 1 : 0) - t0)), function (t) {
      var q = ease(t);
      if (dragged) fold(p0[0] + (e[0] - p0[0]) * q, p0[1] + (e[1] - p0[1]) * q);
      else fold.apply(null, path(t0 + ((ahead ? 1 : 0) - t0) * q));
      place(x0 + (x1 - x0) * q);
    });
    at = s; side = sd; still();
    load([RIGHT[at + 1], LEFT[at + 2]]);
  }

  async function go(d, top) {
    if (busy || !opened || (d > 0 ? atEnd() : atStart())) return;
    noLens(); unpeek();
    busy = true;
    if (one && (d > 0 ? !side : side)) { // та же пара страниц, просто соседняя
      var a = shift, b = home(at, 1 - side);
      await run(380, function (t) { place(a + (b - a) * ease(t)); });
      side = 1 - side; still();
    } else {
      var s = d > 0 ? at : at - 1;
      await load([RIGHT[s], LEFT[s + 1], RIGHT[s + 1]]);
      begin(s, top);
      fold.apply(null, path(d > 0 ? 0 : 1));
      await settle(d > 0, false);
    }
    busy = false;
  }

  // ---------- Открыть и закрыть ----------
  function others(off) {
    Array.prototype.forEach.call(document.body.children, function (e) { if (e !== root && e.tagName !== 'SCRIPT') e.inert = off; });
  }
  async function open() {
    if (busy || opened) return;
    busy = true;
    if (!root) build();
    root.style.display = 'block';
    others(true);
    root.tabIndex = -1; root.focus();
    measure(); fly(0);
    var s = mark[0], pics0 = load(['closed', 'cover', LEFT[s], RIGHT[s]]);
    book.style.visibility = 'hidden';
    await load(['closed']);
    flyer.style.opacity = 1;
    spot.classList.add('away');
    await run(900, function (t) { fly(ease(t)); });
    await pics0;
    var draw = cover(s);
    draw(0); place(-w / 2);
    book.style.visibility = '';
    var x1 = home(s, mark[1]);
    var fade = run(260, function (t) { flyer.style.opacity = 1 - t; });
    await run(1100, function (t) { var q = ease(t); draw(q); place(-w / 2 + (x1 + w / 2) * q); });
    await fade;
    at = s; side = mark[1]; opened = true; busy = false;
    still();
    shut.focus({ preventScroll: true });
    load(LEFT.concat(RIGHT));
    if (!hinted) {
      hinted = true;
      hint.textContent = window.matchMedia('(hover: none)').matches ? 'Задержи палец на странице, и появится лупа. Листай движением в сторону.' : 'Веди мышью по странице: лупа увеличит текст. Листай, потянув за уголок.';
      hint.hidden = false;
      setTimeout(function () { hint.hidden = true; }, 7000);
    }
  }
  async function close() {
    if (busy || !opened) return;
    noLens(); unpeek();
    busy = true; opened = false; hint.hidden = true;
    mark = [at, side];
    buttons();
    var draw = cover(at), x0 = shift;
    draw(1);
    await run(850, function (t) { var q = ease(t); draw(1 - q); place(x0 + (-w / 2 - x0) * q); });
    await run(140, function (t) { flyer.style.opacity = t; });
    book.style.visibility = 'hidden';
    await run(800, function (t) { fly(1 - ease(t)); });
    spot.classList.remove('away');
    root.style.display = 'none';
    others(false);
    at = 0; busy = false;
    if (byKey) hit.focus({ preventScroll: true }); else document.activeElement.blur();
  }

  window.addEventListener('keydown', function (e) {
    if (!opened && !(busy && root && root.style.display === 'block')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  window.addEventListener('resize', function () {
    if (!opened) return;
    grab = null; noLens();
    if (busy && !turn) return;
    measure(); fly(1);
    if (!busy) still();
  });

  // ---------- Лупа ----------
  function noLens() { if (lens) lens.style.display = 'none'; }
  function showLens(p, finger) {
    if (!p.on || p.pic === 'end' || !p.pic) return noLens();
    var m = Math.max(2.1, 1300 / h), u = p.x < 0 ? p.x + w : p.x, size = Math.min(290, W * 0.66), r = size / 2 - 7;
    var ly = finger ? Math.max(size / 2 + 4, p.sy - size * 0.72) : p.sy; // над пальцем, чтобы рука не закрывала
    lens.style.cssText = 'display:block;width:' + size + 'px;height:' + size + 'px;left:' + (finger ? clamp(p.sx, size / 2, W - size / 2) : p.sx) + 'px;top:' + ly + 'px;background-image:' + url(p.pic) +
      ';background-size:' + w * m + 'px ' + h * m + 'px;background-position:' + (r - u * m) + 'px ' + (r - p.y * m) + 'px';
  }

  // ---------- Мышь и палец ----------
  var grab = null;
  function where(e) { // x от корешка, y от верха страницы
    var r = root.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, x = sx - (W / 2 + shift), y = sy - (cy - h / 2);
    return { sx: sx, sy: sy, x: x, y: y, on: y >= 0 && y <= h && Math.abs(x) <= w, pic: x < 0 ? LEFT[at] : RIGHT[at] };
  }
  function can(d) { return d > 0 ? at < LAST : at > 1; }
  function ready(d) { var s = d > 0 ? at : at - 1; return loaded([RIGHT[s], LEFT[s + 1], RIGHT[s + 1]]); }
  function unpeek() { if (peek && !busy) still(); root.style.cursor = ''; }
  function down(e) {
    if (!opened || busy || grab || e.button || e.target.closest('button')) return;
    unpeek();
    grab = where(e);
    grab.id = e.pointerId; grab.touch = e.pointerType !== 'mouse';
    root.setPointerCapture(e.pointerId);
    if (grab.touch && grab.on) grab.timer = setTimeout(function () { if (grab && !grab.moved) { grab.lens = true; showLens(grab, true); } }, 280);
  }
  function move(e) {
    if (!opened || (grab && grab.id !== e.pointerId)) return;
    var p = where(e);
    if (!grab) {
      if (busy || e.pointerType !== 'mouse') return;
      if (e.target.closest('button')) { noLens(); unpeek(); return; }
      // Край страницы свободен от лупы: там листают, а уголок сам приподнимается
      var d = p.x > 0 ? 1 : -1, edge = p.on && Math.abs(p.x) > w * 0.9 && can(d);
      var corner = edge && (p.y < h * 0.14 || p.y > h * 0.86) && ready(d) ? (p.y < h / 2 ? 'top' : 'low') + d : false;
      if (corner !== peek) {
        unpeek();
        if (corner) {
          begin(d > 0 ? at : at - 1, p.y < h / 2);
          var lift = h * 0.05;
          fold(d * w * 0.9, turn.top ? lift : h - lift);
          peek = corner;
        }
      }
      root.style.cursor = edge ? 'pointer' : '';
      if (edge) noLens(); else showLens(p, false);
      return;
    }
    if (grab.lens) { showLens(p, true); return; }
    var dx = p.sx - grab.sx, dy = p.sy - grab.sy;
    if (!grab.moved) {
      if (Math.hypot(dx, dy) < 7) return;
      grab.moved = true;
      clearTimeout(grab.timer);
      noLens();
      var dir = dx < 0 ? 1 : -1;
      if (!grab.on) return;
      if (one && (dir > 0 ? !side : side)) grab.slide = dir;
      else if ((dir > 0) === (grab.x > 0) && can(dir) && ready(dir)) { busy = true; grab.turn = dir; begin(dir > 0 ? at : at - 1, grab.y < h / 2); }
    }
    if (grab.turn) fold(grab.turn > 0 ? Math.min(w, w + dx) : Math.max(-w, -w + dx), (turn.top ? 0 : h) + dy);
  }
  async function up(e) {
    if (!grab || grab.id !== e.pointerId) return;
    var g = grab, cancel = e.type === 'pointercancel';
    grab = null;
    clearTimeout(g.timer);
    if (g.lens) { noLens(); return; }
    if (g.turn) {
      await settle(cancel ? g.turn < 0 : g.turn > 0 ? turn.t > 0.2 : turn.t > 0.8, true);
      busy = false;
      return;
    }
    if (cancel) return;
    if (g.slide) { go(g.slide); return; }
    if (g.moved) return;
    if (!g.on) { close(); return; } // нажатие мимо книги
    if (Math.abs(g.x) > w * 0.9) go(g.x > 0 ? 1 : -1, g.y < h / 2);
  }
})();
