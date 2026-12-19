/* Слои поверх карты: знамёна фракций, опасные зоны, слухи и задания. */
(function () {
  'use strict';

  var App = window.ElterionApp;
  if (!App || !window.L) return;
  var map = App.map, DATA = App.data, esc = App.esc;
  var W = DATA.image.width, H = DATA.image.height;
  var EMPTY = { faction: 'Фракций пока нет', danger: 'Опасных зон пока нет', rumor: 'Слухов пока нет', quest: 'Заданий пока нет' };
  var STATUS = { 'new': ['Не выдано', '#8b7f70'], taken: ['Взято', '#e9a92f'], done: ['Выполнено', '#5f9b57'] };

  map.createPane('mist').style.zIndex = 402;
  map.createPane('zones').style.zIndex = 404;
  map.createPane('marks').style.zIndex = 612;

  // ---------- Рисунки ----------
  var SIGNS = {
    sun: '<circle r="9"/><path class="ln" d="M0-22V-14M0 22V14M-22 0H-14M22 0H14M-16-16L-10-10M16 16L10 10M16-16L10-10M-16 16L-10 10"/>',
    crown: '<path d="M-20 15L-23-12L-10-1L0-19L10-1L23-12L20 15Z"/>',
    tower: '<path d="M-14 20V-8H-18V-20H-9V-14H-4V-20H4V-14H9V-20H18V-8H14V20Z"/>',
    sword: '<path d="M-4 6V-17L0-23L4-17V6H13V12H4V22H-4V12H-13V6Z"/>',
    star: '<path d="M0-22L6-7L22-6L10 4L14 20L0 11L-14 20L-10 4L-22-6L-6-7Z"/>',
    moon: '<path d="M9-20A21 21 0 1 0 9 20A16 16 0 1 1 9-20Z"/>',
    tree: '<path d="M0-23L-15 3H-7L-17 14H-4V22H4V14H17L7 3H15Z"/>',
    wave: '<path class="ln" d="M-21-7q7-9 14 0t14 0t14 0M-21 9q7-9 14 0t14 0t14 0"/>',
    claw: '<path class="ln" d="M-15-18Q-13 4-19 20M0-20Q2 2-3 21M15-18Q18 4 13 20"/>'
  };
  var SKULL = '<path d="M0-22C-15-22-21-11-20-1C-19 6-14 8-12 10V20H12V10C14 8 19 6 20-1C21-11 15-22 0-22Z" fill="#f2e2c4" stroke="#2b0b08" stroke-width="4" paint-order="stroke" stroke-linejoin="round"/>' +
    '<g fill="#2b0b08"><circle cx="-8" cy="-3" r="5.500"/><circle cx="8" cy="-3" r="5.500"/><path d="M0 3L-4 10H4ZM-5 14H-3V20H-5ZM3 14H5V20H3Z"/></g>';
  function color(o) { return /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#d8a52a'; }
  function svg(box, body) { return '<svg viewBox="' + box + '" aria-hidden="true">' + body + '</svg>'; }
  function signSvg(name) { return svg('-26 -26 52 52', '<g fill="currentColor">' + (SIGNS[name] || SIGNS.sun) + '</g>'); }
  function banner(o) {
    var c = color(o), n = parseInt(c.slice(1), 16);
    var light = (n >> 16) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11 > 95;
    return svg('0 0 80 130', '<path d="M9 126V6" stroke="#24150c" stroke-width="11" stroke-linecap="round"/><path d="M9 126V6" stroke="#c79a4b" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M11 10H75V84L43 69L11 84Z" fill="' + c + '" stroke="#24150c" stroke-width="5" stroke-linejoin="round"/>' +
      '<g transform="translate(43 41) scale(.95)" fill="currentColor" style="color:' + (light ? '#1d140d' : '#f6ead0') + '">' + (SIGNS[o.sign] || SIGNS.sun) + '</g>');
  }
  function skulls(o) {
    var n = level(o);
    if (n === 4) return svg('-32 -32 64 60', SKULL + '<g transform="translate(17 -17) scale(.62)"><path d="M0-22L6-7L22-6L10 4L14 20L0 11L-14 20L-10 4L-22-6L-6-7Z" fill="#ffd54a" stroke="#2b0b08" stroke-width="9" paint-order="stroke" stroke-linejoin="round"/></g>');
    var b = '';
    for (var i = 0; i < n; i++) b += '<g transform="translate(' + (i - (n - 1) / 2) * 46 + ' 0)">' + SKULL + '</g>';
    return svg(-23 * n - 2 + ' -26 ' + (46 * n + 4) + ' 50', b);
  }
  function paper(o) {
    var q = o.layer === 'quest', st = STATUS[o.status] || STATUS['new'];
    return svg('-60 -60 120 120', '<g transform="rotate(' + (q ? -5 : 6) + ')"><path d="M-52-44H52V34L38 52H-52Z" fill="' + (q ? '#f0dfb6' : '#d8e2dc') + '" stroke="#3a2714" stroke-width="5" stroke-linejoin="round"/>' +
      '<path d="M-34 24H34M-34 38H14" stroke="#8b7352" stroke-width="5"/><text y="12" text-anchor="middle" font-family="Philosopher" font-size="52" fill="' + (q ? '#8e1f1b' : '#2d5875') + '">' +
      (q ? (o.status === 'done' ? '✓' : '!') : '?') + '</text><circle cy="-43" r="12" fill="' + (q ? st[1] : '#6fb3d9') + '" stroke="#24150c" stroke-width="4"/></g>');
  }
  // Значок слоя. big: главное знамя фракции крупнее остальных.
  function icon(o, big, cls) {
    var k = o.layer, n = k === 'danger' ? level(o) : 0;
    var css = n ? '--n:' + (n === 4 ? 1.35 : n) : o.points ? '' : '--z:' + size(o) / 100;
    return L.divIcon({ iconSize: [0, 0], className: 'mark mark-' + k + (big ? ' big' : '') + (o.hidden ? ' secret' : '') + (cls || ''),
      html: '<div class="mark-in"' + (css ? ' style="' + css + '"' : '') + '>' + (k === 'faction' ? banner(o) : k === 'danger' ? skulls(o) : paper(o)) +
        (o.hidden ? '<span>скрыто</span>' : '') + '</div>' });
  }

  // ---------- Геометрия ----------
  function size(o) { return Math.max(50, Math.min(250, +o.size || 100)); } // размер записки, проценты
  function level(o) { return Math.max(1, Math.min(4, +o.level || 1)); }
  // Плавный замкнутый контур ровно через поставленные точки.
  function loop(p) {
    var n = p.length, d = 'M' + p[0];
    p.forEach(function (a, i) {
      var z = p[(i + n - 1) % n], b = p[(i + 1) % n], c = p[(i + 2) % n];
      d += 'C' + [a[0] + (b[0] - z[0]) / 6, a[1] + (b[1] - z[1]) / 6, b[0] - (c[0] - a[0]) / 6, b[1] - (c[1] - a[1]) / 6, b[0], b[1]].map(function (v) { return v.toFixed(1); }).join(' ');
    });
    return d + 'Z';
  }
  // Точка внутри контура, самая далёкая от его краёв: у подковы середина может лежать снаружи.
  function center(p) {
    var xs = p.map(function (a) { return a[0]; }), ys = p.map(function (a) { return a[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var best = [Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2)], far = -1, N = 24;
    for (var i = 1; i < N; i++) for (var j = 1; j < N; j++) {
      var q = [x0 + (x1 - x0) * i / N, y0 + (y1 - y0) * j / N];
      if (!App.pointInPoly(q[0], q[1], p)) continue;
      var m = Infinity;
      p.forEach(function (a, k) {
        var b = p[(k + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
        var t = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l)) : 0;
        m = Math.min(m, Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy));
      });
      if (m > far) { far = m; best = q.map(Math.round); }
    }
    return best;
  }
  function spots(o) {
    if (o.layer === 'faction') return o.flags && o.flags.length ? o.flags : [center(o.points)];
    return [o.layer === 'danger' ? o.at || center(o.points) : [o.x, o.y]];
  }

  // ---------- Размер значков ----------
  // Растут вместе с картой, но не мельчают до неразличимых и не закрывают всё вблизи.
  function resize(zoom) { map.getContainer().style.setProperty('--mark', Math.max(30, Math.min(88, 110 * Math.pow(2, zoom))).toFixed(1) + 'px'); }
  map.on('zoomanim', function (e) { resize(e.zoom); });
  map.on('zoomend', function () { resize(map.getZoom()); });
  resize(map.getZoom());

  // ---------- Туман и границы ----------
  var full = L.latLngBounds(App.toLL(0, H), App.toLL(W, 0)), K = 0.25;
  var canvas = document.createElement('canvas');
  canvas.width = W * K; canvas.height = H * K; canvas.className = 'mist';
  L.svgOverlay(canvas, full, { pane: 'mist', interactive: false }).addTo(map);
  // Картинка тумана одной зоны. Размытие делаем тенью от фигуры за краем холста: так умеют все браузеры.
  function cloud(o) {
    var xs = o.points.map(function (p) { return p[0] * K; }), ys = o.points.map(function (p) { return p[1] * K; }), PAD = 40;
    var x = Math.floor(Math.min.apply(null, xs)) - PAD, y = Math.floor(Math.min.apply(null, ys)) - PAD;
    var c = document.createElement('canvas'), n = level(o), g = c.getContext('2d');
    c.width = Math.ceil(Math.max.apply(null, xs)) + PAD - x; c.height = Math.ceil(Math.max.apply(null, ys)) + PAD - y;
    var far = c.width * 2 + 100;
    g.setTransform(K, 0, 0, K, -x - far, -y);
    g.shadowOffsetX = far; g.shadowBlur = 13;
    g.globalAlpha = [0.5, 0.58, 0.68, 0.8][n - 1];
    g.shadowColor = g.fillStyle = n === 4 ? '#8e0a14' : '#b81a12';
    g.fill(new Path2D(loop(o.points)));
    // Клубы, которыми зона заполняется из центра: чем дальше клуб, тем позже он появляется.
    var m = center(o.points), cx = m[0] * K - x, cy = m[1] * K - y, N = 46, puffs = [];
    var R = Math.max.apply(null, o.points.map(function (p) { return Math.hypot(p[0] * K - x - cx, p[1] * K - y - cy); })) + 14;
    for (var i = 0; i < N; i++) {
      var a = i * 2.4, r = Math.sqrt(i / N), w = 0.5 + 0.5 * Math.sin(a * 3 + 1) * Math.cos(a * 2);
      puffs.push({ x: cx + Math.cos(a) * r * R, y: cy + Math.sin(a) * r * R, t: r * (0.28 + 0.3 * w), s: R * (0.18 + (i * 37 % 22) / 150), i: i });
    }
    return { img: c, x: x, y: y, puffs: puffs, sway: R * 0.04 };
  }
  var FILL = 1500, FADE = 300, zones = new Map(), part = document.createElement('canvas'), raf = 0;
  // Кусок тумана в момент t (от 0 до 1), пока зона ещё заполняется.
  function filling(z, t) {
    var g = part.getContext('2d');
    part.width = z.img.width; part.height = z.img.height;
    z.puffs.forEach(function (p) {
      var q = Math.max(0, Math.min(1, (t - p.t) / 0.36));
      if (!q) return;
      var r = p.s * (1 - 0.65 * Math.pow(1 - q, 3)), a = Math.min(0.9, q * 1.5);
      var x = p.x + Math.sin(t * 5 + p.i) * z.sway * (1 - t), y = p.y + Math.cos(t * 4 + p.i) * z.sway * (1 - t);
      var f = g.createRadialGradient(x, y, 0, x, y, r);
      f.addColorStop(0, 'rgba(0,0,0,' + a + ')'); f.addColorStop(0.6, 'rgba(0,0,0,' + a * 0.85 + ')'); f.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = f;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    });
    if (t > 0.75) { g.globalAlpha = (t - 0.75) * 4; g.fillStyle = '#000'; g.fillRect(0, 0, part.width, part.height); g.globalAlpha = 1; }
    g.globalCompositeOperation = 'source-in';
    g.drawImage(z.img, 0, 0);
    return part;
  }
  function paint() {
    var g = canvas.getContext('2d'), now = performance.now(), moving = false;
    cancelAnimationFrame(raf);
    g.clearRect(0, 0, canvas.width, canvas.height);
    zones.forEach(function (z, id) {
      var t = (now - z.born) / FILL, out = z.gone ? (now - z.gone) / FADE : 0;
      if (out >= 1) { zones.delete(id); return; }
      if (t < 1 || z.gone) moving = true;
      g.globalAlpha = 1 - out;
      g.drawImage(t < 1 ? filling(z, t) : z.img, z.x, z.y);
    });
    g.globalAlpha = 1;
    canvas.style.display = zones.size ? '' : 'none';
    if (moving) raf = requestAnimationFrame(paint);
  }
  function drawMist(list, born) {
    var now = performance.now(), keep = {};
    list.forEach(function (o) {
      var key = JSON.stringify([o.points, level(o)]), z = zones.get(o.id);
      keep[o.id] = true;
      if (!z || z.key !== key) { z = cloud(o); z.key = key; zones.set(o.id, z); }
      z.gone = 0;
      z.born = born.has(o.id) ? born.get(o.id) : -FILL;
    });
    zones.forEach(function (z, id) {
      if (keep[id]) return;
      if (App.editMode || App.calm.matches) zones.delete(id); else z.gone = z.gone || now;
    });
    paint();
  }

  var NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  var lands = el('svg', { viewBox: '0 0 ' + W + ' ' + H, 'class': 'lands' });
  L.svgOverlay(lands, full, { pane: 'zones', interactive: false }).addTo(map);
  // Границы видны, пока курсор на знамени или открыто описание фракции.
  function showLands(list) {
    list = list.filter(function (o, i) { return o && o.layer === 'faction' && App.settings.faction && !App.editMode && list.indexOf(o) === i; });
    var ids = list.map(function (o) { return o.id; });
    Array.from(lands.children).forEach(function (g) {
      if (!g.dataset.id || ids.indexOf(g.dataset.id) !== -1) return;
      g.removeAttribute('data-id');
      var a = App.play(g, [{ opacity: 1 }, { opacity: 0 }], 180);
      if (a) a.onfinish = function () { g.remove(); }; else g.remove();
    });
    list.forEach(function (o) {
      if (Array.from(lands.children).some(function (g) { return g.dataset.id === o.id; })) return;
      var d = loop(o.points), c = color(o), g = el('g', { 'data-id': o.id }, lands);
      el('path', { d: d }, el('clipPath', { id: 'land-' + o.id }, g));
      var inner = el('g', { 'clip-path': 'url(#land-' + o.id + ')', fill: 'none', stroke: c }, g);
      [104, 84, 64, 44].forEach(function (w) { el('path', { d: d, 'stroke-width': w, 'stroke-opacity': 0.26 }, inner); });
      el('path', { d: d, 'stroke-width': 15 }, inner);
    });
    marks.forEach(function (m) { m.el.classList.toggle('hot', m.o.layer === 'faction' && list.indexOf(m.o) !== -1); });
  }

  // ---------- Отрисовка ----------
  var group = L.layerGroup().addTo(map), marks = [];
  function anchor(mark) { // где показать подсказку: над значком или под ним
    var r = mark.firstChild.getBoundingClientRect(), m = map.getContainer().getBoundingClientRect(), x = r.left + r.width / 2 - m.left;
    return { top: map.containerPointToLatLng([x, r.top - m.top]), bottom: map.containerPointToLatLng([x, r.bottom - m.top]) };
  }
  function listen(layer, o, mark) {
    layer.on('mouseover', function (e) { App.setHovered(o, e.latlng, anchor(mark())); });
    layer.on('mouseout', function () { App.setHovered(null, null, null, o); });
    layer.on('click', function (e) {
      L.DomEvent.stop(e);
      if (App.onObjectClick && App.onObjectClick(o, e)) return;
      App.select(o, false);
    });
  }
  var born = new Map(); // когда запись появилась на экране: новые вырастают, остальные просто стоят
  var GROW = [{ opacity: 0, transform: 'scale(.2,0)' }, { opacity: 1, offset: 0.4 }, { opacity: 1, transform: 'none' }];
  function pop(mark, delay) {
    App.play(mark.querySelector('svg'), GROW, 420, delay, App.SPRING);
    var tag = mark.querySelector('span');
    if (tag) App.play(tag, [{ opacity: 0 }, { opacity: 1 }], 250, delay + 250);
  }
  function leave(m) {
    if (App.calm.matches) return;
    var ghost = L.marker(m.at, { pane: 'marks', icon: m.icon, interactive: false, keyboard: false }).addTo(map), e = ghost.getElement();
    var a = App.play(e.firstChild.firstChild, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.4,0)' }], 200, 0, 'ease-in');
    e.querySelectorAll('span').forEach(function (s) { s.remove(); });
    if (a) a.onfinish = function () { ghost.remove(); }; else ghost.remove();
  }
  function render() {
    var old = marks, now = performance.now();
    group.clearLayers(); marks = []; lands.textContent = '';
    var live = App.interactive, edit = App.editMode;
    var list = DATA.layers.filter(function (o) { return App.settings[o.layer] && App.isVisible(o) && o.id !== App.draftId; });
    var here = {}, fresh = 0;
    list.forEach(function (o) { here[o.id] = true; });
    born.forEach(function (t, id) { if (!here[id]) born.delete(id); });
    list.forEach(function (o) {
      if (born.has(o.id)) return;
      // Знамёна и записки поднимаются друг за другом, зоны заполняются все сразу.
      born.set(o.id, edit || App.calm.matches ? -1e9 : now + (o.layer === 'danger' ? 0 : Math.min(fresh++ * 70, 700)));
    });
    if (!edit) old.forEach(function (m) { if (!here[m.o.id] && m.o.id !== App.draftId) leave(m); });
    drawMist(list.filter(function (o) { return o.layer === 'danger'; }), born);
    list.forEach(function (o) {
      var first = null, get = function () { return first; };
      if (o.points && (edit || o.layer === 'danger')) {
        // В редакторе ловим нажатия только на саму линию, чтобы под зоной оставались доступны регионы.
        var zone = L.polygon(o.points.map(function (p) { return App.toLL(p[0], p[1]); }), edit
          ? { pane: 'regions', color: o.layer === 'danger' ? '#e0473a' : color(o), weight: 3, dashArray: '10 6', fill: false, interactive: live, bubblingMouseEvents: false }
          : { pane: 'zones', stroke: false, fillOpacity: 0, interactive: live, bubblingMouseEvents: false });
        if (live) listen(zone, o, get);
        zone.addTo(group);
      }
      spots(o).forEach(function (p, i) {
        var at = App.toLL(p[0], p[1]), pic = icon(o, i === 0);
        var m = L.marker(at, { pane: 'marks', icon: pic, interactive: live, riseOnHover: true, bubblingMouseEvents: false }).addTo(group);
        var e = m.getElement();
        e.setAttribute('aria-label', typeOf(o) + ': ' + o.name);
        first = first || e;
        marks.push({ el: e, o: o, at: at, icon: pic });
        // Карта может перерисоваться посреди появления, тогда продолжаем с того же места.
        var wait = born.get(o.id) - now + (o.layer === 'danger' ? FILL * 0.6 : Math.min(i, 6) * 70);
        if (wait > -700) pop(e, wait);
        if (live) listen(m, o, function () { return e; });
      });
    });
    showLands([App.selected]);
  }

  function typeOf(o) {
    if (o.layer === 'faction') return 'Фракция';
    if (o.layer === 'rumor') return 'Слух';
    if (o.layer === 'quest') return 'Задание · ' + (STATUS[o.status] || STATUS['new'])[0].toLowerCase();
    var n = level(o);
    return n === 4 ? 'Особо опасная зона' : 'Опасная зона · угроза ' + n + ' из 3';
  }

  Object.assign(App, {
    layerType: typeOf, layerIcon: icon, layerCenter: center, signs: Object.keys(SIGNS), signSvg: signSvg, questStatus: STATUS,
    onRender: render, onFocus: function (a, b) { showLands([a, b]); },
    onToggle: function (kind) {
      render();
      if (App.settings[kind] && !DATA.layers.some(function (o) { return o.layer === kind && App.isVisible(o); }))
        App.toast(EMPTY[kind] + (App.master ? '. Добавь в редакторе' : ''));
    },
    layerBounds: function (o) {
      return L.latLngBounds((o.points || []).concat(spots(o)).map(function (p) { return App.toLL(p[0], p[1]); }));
    }
  });
  render();
})();
