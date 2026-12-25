/* Книги на столе: алхимика над картой и легенд под ней. По нажатию книга поднимается и раскрывается. Листается за уголок, мелкий текст читается лупой. */
(function () {
  'use strict';
  var App = window.ElterionApp;
  if (!App || !App.map) return;
  var map = App.map;
  var glass = false; // лупа выключена, пока её не включат кнопкой: одна настройка на обе книги, до обновления страницы

  // Развороты: 0 — книга закрыта, дальше пары страниц. Чтобы добавить страницы, допиши их парами в left и right.
  // spot — середина книги на карте, angle — наклон, pic и pivot — размер closed.webp на карте и точка поворота в ней, ratio — ширина страницы к высоте.
  bookOn({
    dir: 'assets/book/', name: 'Книга алхимика', open: 'Открыть книгу алхимика',
    spot: [3000, -780], angle: 9.17, pic: [765, 1008], pivot: [434, 471], hit: 'M368 278H993V1084H368Z', ratio: 0.68,
    strap: true, // ремешок: strap.webp поверх bare.webp, соскальзывает перед раскрытием
    left: [null, 'end', 'p2', 'p4', 'p6'], right: ['cover', 'p1', 'p3', 'p5', 'end'],
    alt: { end: 'Форзац со знаком луны', p1: 'Предисловие автора', p2: 'Раздел I, компоненты 1–30', p3: 'Раздел I, компоненты 31–45',
      p4: 'Раздел II, зельеварение', p5: 'Раздел III, алхимические изделия', p6: 'Заключение' }
  });
  bookOn({
    dir: 'assets/legends/', name: 'Книга легенд', open: 'Открыть книгу легенд', look: 'red',
    spot: [1560, 3860], angle: -11.46, pic: [740, 976], pivot: [420, 456], hit: 'M379 292H984V1072H379Z', ratio: 0.735,
    over: ['candle', 1034, 948, 90, 150], // край подсвечника, который стоит поверх книги
    left: [null, 'p1', 'p3', 'p5', 'p7'], right: ['cover', 'p2', 'p4', 'p6', 'p8'],
    live: { p1: '1', p3: '3', p3b: '3b', p5: '5', p7: '7' }, // страницы, которые оживают по нажатию (js/alive.js); p3b открывается ударом меча на p3
    more: { p5: ['d5'] }, // кольца, которые вращаются за совой
    alt: { p1: 'Великая Мать Оре', p2: 'Легенда о Великой Матери Оре', p3: 'Хакунэ Сэйдзин', p3b: 'Хакунэ Сэйдзин рассекает землю', p4: 'Легенда о Хакунэ Сэйдзине',
      p5: 'Ильварра, Дух Зимы', p6: 'Предание о Духе Зимы', p7: 'Драгорн, Разрушитель Гор', p8: 'Легенда о Драгорне, Разрушителе Гор' }
  });

  function bookOn(cfg) {
  var DIR = cfg.dir, LEFT = cfg.left, RIGHT = cfg.right, LAST = LEFT.length - 1, ALT = cfg.alt, RATIO = cfg.ratio;
  var FIRST = LEFT[1] === 'end' ? 1 : 0, FINAL = RIGHT[LAST] === 'end' ? 0 : 1; // с какой половины начинать и какой заканчивать на узком экране
  var SPOT = cfg.spot, ANGLE = cfg.angle, PIC = cfg.pic, PIVOT = cfg.pivot;

  // ---------- Книга на столе ----------
  var spot = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  spot.setAttribute('viewBox', '0 0 1400 1400');
  spot.setAttribute('class', 'book-spot');
  spot.innerHTML = '<g transform="rotate(' + ANGLE + ' 700 700)"><image href="' + DIR + 'closed.webp" x="' + (700 - PIVOT[0]) + '" y="' + (700 - PIVOT[1]) +
    '" width="' + PIC[0] + '" height="' + PIC[1] + '"/><path class="book-hit" tabindex="0" role="button" aria-label="' + cfg.open + '" d="' + cfg.hit + '"/></g>' +
    (cfg.over ? '<image class="over" href="' + DIR + cfg.over[0] + '.webp" x="' + cfg.over[1] + '" y="' + cfg.over[2] + '" width="' + cfg.over[3] + '" height="' + cfg.over[4] + '"/>' : '');
  var layer = L.svgOverlay(spot, L.latLngBounds(App.toLL(SPOT[0] - 700, SPOT[1] + 700), App.toLL(SPOT[0] + 700, SPOT[1] - 700)),
    { pane: 'props', interactive: true, bubblingMouseEvents: false }).addTo(map);
  var hit = spot.querySelector('.book-hit');
  var byKey = false; // открыли клавишей: после закрытия вернуть фокус на книгу
  layer.on('click', function () { byKey = false; open(); });
  hit.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); byKey = true; open(); } });
  hit.addEventListener('pointerenter', function () { load(['cover', LEFT[1], RIGHT[1]]); });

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
  var BODY = cfg.strap ? 'bare' : 'closed'; // книга в полёте
  var root, stage, dim, flyer, wrap, book, lens, prev, next, shut, hint, glassy;
  var W, H, w, h, cy, one, land;
  var at = 0, side = 1, mark = [1, FIRST], shift = 0, turn = null, busy = false, opened = false, peek = false, hinted = false;

  function build() {
    root = document.createElement('div');
    root.className = 'book-box' + (cfg.look ? ' ' + cfg.look : '');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', cfg.name);
    root.innerHTML = '<div class="dim"></div><div class="flyer"><i></i></div><div class="pages"></div><div class="lens"><canvas hidden></canvas></div><p class="hint" hidden></p>' +
      '<button class="prev" aria-label="Предыдущая страница">‹</button><button class="next" aria-label="Следующая страница">›</button><button class="shut" aria-label="Закрыть книгу">✕</button>' +
      '<button class="glass"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/><path class="no" d="M4 20.5L20.5 4"/></svg></button>' +
      '<div class="say" aria-live="polite"></div>';
    document.body.appendChild(root);
    var q = function (s) { return root.querySelector(s); };
    dim = q('.dim'); flyer = q('.flyer'); book = q('.pages'); lens = q('.lens'); prev = q('.prev'); next = q('.next'); shut = q('.shut'); hint = q('.hint');
    flyer.style.backgroundImage = url(BODY);
    if (cfg.strap) flyer.firstChild.style.backgroundImage = url('strap');
    prev.onclick = function () { go(-1); };
    next.onclick = function () { go(1); };
    shut.onclick = close;
    glassy = q('.glass');
    glassy.onclick = function () { glass = !glass; if (!glass) noLens(); showGlass(); };
    root.addEventListener('pointerdown', down);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    root.addEventListener('pointerleave', function () { if (!grab) { noLens(); unpeek(); if (live) live.hover = false; } });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function showGlass() {
    glassy.setAttribute('aria-pressed', glass);
    glassy.setAttribute('aria-label', 'Лупа');
    glassy.title = glass ? 'Выключить лупу' : 'Включить лупу';
  }

  function measure() {
    W = root.clientWidth; H = root.clientHeight;
    one = W < H * 0.95; // узкий экран: по одной странице
    cy = one ? (H - 56) / 2 : H / 2;
    h = one ? Math.min((H - 56) * 0.94, W * 0.95 / RATIO) : Math.min(H * 0.93, W * 0.45 / RATIO);
    w = h * RATIO;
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

  function strap(q) { // 0 — застёгнут, 1 — соскользнул вниз
    var i = flyer.firstChild;
    i.style.transform = 'translateY(' + 62 * q + '%) rotate(' + 7 * q + 'deg)';
    i.style.opacity = Math.min(1, (1 - q) * 2.5);
  }

  // ---------- Разворот ----------
  function el(cls, parent, pic) {
    var e = document.createElement('div');
    e.className = cls;
    if (pic) e.style.backgroundImage = url(pic);
    parent.appendChild(e);
    if (pic && live && live.page === pic) e.appendChild(live.canvas);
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
    if (live) live.turnTo(LEFT[at]);
    under(LEFT[at], RIGHT[at], at, at);
    place(home(at, side));
    buttons();
  }
  function atEnd() { return at === LAST && (!one || side === FINAL); }
  function atStart() { return at <= 1 && (!one || side === FIRST); }
  function buttons() {
    root.classList.toggle('open', opened);
    prev.disabled = atStart(); next.disabled = atEnd();
    if (!opened) return;
    var t = (one ? [side ? RIGHT[at] : LEFT[at]] : [LEFT[at], RIGHT[at]]).map(function (n) { return ALT[live && live.page === n && live.cut >= 0 ? 'p3b' : n]; }).join('. ');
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
    App.sound('page' + (1 + Math.floor(Math.random() * 3)), { g: dragged ? 0.7 : 1 });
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
      side = 1 - side; if (live) live.turnTo(null); still();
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
    showGlass(); measure(); fly(0);
    var s = mark[0], pics0 = load(['cover', LEFT[s], RIGHT[s]]);
    book.style.visibility = 'hidden';
    await load([BODY, cfg.strap && 'strap']);
    strap(0);
    flyer.style.opacity = 1;
    spot.classList.add('away');
    await run(900, function (t) { fly(ease(t)); });
    if (cfg.strap) await run(480, function (t) { strap(t * t); });
    await pics0;
    var draw = cover(s);
    draw(0); place(-w / 2);
    App.sound('open');
    book.style.visibility = '';
    var x1 = home(s, mark[1]);
    var fade = run(260, function (t) { flyer.style.opacity = 1 - t; });
    await run(1100, function (t) { var q = ease(t); draw(q); place(-w / 2 + (x1 + w / 2) * q); });
    await fade;
    at = s; side = mark[1]; opened = true; busy = false;
    still();
    shut.focus({ preventScroll: true });
    load(LEFT.concat(RIGHT)).then(function () { if (cfg.live && !live) live = alive(); });
    if (live) live.wake();
    if (!hinted) {
      hinted = true;
      var touch = window.matchMedia('(hover: none)').matches;
      hint.textContent = !glass ? (touch ? 'Листай движением в сторону.' : 'Листай, потянув за уголок.') + ' Лупу для мелкого текста включает круглая кнопка вверху справа.' : touch ? 'Задержи палец на странице, и появится лупа. Листай движением в сторону.' : 'Веди мышью по странице: лупа увеличит текст. Листай, потянув за уголок.';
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
    App.sound('close', { wait: 0.66 });
    await run(850, function (t) { var q = ease(t); draw(1 - q); place(x0 + (-w / 2 - x0) * q); });
    await run(140, function (t) { flyer.style.opacity = t; });
    book.style.visibility = 'hidden';
    if (cfg.strap) await run(380, function (t) { strap((1 - t) * (1 - t)); });
    await run(800, function (t) { fly(1 - ease(t)); });
    spot.classList.remove('away');
    root.style.display = 'none';
    others(false);
    at = 0; busy = false;
    if (live) live.turnTo(null);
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
    if (live) live.size();
    if (!busy) still();
  });

  // ---------- Ожившие рисунки ----------
  // Один холст на книгу. Он лежит поверх левой страницы и вместе с ней перелистывается; пока ничего не происходит, холст скрыт.
  var live = null, zoom = null; // zoom — что сейчас под лупой, в точках страницы 1176×1600
  function alive() {
    var c = document.createElement('canvas'), files = {}, names = Object.keys(cfg.live), ok = false, going = false, last = 0;
    c.className = 'alive'; c.hidden = true; c.width = c.height = 1;
    names.forEach(function (n) { files[n] = [n, 'a' + cfg.live[n], 'b' + cfg.live[n], 'c' + cfg.live[n]].concat((cfg.more || {})[n] || []).map(function (f) { return DIR + f + '.webp'; }); });
    var engine = window.Alive && window.Alive(c, files, names), glassC = lens.querySelector('canvas'), ink = glassC.getContext('2d');
    var s = { canvas: c, page: null, hover: false, awake: false, t: 0, on: 0, mist: 0, cut: -1, spin: 0 };
    s.size = function () {
      var k = Math.min(window.devicePixelRatio || 1, 1600 / h);
      c.width = Math.round(w * k); c.height = Math.round(h * k);
    };
    s.turnTo = function (page) { // другая страница снова обычная
      if (page === s.page) return;
      s.page = page; s.awake = false; s.on = s.mist = s.spin = 0; s.cut = -1; c.hidden = true;
    };
    s.wake = function () { if (!going && ok) { going = true; last = performance.now(); requestAnimationFrame(frame); } };
    s.can = function (p) { // что будет, если нажать здесь
      if (!ok || engine.lost() || !p.on || p.x > 0 || p.pic !== s.page || !cfg.live[s.page]) return '';
      var x = (p.x + w) / w * 1176, y = p.y / h * 1600;
      if (x < 40 || x > 1136 || y < 150 || y > 1320) return '';
      if (!s.awake) return 'wake';
      return s.page === 'p3' && s.cut < 0 && x > 525 && x < 652 && y > 700 && y < 1265 ? 'cut' : 'none';
    };
    s.press = function (p) {
      var what = s.can(p);
      if (what === 'wake') s.awake = true;
      if (what === 'cut') { s.cut = 0; buttons(); }
    };
    function frame(now) {
      if (root.style.display !== 'block' || engine.lost()) { going = false; c.hidden = true; return; }
      requestAnimationFrame(frame);
      var dt = Math.min(0.05, (now - last) / 1000), calm = App.calm && App.calm.matches;
      last = now;
      if (!cfg.live[s.page]) return;
      s.t = calm ? 2 : s.t + dt;
      s.on += ((s.awake ? 1 : 0) - s.on) * (1 - Math.exp(-dt * 2.2));
      if (!calm) s.spin += dt * s.on * 0.16;
      s.mist += ((s.hover && !s.awake ? 1 : 0) - s.mist) * (1 - Math.exp(-dt * 3.5));
      if (s.cut >= 0) s.cut = calm ? 1 : Math.min(1, s.cut + dt / 2.3);
      var show = s.awake || s.mist > 0.004, z = zoom && zoom.pic === s.page && show;
      c.hidden = !show; glassC.hidden = !z;
      if (!show) return;
      if (z) { // кусок под лупой рисуется отдельно и крупно, поэтому не мылится
        var n = Math.min(c.width, c.height, Math.round(zoom.size * (window.devicePixelRatio || 1)));
        if (glassC.width !== n) glassC.width = glassC.height = n;
        engine.draw(s.page, s, n, n, zoom.area);
        ink.clearRect(0, 0, n, n);
        ink.drawImage(c, 0, c.height - n, n, n, 0, 0, n, n);
      }
      engine.draw(s.page, s);
    }
    if (engine) engine.ready.then(function () { ok = true; s.size(); s.wake(); if (opened && !busy) still(); }, function (e) { console.warn('Рисунки в книге не ожили:', e); });
    return s;
  }

  // ---------- Лупа ----------
  function noLens() { zoom = null; if (lens) lens.style.display = 'none'; }
  function showLens(p, finger) {
    if (!glass || !p.on || p.pic === 'end' || !p.pic) return noLens();
    var m = Math.max(2.1, 1300 / h), u = p.x < 0 ? p.x + w : p.x, size = Math.min(290, W * 0.66), r = size / 2 - 7;
    var ly = finger ? Math.max(size / 2 + 4, p.sy - size * 0.72) : p.sy; // над пальцем, чтобы рука не закрывала
    lens.style.cssText = 'display:block;width:' + size + 'px;height:' + size + 'px;left:' + (finger ? clamp(p.sx, size / 2, W - size / 2) : p.sx) + 'px;top:' + ly + 'px;background-image:' + url(p.pic) +
      ';background-size:' + w * m + 'px ' + h * m + 'px;background-position:' + (r - u * m) + 'px ' + (r - p.y * m) + 'px';
    var k = 1600 / h;
    zoom = { pic: p.pic, size: 2 * r, area: [(u - r / m) * k, (p.y - r / m) * k, 2 * r / m * k, 2 * r / m * k] };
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
      if (e.target.closest('button')) { noLens(); unpeek(); if (live) live.hover = false; return; }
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
      var act = !edge && live ? live.can(p) : '';
      if (live) live.hover = act === 'wake';
      root.style.cursor = edge || act === 'wake' || act === 'cut' ? 'pointer' : '';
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
    else if (live) live.press(g);
  }
  }
})();
