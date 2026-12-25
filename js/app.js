/* Интерактивная карта Эльтериона: показ карты, подсказки, панель, поиск, слои. */
(function () {
  'use strict';

  var DATA = window.MAP_DATA;
  if (!DATA || !window.L) {
    document.body.innerHTML = '<p style="padding:20px;color:#fff">Не удалось загрузить данные карты. ' +
      'Проверь, что рядом с index.html лежат папки data и lib.</p>';
    return;
  }
  DATA.regions = DATA.regions || [];
  DATA.places = DATA.places || [];
  DATA.layers = []; // фракции, опасные зоны, слухи и задания: рисует layers.js

  var W = DATA.image.width, H = DATA.image.height;
  var STORE_KEY = 'elterion-map-settings';

  // Координаты в данных — пиксели картинки (x вправо, y вниз).
  function toLL(x, y) { return L.latLng(-y, x); }
  function fromLL(ll) { return [Math.round(ll.lng), Math.round(-ll.lat)]; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); }

  // ---------- Настройки ----------
  var settings = { regions: true, towns: true, landmarks: true, master: false, collapsed: false,
    faction: false, danger: false, rumor: false, quest: false, pin: false };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); } catch (e) {}
  function saveSettings() { try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) {} }

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- Карта ----------
  var bounds = L.latLngBounds(toLL(0, H), toLL(W, 0));
  var map = L.map('map', {
    crs: L.CRS.Simple,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 90,
    maxZoom: 2,
    minZoom: -4,
    attributionControl: false,
    zoomControl: true
  });
  function box(x0, y0, x1, y1) { return L.latLngBounds(toLL(x0, y1), toLL(x1, y0)); }
  // Карта лежит на столе: стол под ней, а диск, лира и мелочи чуть заходят на её край.
  map.createPane('table').style.zIndex = 390;
  map.createPane('props').style.zIndex = 402;
  map.createPane('sheet').style.zIndex = 395;
  // Бумага с рваным краем лежит отдельно от стола, чтобы карту можно было раскатать (intro.js)
  var sheet = {
    table: L.imageOverlay('assets/table/table.jpg?4', box(-1752, -1664, 5848, 4736), { pane: 'table' }).addTo(map),
    paper: L.imageOverlay('assets/table/sheet.webp', box(-260, -260, 4356, 3332), { pane: 'sheet' }).addTo(map),
    map: L.imageOverlay(DATA.image.url, bounds, { pane: 'sheet' }).addTo(map)
  }, props = {};
  [['sign', 3440, 2400, 4000, 2960],
   ['stack1', -1302, -918, -228, 107],
   ['card1', 4317, -827, 5247, 166],
   ['book1', 4890, 1772, 5761, 2811],
   ['packet1', 4265, 2443, 5313, 3348],
   ['card2', -827, 3246, 161, 4314],
   ['stack2', 2038, 3185, 3072, 4164],
   ['open2', 2842, 3481, 3918, 4386],
   ['dagger1', -668, -413, 172, 272],
   ['dagger2', 3888, -350, 4428, 355],
   ['dagger3', -520, 2929, 180, 3659],
   ['dagger4', 3873, 2900, 4411, 3763],
   ['disc', -1469, 1174, -36, 2554],
   ['lyre', 4097, 1238, 5080, 2424],
   ['coin', -344, 2480, -60, 2770]].forEach(function (p) {
    props[p[0]] = L.imageOverlay('assets/table/' + p[0] + '.webp', box(p[1], p[2], p[3], p[4]), { pane: 'props', className: p[0] === 'sign' ? 'on-map' : '' }).addTo(map);
  });
  map.fitBounds(box(-130, -300, W + 130, H + 300));
  map.setMinZoom(Math.floor(map.getZoom() * 4) / 4 - 0.25);
  map.setMaxBounds(box(-2804, -1408, 6900, 4480)); // запас одинаковый со всех сторон, иначе на широком экране карта съезжает вбок

  map.createPane('regions').style.zIndex = 410;
  map.createPane('places').style.zIndex = 420;
  map.createPane('labels').style.zIndex = 405;
  map.createPane('editor').style.zIndex = 640;

  var groups = {
    regions: L.layerGroup().addTo(map),
    towns: L.layerGroup().addTo(map),
    landmarks: L.layerGroup().addTo(map)
  };

  // ---------- Геометрия ----------
  function polyArea(pts) {
    var a = 0;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
    return Math.abs(a / 2);
  }
  function pointInPoly(x, y, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  // Регион места: поле region, иначе самый маленький регион, внутри которого стоит точка.
  function regionOf(p) {
    if (p.region) return findById(p.region);
    var best = null, bestA = Infinity;
    DATA.regions.forEach(function (r) {
      if (r.points && r.points.length > 2 && pointInPoly(p.x, p.y, r.points)) {
        var a = polyArea(r.points);
        if (a < bestA) { bestA = a; best = r; }
      }
    });
    return best;
  }
  function placesIn(r) {
    return DATA.places.filter(function (p) { return isVisible(p) && regionOf(p) === r; });
  }

  function findById(id) {
    var all = DATA.regions.concat(DATA.places, DATA.layers);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function isRegion(obj) { return DATA.regions.indexOf(obj) !== -1; }
  function masterMode() { return !!(App && App.master && settings.master); }
  function isVisible(obj) { return !obj.hidden || masterMode(); }

  // ---------- Надписи ----------
  // Названия — настоящий текст поверх карты. label.line — линия, вдоль которой он идёт,
  // label.size — высота. Полоса вокруг готового текста и есть зона наведения.
  function hasLabel(o) { return !!(o.label && o.label.line && o.label.line.length > 1); }

  function labelBand(label, pad) {
    var l = label.line, half = label.size / 2 + pad, up = [], down = [];
    var last = l.length - 1;
    l.forEach(function (p, i) {
      var a = l[Math.max(0, i - 1)], b = l[Math.min(last, i + 1)];
      var dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1;
      dx /= n; dy /= n;
      var end = i === 0 ? -pad : i === last ? pad : 0;
      var x = p[0] + dx * end, y = p[1] + dy * end;
      up.push([x + dy * half, y - dx * half]);
      down.push([x - dy * half, y + dx * half]);
    });
    return up.concat(down.reverse());
  }
  function boxOf(pts) {
    var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
    return { x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys), x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys) };
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, parent) {
    var e = document.createElementNS(SVG_NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  var labelSvg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, 'class': 'labels' });
  L.svgOverlay(labelSvg, bounds, { pane: 'labels', interactive: false }).addTo(map);
  // Стороны света вокруг знака полумесяца.
  var compass = svgEl('svg', { viewBox: '3340 2300 756 772', 'class': 'compass', 'aria-hidden': 'true' });
  [['С', 3720, 2396], ['Ю', 3720, 2990], ['З', 3438, 2680], ['В', 4006, 2680]].forEach(function (p) {
    svgEl('text', { x: p[1], y: p[2] }, compass).textContent = p[0];
  });
  L.svgOverlay(compass, box(3340, 2300, 4096, 3072), { pane: 'props', interactive: false, className: 'on-map' }).addTo(map);

  // ---------- Плавное появление ----------
  // Если в системе отключены анимации, всё появляется сразу.
  var SPRING = 'cubic-bezier(.3,1.5,.5,1)';
  function play(el, frames, ms, delay, ease) {
    if (calm.matches || !el || !el.animate) return null;
    return el.animate(frames, { duration: ms, delay: delay || 0, easing: ease || 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
  }
  // Прячем сразу, но доигрываем уход: класс closing держит уже закрытое на экране.
  function playOut(box, parts, frames, ms) {
    var last = parts.map(function (el) { return play(el, frames, ms, 0, 'ease-in'); }).pop();
    if (!last) return;
    box.classList.add('closing');
    last.onfinish = last.oncancel = function () { box.classList.remove('closing'); };
  }
  function stopOut(box, parts) {
    if (box.classList.contains('closing')) parts.forEach(function (el) { el.getAnimations().forEach(function (a) { a.cancel(); }); });
    box.classList.remove('closing');
  }
  var measure = document.createElement('canvas').getContext('2d');

  // Плавная кривая через точки линии (сплайн Катмулла — Рома).
  function smooth(l) {
    if (l.length < 3) return l;
    var out = [];
    for (var i = 0; i < l.length - 1; i++) {
      var a = l[i ? i - 1 : 0], b = l[i], c = l[i + 1], d = l[Math.min(l.length - 1, i + 2)];
      for (var t = 0; t < 1; t += 0.125) out.push([0, 1].map(function (k) {
        return 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      }));
    }
    out.push(l[l.length - 1]);
    return out;
  }
  // Кусок линии длиной len вокруг её середины; если линия короче, продолжает её прямо.
  function middlePart(l, len) {
    var cum = [0], i;
    for (i = 1; i < l.length; i++) cum.push(cum[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    var total = cum[cum.length - 1] || 1, n = l.length > 2 ? 40 : 1, out = [];
    for (i = 0; i <= n; i++) {
      var s = total / 2 - len / 2 + len * i / n, j = 1;
      while (j < l.length - 1 && cum[j] < s) j++;
      var k = (s - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1);
      out.push([l[j - 1][0] + (l[j][0] - l[j - 1][0]) * k, l[j - 1][1] + (l[j][1] - l[j - 1][1]) * k]);
    }
    return out;
  }
  function lineLength(l) {
    return l.reduce(function (s, p, i) { return i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0; }, 0);
  }
  // Сдвигает линию поперёк: вниз относительно текста на d.
  function shift(l, d) {
    return l.map(function (p, i) {
      var a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)];
      var dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1;
      return [p[0] - dy / n * d, p[1] + dx / n * d];
    });
  }

  var labels = new Map(); // объект -> { el, line, size }
  var hovered = null;

  function drawLabel(o) {
    if (!hasLabel(o)) return;
    var lab = o.label, reg = isRegion(o);
    var name = lab.caps ? o.name.toUpperCase() : o.name;
    var rows = lab.wrap ? name.split(/\s+/) : [name];
    var font = reg ? lab.size : Math.max(34, lab.size / rows.length);
    measure.font = '100px ' + (reg ? '"Ruslan Display"' : 'Philosopher') + ', serif';
    var width100 = Math.max.apply(null, rows.map(function (t) { return measure.measureText(t).width; }));
    var base = smooth(lab.line);
    // Название региона не должно вылезать за отведённую линию.
    if (reg) font = Math.max(28, Math.min(font, lineLength(base) * 1.04 / width100 * 100));
    var width = width100 * font / 100, gap = font * 0.02;
    // Регионы растягиваем вдоль всей линии разрядкой.
    if (reg && name.length > 1) gap = Math.max(gap, Math.min(font * 0.6, (lineLength(base) - width) / (name.length - 1)));
    width += gap * (Math.max.apply(null, rows.map(function (t) { return t.length; })) - 1);

    var g = svgEl('g', { 'class': 'map-label ' + (reg ? 'region' : o.kind === 'landmark' ? 'landmark' : 'town') }, labelSvg);
    rows.forEach(function (t, i) {
      var pts = shift(middlePart(base, width + font * 2), (i - (rows.length - 1) / 2) * font + font * 0.3);
      var id = 'label-' + labels.size + '-' + i;
      var path = svgEl('path', { id: id, fill: 'none', d: 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L') }, g);
      var text = svgEl('text', { 'font-size': font.toFixed(1), 'letter-spacing': gap.toFixed(1), 'stroke-width': (font * 0.16).toFixed(1) }, g);
      svgEl('textPath', { href: '#' + id, 'text-anchor': 'middle', startOffset: (path.getTotalLength() / 2 + gap / 2).toFixed(1) }, text).textContent = t;
    });
    labels.set(o, { el: g, line: middlePart(base, width), size: font * rows.length });
  }

  function refreshHot(o) {
    var l = o && labels.get(o);
    if (!l) return;
    var hot = !editMode && (o === hovered || o === selected);
    l.el.classList.toggle('hot', hot);
    growLabel(l, hot ? 1 : 0);
  }

  // Увеличение идёт через атрибут transform, а не через CSS: при CSS-анимации браузер
  // выносит подпись в отдельный слой вместе с соседними, и те мигают.
  var GROW = 0.06, GROW_MS = 200;
  function growLabel(l, target) {
    if (l.target === target) return;
    l.target = target;
    cancelAnimationFrame(l.raf);
    var from = l.grown || 0, start = null, b = boxOf(l.line);
    var cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    function apply(v) {
      l.grown = v;
      var s = 1 + GROW * v;
      if (v) l.el.setAttribute('transform', 'translate(' + cx * (1 - s) + ' ' + cy * (1 - s) + ') scale(' + s + ')');
      else l.el.removeAttribute('transform');
    }
    if (calm.matches) { apply(target); return; }
    l.raf = requestAnimationFrame(function step(now) {
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / GROW_MS);
      apply(t < 1 ? from + (target - from) * (1 - Math.pow(1 - t, 3)) : target);
      if (t < 1) l.raf = requestAnimationFrame(step);
    });
  }

  // ---------- Подсказка ----------
  var tip = L.tooltip({ className: 'map-tip grow', opacity: 1, direction: 'top', offset: [0, -4] });

  function typeOf(o) { return o.layer ? App.layerType(o) : o.type || ''; }
  function tipHtml(o) {
    return '<div class="tip-card"><div class="tip-type">' + esc(typeOf(o)) +
      (o.hidden ? ' <span class="badge hidden-badge">скрыто</span>' : '') + '</div>' +
      '<div class="tip-name">' + esc(o.name) + '</div>' +
      (o.summary ? '<div class="tip-sum">' + esc(o.summary) + '</div>' : '') +
      '<div class="tip-hint">Нажми, чтобы узнать больше</div></div>';
  }
  // Над надписью, а если сверху нет места, то под ней: само название не перекрываем.
  var lastTip = { o: null, t: 0 };
  function showTip(o, mouse, mark) {
    if (!mark) {
      var lab = labels.get(o), b = boxOf(labelBand(lab, lab.size * 0.15)), mid = (b.x0 + b.x1) / 2;
      mark = { top: toLL(mid, b.y0), bottom: toLL(mid, b.y1) };
    }
    var top = mark.top, bottom = mark.bottom, dir = 'top', at = top;
    map.removeLayer(tip);
    tip.setContent(tipHtml(o)).setLatLng(at).addTo(map);
    var need = tip.getElement().offsetHeight + 12;
    if (map.latLngToContainerPoint(top).y < need) {
      dir = 'bottom'; at = bottom;
      if (map.latLngToContainerPoint(bottom).y + need > map.getSize().y) { dir = 'auto'; at = mouse; }
    }
    if (!map.getBounds().contains(at)) { dir = 'auto'; at = mouse; } // значок большой зоны может быть за краем экрана
    if (dir !== 'auto') { // не даём подсказке уйти за левый или правый край
      var c = map.latLngToContainerPoint(at), half = tip.getElement().offsetWidth / 2 + 8;
      c.x = Math.max(half, Math.min(map.getSize().x - half, c.x));
      at = map.containerPointToLatLng(c);
    }
    tip.options.direction = dir;
    tip.options.offset = L.point(dir === 'auto' ? 14 : 0, dir === 'top' ? -4 : dir === 'bottom' ? 4 : 0);
    tip.setLatLng(at);
    // Сводка вырастает из названия. С зоны на её же череп она переходит без повтора.
    if (lastTip.o === o && performance.now() - lastTip.t < 150) return;
    var card = tip.getElement().querySelector('.tip-card');
    card.style.transformOrigin = dir === 'auto' ? '50% 50%'
      : (card.offsetWidth / 2 + map.latLngToContainerPoint(top).x - map.latLngToContainerPoint(at).x) + 'px ' + (dir === 'top' ? '100%' : '0');
    play(card, [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, offset: 0.5 }, { opacity: 1, transform: 'none' }], 340, 0, SPRING);
  }
  function setHovered(o, mouse, mark, only) {
    var prev = hovered;
    if (only && prev !== only) return;
    if (prev) lastTip = { o: prev, t: performance.now() };
    hovered = o;
    refreshHot(prev);
    refreshHot(o);
    if (o) showTip(o, mouse, mark); else map.removeLayer(tip);
    focusChanged();
  }

  function focusChanged() { if (App && App.onFocus) App.onFocus(hovered, selected); }

  // ---------- Отрисовка ----------
  var selected = null;
  var interactive = true;
  var editMode = false;

  function groupOf(o) { return isRegion(o) ? groups.regions : o.kind === 'landmark' ? groups.landmarks : groups.towns; }

  function onClick(layer, obj) {
    layer.on('click', function (e) {
      L.DomEvent.stop(e);
      if (App.onObjectClick && App.onObjectClick(obj, e)) return;
      if (App.onKnock && App.onKnock(obj)) return;
      select(obj, false);
    });
  }

  // Обычный режим: невидимые зоны точно по надписям.
  function addLabelZone(o) {
    if (!labels.has(o)) return;
    var zone = L.polygon(labelBand(labels.get(o), 5).map(function (p) { return toLL(p[0], p[1]); }), {
      pane: isRegion(o) ? 'regions' : 'places', stroke: false, fillOpacity: 0, bubblingMouseEvents: false
    });
    zone.on('mouseover', function (e) { setHovered(o, e.latlng); });
    zone.on('mouseout', function () { if (hovered === o) setHovered(null); });
    onClick(zone, o);
    zone.addTo(groupOf(o));
  }

  // Режим редактора: контуры регионов и радиусы мест, чтобы было что править.
  function addEditShape(o) {
    var style = { interactive: interactive, bubblingMouseEvents: false, weight: 2, opacity: 0.6, dashArray: '6 6', fillOpacity: 0 };
    var layer;
    if (isRegion(o)) {
      if (!o.points || o.points.length < 3) return;
      layer = L.polygon(o.points.map(function (p) { return toLL(p[0], p[1]); }),
        Object.assign({ pane: 'regions', color: o.color || '#f2cf6b' }, style));
    } else {
      layer = L.circle(toLL(o.x, o.y), Object.assign({ pane: 'places', color: '#f2cf6b', radius: o.radius || 40 }, style));
    }
    layer.bindTooltip(esc(o.name), { sticky: true, className: 'map-tip' });
    layer.on('mouseover', function () { layer.setStyle({ opacity: 1, fillOpacity: 0.2 }); });
    layer.on('mouseout', function () { layer.setStyle({ opacity: 0.6, fillOpacity: 0 }); });
    onClick(layer, o);
    layer.addTo(groupOf(o));
  }

  function render() {
    setHovered(null);
    groups.regions.clearLayers(); groups.towns.clearLayers(); groups.landmarks.clearLayers();
    labels.clear();
    labelSvg.textContent = '';

    // Большие регионы снизу, маленькие сверху, чтобы в редакторе можно было попасть в мелкие.
    var regs = DATA.regions.filter(isVisible).slice().sort(function (a, b) { return polyArea(b.points) - polyArea(a.points); });
    var all = regs.concat(DATA.places.filter(isVisible));
    all.forEach(drawLabel);
    all.forEach(editMode ? addEditShape : addLabelZone);
    refreshHot(selected);
    applyLayerVisibility();
    if (App.onRender) App.onRender();
  }

  function applyLayerVisibility() {
    ['regions', 'towns', 'landmarks'].forEach(function (k) {
      if (settings[k]) map.addLayer(groups[k]); else map.removeLayer(groups[k]);
      labelSvg.classList.toggle('no-' + k, !settings[k]);
    });
  }

  // ---------- Боковая панель ----------
  var panel = document.getElementById('panel');
  var panelContent = document.getElementById('panel-content');

  function list(items) {
    return '<ul>' + items.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
  }

  function away() { return window.innerWidth > 700 ? 'translateX(60px)' : 'translateY(60px)'; } // на телефоне лист внизу
  function openPanel(o, quiet) {
    var html = '';
    html += '<div class="p-type">' + esc(typeOf(o)) +
      (o.draft ? '<span class="badge" title="Описание черновое, его стоит переписать">черновик</span>' : '') +
      (o.hidden ? '<span class="badge hidden-badge">скрыто от игроков</span>' : '') + '</div>';
    html += '<h2>' + esc(o.name) + '</h2>';
    if (!isRegion(o) && o.x !== undefined) {
      var r = regionOf(o);
      if (r && isVisible(r)) html += '<div class="p-region">Регион: <a data-go="' + esc(r.id) + '">' + esc(r.name) + '</a></div>';
    }
    if (o.summary) html += '<div class="p-summary">' + esc(o.summary) + '</div>';
    if (o.description) html += String(o.description).split(/\n+/).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('');
    if (o.details && o.details.length) html += '<h3>Примечательное</h3>' + list(o.details);
    if (o.hooks && o.hooks.length) html += '<h3>Зацепки для приключений</h3>' + list(o.hooks);
    if (App.storyHtml) html += App.storyHtml(o);
    if (App.notesHtml) html += App.notesHtml(o, masterMode());
    if (App.pinHtml) html += App.pinHtml(o);
    if (isRegion(o)) {
      var ps = placesIn(o);
      if (ps.length) {
        html += '<h3>Места в регионе</h3><ul class="p-places">' + ps.map(function (p) {
          return '<li><a data-go="' + esc(p.id) + '">' + esc(p.name) + '</a></li>';
        }).join('') + '</ul>';
      }
    }
    panelContent.innerHTML = html;
    if (App.onPanel) App.onPanel(o);
    stopOut(panel, [panel]);
    var was = !panel.hidden;
    panel.hidden = false;
    panel.scrollTop = 0;
    if (quiet) return;
    if (!was) play(panel, [{ opacity: 0, transform: away() }, { opacity: 1, transform: 'none' }], 380);
    Array.from(panelContent.children).forEach(function (el, i) {
      play(el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 320, (was ? 0 : 140) + Math.min(i, 9) * 50);
    });
  }
  function closePanel() {
    if (!panel.hidden) playOut(panel, [panel], [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: away() }], 190);
    panel.hidden = true;
    clearSelection();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }
  document.getElementById('panel-close').addEventListener('click', closePanel);
  panelContent.addEventListener('click', function (e) {
    var a = e.target.closest('[data-go]');
    if (a) { var o = findById(a.getAttribute('data-go')); if (o) select(o, true); }
  });

  function clearSelection() {
    var prev = selected;
    selected = null;
    refreshHot(prev);
    focusChanged();
  }

  function select(o, fly) {
    clearSelection();
    selected = o;
    refreshHot(o);
    if (o.layer && !settings[o.layer]) showLayer(o.layer);
    focusChanged();
    if (fly) focusOn(o);
    openPanel(o);
    try { history.replaceState(null, '', '#' + encodeURIComponent(o.id)); } catch (e) {}
  }

  function focusOn(o) {
    if (o.layer) {
      map.flyToBounds(App.layerBounds(o), { padding: [60, 60], maxZoom: Math.max(map.getZoom(), -0.5), duration: 0.8 });
    } else if (isRegion(o)) {
      var b = L.latLngBounds(o.points.map(function (p) { return toLL(p[0], p[1]); }));
      map.flyToBounds(b, { padding: [60, 60], maxZoom: 0, duration: 0.8 });
    } else {
      map.flyTo(toLL(o.x, o.y), Math.max(map.getZoom(), -0.5), { duration: 0.8 });
    }
  }

  // ---------- Поиск ----------
  var search = document.getElementById('search');
  var results = document.getElementById('search-results');
  var found = [], active = -1;

  function runSearch() {
    var q = norm(search.value.trim());
    if (!q) { results.hidden = true; return; }
    var all = DATA.regions.concat(DATA.places, DATA.layers).filter(isVisible);
    found = all.filter(function (o) { return norm(o.name).indexOf(q) !== -1; })
      .sort(function (a, b) { return norm(a.name).indexOf(q) - norm(b.name).indexOf(q); })
      .slice(0, 12);
    active = found.length ? 0 : -1;
    drawResults();
  }
  function drawResults() {
    if (!found.length) {
      results.innerHTML = '<li><small>Ничего не нашлось</small></li>';
    } else {
      results.innerHTML = found.map(function (o, i) {
        return '<li data-i="' + i + '" class="' + (i === active ? 'active' : '') + '"><span>' + esc(o.name) +
          '</span><small>' + esc(typeOf(o)) + '</small></li>';
      }).join('');
    }
    results.hidden = false;
  }
  function pick(i) {
    var o = found[i];
    if (!o) return;
    results.hidden = true;
    search.value = o.name;
    search.blur();
    select(o, true);
  }
  search.addEventListener('input', runSearch);
  search.addEventListener('focus', function () { if (search.value) runSearch(); });
  search.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { active = Math.min(found.length - 1, active + 1); drawResults(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); drawResults(); e.preventDefault(); }
    else if (e.key === 'Enter') { pick(active); }
    else if (e.key === 'Escape') { results.hidden = true; search.blur(); }
  });
  results.addEventListener('mousedown', function (e) {
    var li = e.target.closest('li[data-i]');
    if (li) { e.preventDefault(); pick(+li.getAttribute('data-i')); }
  });
  search.addEventListener('blur', function () { setTimeout(function () { results.hidden = true; }, 150); });

  // ---------- Настройки слоёв ----------
  var controls = document.getElementById('controls');
  function medals() { return Array.from(document.getElementById('controls-body').children).filter(function (el) { return !el.hidden; }); }
  function medalsIn(list) {
    if (controls.classList.contains('collapsed')) return;
    list.forEach(function (el, i) {
      play(el, [{ opacity: 0, transform: 'translateY(-16px) scale(.7)' }, { opacity: 1, transform: 'none' }], 260, i * 45);
    });
  }
  function bindOpt(id, key, after) {
    var el = document.getElementById(id);
    el.checked = !!settings[key];
    el.addEventListener('change', function () { settings[key] = el.checked; saveSettings(); after(); });
  }
  bindOpt('opt-regions', 'regions', applyLayerVisibility);
  bindOpt('opt-towns', 'towns', applyLayerVisibility);
  bindOpt('opt-landmarks', 'landmarks', applyLayerVisibility);
  ['faction', 'danger', 'rumor', 'quest', 'pin'].forEach(function (k) {
    bindOpt('opt-' + k, k, function () {
      if (selected && selected.layer === k && !settings[k]) closePanel();
      App.onToggle(k);
    });
  });
  function showLayer(k) {
    settings[k] = document.getElementById('opt-' + k).checked = true;
    saveSettings();
    if (App.onRender) App.onRender();
  }
  bindOpt('opt-master', 'master', redraw);
  function redraw() {
    render();
    if (selected) { if (isVisible(selected)) refreshPanel(); else closePanel(); }
  }
  function refreshPanel() {
    if (panel.hidden || !selected) return;
    var top = panel.scrollTop;
    openPanel(selected, true);
    panel.scrollTop = top;
  }
  // Кнопки мастера видны только после входа.
  function setMaster(v) {
    App.master = v;
    var fresh = Array.from(document.querySelectorAll('[data-master]')).filter(function (el) { return el.hidden && v; });
    document.querySelectorAll('[data-master]').forEach(function (el) { el.hidden = !v; });
    medalsIn(fresh);
    redraw();
  }
  function showMaster() {
    settings.master = document.getElementById('opt-master').checked = true;
    saveSettings();
  }
  // Свежие данные из базы: меняем содержимое, а открытое место и положение карты оставляем.
  function replaceData(regions, places, layers) {
    if (JSON.stringify([regions, places, layers]) === JSON.stringify([DATA.regions, DATA.places, DATA.layers])) return;
    var id = selected && selected.id;
    DATA.regions = regions;
    DATA.places = places;
    DATA.layers = layers;
    if (id) { selected = findById(id); if (!selected) closePanel(); }
    redraw();
  }
  // Ссылка вида index.html#hisetsu сразу открывает место.
  function openHash() {
    if (selected || location.hash.length < 2) return;
    var o = null;
    try { o = findById(decodeURIComponent(location.hash.slice(1))); } catch (e) {}
    if (o && isVisible(o) && !editMode) select(o, true);
  }
  var saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch (e) {}
  if (!saved && window.innerWidth <= 700) settings.collapsed = true; // на телефоне меню сначала свёрнуто
  if (settings.collapsed) controls.classList.add('collapsed');
  medalsIn(medals());
  document.getElementById('controls-toggle').addEventListener('click', function () {
    settings.collapsed = !controls.classList.contains('collapsed');
    var all = medals();
    stopOut(controls, all);
    if (settings.collapsed) playOut(controls, all, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px) scale(.8)' }], 150);
    controls.classList.toggle('collapsed', settings.collapsed);
    if (!settings.collapsed) medalsIn(all);
    saveSettings();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !panel.hidden && document.activeElement === document.body) closePanel();
  });

  function toast(text) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }

  // ---------- Доступ для редактора ----------
  var App = window.ElterionApp = {
    master: false, setMaster: setMaster, showMaster: showMaster, replaceData: replaceData, openHash: openHash,
    map: map, sheet: sheet, props: props, data: DATA, toLL: toLL, fromLL: fromLL, esc: esc,
    render: render, select: select, openPanel: openPanel, refreshPanel: refreshPanel, closePanel: closePanel,
    findById: findById, isRegion: isRegion, isVisible: isVisible, toast: toast,
    labelBand: labelBand, hasLabel: hasLabel,
    setInteractive: function (v) { interactive = v; render(); },
    setEditMode: function (v) { editMode = v; interactive = true; render(); },
    sound: Object.assign(function () { return { stop: function () {} }; }, { song: function () {} }), // настоящий звук подключает sound.js
    play: play, SPRING: SPRING, calm: calm, pointInPoly: pointInPoly, setHovered: setHovered, showLayer: showLayer, settings: settings,
    draftId: null, // этот объект сейчас открыт в редакторе, слой его не рисует
    onObjectClick: null,
    get selected() { return selected; }, get editMode() { return editMode; }, get interactive() { return interactive; }
  };

  render();
  // Ширина текста известна только после загрузки шрифтов, поэтому перерисовываем.
  if (document.fonts) Promise.all([document.fonts.load('40px "Ruslan Display"', 'Жя'), document.fonts.load('40px Philosopher', 'Жя')]).then(render, function () {});

  setTimeout(openHash, 300);
})();
