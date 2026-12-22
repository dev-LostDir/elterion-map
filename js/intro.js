/* Заставка: карта раскатывается на столе двумя валиками от середины, потом в углы вбиваются кинжалы.
   Показывается при каждом открытии сайта. Включает её строчка в начале index.html (класс intro). */
(function () {
  'use strict';
  var App = window.ElterionApp, html = document.documentElement;
  if (!html.classList.contains('intro')) return;
  if (!App || !App.sheet) { html.classList.remove('intro'); return; }

  // Всё в координатах карты. LEFT…BOTTOM — края бумаги, лист с тенью чуть больше.
  var LEFT = -131, TOP = -131, RIGHT = 4227, BOTTOM = 3202, MID = (LEFT + RIGHT) / 2, SHEET = [-260, 4356];
  var FADE = 0.55, ROLL = 2.1, PAUSE = 0.3, FLY = 0.2, STEP = 0.3, REST = 0.9;
  // Кинжалы в порядке ударов: рамка картинки на карте, где остриё (доли рамки), куда смотрит рукоять
  var BLADES = [
    { id: 'dagger1', box: [-668, -413, 172, 272], tip: [0.852, 0.671], out: [-0.56, -0.83] },
    { id: 'dagger2', box: [3888, -350, 4428, 355], tip: [0.309, 0.567], out: [0.67, -0.74] },
    { id: 'dagger4', box: [3873, 2900, 4411, 3763], tip: [0.323, 0.147], out: [0.876, 0.48] },
    { id: 'dagger3', box: [-520, 2929, 180, 3659], tip: [0.819, 0.132], out: [-0.76, 0.65] }];
  var hits = BLADES.map(function (b, i) { return FADE + ROLL + PAUSE + FLY + i * STEP; });
  var END = hits[3] + REST;

  var map = App.map, box = map.getContainer(), panes = map.getPane('mapPane');
  map.createPane('intro').style.zIndex = 401;
  var zero = map.latLngToLayerPoint(App.toLL(0, 0)), k = (map.latLngToLayerPoint(App.toLL(4096, 0)).x - zero.x) / 4096;
  var rolls = [0, 1].map(function () {
    var e = L.DomUtil.create('div', 'intro-roll', map.getPane('intro'));
    e.appendChild(document.createElement('i'));
    e.style.top = zero.y + (TOP - 18) * k + 'px';
    e.style.height = (BOTTOM - TOP + 36) * k + 'px';
    e.style.backgroundSize = 2700 * k + 'px ' + 2100 * k + 'px';
    e.style.boxShadow = -42 * k + 'px ' + 60 * k + 'px ' + 84 * k + 'px rgba(0,0,0,.8), 0 0 ' + 15 * k + 'px #000';
    return e;
  });
  var cover = L.DomUtil.create('div', 'intro-cover', box), dark = L.DomUtil.create('div', 'intro-dark', cover);
  var dust = L.DomUtil.create('canvas', '', cover), ctx = dust.getContext('2d');
  dust.width = box.clientWidth; dust.height = box.clientHeight;
  BLADES.forEach(function (b) {
    b.el = App.props[b.id].getElement();
    b.x = b.box[0] + (b.box[2] - b.box[0]) * b.tip[0];
    b.y = b.box[1] + (b.box[3] - b.box[1]) * b.tip[1];
    // Leaflet ставит картинку через transform, поэтому двигаем отдельными свойствами вокруг острия
    b.el.style.transformOrigin = zero.x + b.x * k + 'px ' + (zero.y + b.y * k) + 'px';
  });
  var noise = [];
  for (var i = 0; i < 24; i++) noise.push(Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1);

  function part(t, from, len) { return Math.min(1, Math.max(0, (t - from) / len)); }
  function smooth(t) { return t * t * (3 - 2 * t); }

  function drawRoll(e, x, r, turn) {
    e.style.display = r * k < 0.5 ? 'none' : 'block';
    e.style.left = zero.x + (x - r) * k + 'px';
    e.style.width = 2 * r * k + 'px';
    e.style.backgroundPosition = turn * k + 'px 0';
  }
  function clip(img, x0, x1, a, b) { // показать от a до b у картинки, занимающей x0…x1
    var l = (a - x0) / (x1 - x0) * 100, r = (x1 - b) / (x1 - x0) * 100;
    img.style.clipPath = 'inset(0 ' + Math.max(0, r) + '% 0 ' + Math.max(0, l) + '%)';
  }

  function draw(t) {
    dark.style.opacity = 1 - smooth(part(t, 0, 0.5));
    // Валики расходятся и тоньшают, пока бумага не кончится
    var q = smooth(part(t, FADE, ROLL)), half = (RIGHT - LEFT) / 2 * q, rest = (1 - q) * 0.62;
    var r = 155 * Math.sqrt(rest) + 27 * Math.min(1, rest * 14), a = MID - half - r * 0.75, b = MID + half + r * 0.75;
    drawRoll(rolls[0], a, r, half * 0.9);
    drawRoll(rolls[1], b, r, -half * 0.9);
    var edge = q > 0.985 ? 130 : 0; // под конец открываем рваный край и тень
    clip(App.sheet.paper.getElement(), SHEET[0], SHEET[1], a - edge, b + edge);
    clip(App.sheet.map.getElement(), 0, 4096, a - edge, b + edge);

    var sx = 0, sy = 0, c = map.latLngToContainerPoint(App.toLL(0, 0));
    ctx.clearRect(0, 0, dust.width, dust.height);
    BLADES.forEach(function (d, i) {
      var p = part(t, hits[i] - FLY, FLY), s = t - hits[i], st = d.el.style;
      st.visibility = p > 0 ? 'visible' : 'hidden';
      if (p < 1) { // летит вниз остриём
        var far = 1290 * (1 - p * p * p) * k;
        st.opacity = Math.min(1, p * 3);
        st.translate = d.out[0] * far + 'px ' + d.out[1] * far + 'px';
        st.scale = 1 + 0.9 * (1 - p * p * p);
        st.rotate = '0deg';
        return;
      }
      st.opacity = 1; st.translate = '0px 0px'; st.scale = 1;
      st.rotate = 3.4 * Math.exp(-s * 7) * Math.sin(s * 62) + 'deg'; // дрожит в столе
      if (s < 0.35) {
        var hit = 29 * k * Math.exp(-s * 13);
        sx -= hit * Math.sin(s * 90) * d.out[0]; sy -= hit * Math.cos(s * 84) * d.out[1];
      }
      if (s < 0.75) for (var j = 0; j < 16; j++) { // пыль и щепки
        var n = noise[(j * 5 + i * 3) % 24], m = noise[(j * 7 + i) % 24], an = j / 16 * 6.283 + n, fade = 1 - s / 0.75;
        var l = (78 + m * 210) * (1 - fade * fade * fade), x = c.x + (d.x + Math.cos(an) * l) * k, y = c.y + (d.y + Math.sin(an) * l * 0.8 - s * 42) * k;
        ctx.fillStyle = j % 4 ? 'rgba(206,176,128,' + 0.34 * fade + ')' : 'rgba(70,40,18,' + 0.95 * fade + ')';
        ctx.beginPath();
        if (j % 4) ctx.arc(x, y, (18 + 54 * s + n * 30) * k, 0, 7); else ctx.rect(x, y, (18 + n * 18) * k, 9.6 * k);
        ctx.fill();
      }
    });
    panes.style.translate = sx + 'px ' + sy + 'px';
  }

  var done = false;
  function finish() {
    if (done) return;
    done = true;
    window.removeEventListener('keydown', skip, true);
    panes.style.translate = '';
    [App.sheet.paper, App.sheet.map].forEach(function (o) { o.getElement().style.clipPath = ''; });
    BLADES.forEach(function (b) { ['visibility', 'opacity', 'translate', 'scale', 'rotate', 'transformOrigin'].forEach(function (p) { b.el.style[p] = ''; }); });
    rolls.concat(cover).forEach(function (e) { e.remove(); });
    // Названия, метки и кнопки проявляются плавно
    html.classList.add('intro-out');
    html.classList.remove('intro');
    setTimeout(function () { html.classList.remove('intro-out'); }, 900);
  }
  function skip(e) {
    if (e.type === 'keydown' && (e.ctrlKey || e.altKey || e.metaKey || /^(Control|Alt|Meta|Shift|F\d+)$/.test(e.key))) return;
    e.preventDefault(); e.stopPropagation();
    finish();
  }
  // После нажатия не даём щелчку дойти до карты
  cover.addEventListener('click', skip);
  ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'dblclick'].forEach(function (n) { cover.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'wheel') skip(e); }, { passive: false }); });
  window.addEventListener('keydown', skip, true);

  function ready(layers) {
    return Promise.all(layers.map(function (o) { var i = o.getElement ? o.getElement() : o; return i.decode().catch(function () {}); }));
  }
  var back = new Image(); back.src = 'assets/table/back.webp';
  var all = false, t = 0, last = 0;
  draw(0);
  ready([App.sheet.table, back]).then(function () {
    last = performance.now();
    requestAnimationFrame(frame);
  });
  ready([App.sheet.paper, App.sheet.map].concat(BLADES.map(function (b) { return App.props[b.id]; }))).then(function () { all = true; });
  setTimeout(function () { if (!all) finish(); }, 20000); // связь слишком медленная: показываем карту как есть
  function frame(now) {
    if (done) return;
    t += Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    if (!all) t = Math.min(t, FADE); // карта ещё грузится: свиток ждёт на столе
    try { draw(t); } catch (e) { finish(); throw e; }
    if (t < END) requestAnimationFrame(frame); else finish();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden && t > 0) finish(); });
})();
