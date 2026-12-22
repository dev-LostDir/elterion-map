/* Слои поверх карты: знамёна фракций, опасные зоны, слухи и задания. */
(function () {
  'use strict';

  var App = window.ElterionApp;
  if (!App || !window.L) return;
  var map = App.map, DATA = App.data, esc = App.esc;
  var W = DATA.image.width, H = DATA.image.height;
  var EMPTY = { faction: 'Фракций пока нет', danger: 'Опасных зон пока нет', rumor: 'Слухов пока нет', quest: 'Заданий пока нет', pin: 'Заметок игроков пока нет' };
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
    claw: '<path class="ln" d="M-15-18Q-13 4-19 20M0-20Q2 2-3 21M15-18Q18 4 13 20"/>',
    eclipse: '<path class="ln" style="stroke-width:3" d="M0-21A21 21 0 1 1 0 21A21 21 0 1 1 0-21Z"/><path fill-rule="evenodd" d="M0-16A16 16 0 1 1 0 16A16 16 0 1 1 0-16ZM-4-12A11.500 11.500 0 1 0-4 11A11.500 11.500 0 1 0-4-12Z"/><path d="M-4-7A4 4 0 0 1-2 0L0 7H-8L-6 0A4 4 0 0 1-4-7Z"/>',
    flame: '<path fill-rule="evenodd" d="M2-23C4-12 16-8 16 6C16 16 9 22 0 22C-9 22-16 16-16 6C-16-2-10-6-9-13C-5-11-3-8-3-5C1-9 3-15 2-23ZM0 17C-5 17-7 13-6 9C-5 5-1 4 0-1C3 4 6 6 6 11C6 15 3 17 0 17Z"/>',
    drop: '<path d="M0-23C7-10 15-3 15 7A15 15 0 0 1-15 7C-15-3-7-10 0-23Z"/>',
    snow: '<g transform="rotate(0)"><path class="ln" style="stroke-width:3.5" d="M0 0V-21M-6-19L0-12L6-19"/></g><g transform="rotate(60)"><path class="ln" style="stroke-width:3.5" d="M0 0V-21M-6-19L0-12L6-19"/></g><g transform="rotate(120)"><path class="ln" style="stroke-width:3.5" d="M0 0V-21M-6-19L0-12L6-19"/></g><g transform="rotate(180)"><path class="ln" style="stroke-width:3.5" d="M0 0V-21M-6-19L0-12L6-19"/></g><g transform="rotate(240)"><path class="ln" style="stroke-width:3.5" d="M0 0V-21M-6-19L0-12L6-19"/></g><g transform="rotate(300)"><path class="ln" style="stroke-width:3.5" d="M0 0V-21M-6-19L0-12L6-19"/></g>',
    bolt: '<path d="M5-23L-14 4H-2L-6 23L14-5H2Z"/>',
    mountain: '<path fill-rule="evenodd" d="M-24 18L-7-17L2 1L8-8L24 18ZM-7-7L-12 4L-7 1L-3 4Z"/>',
    shield: '<path fill-rule="evenodd" d="M0-22L18-16V0C18 12 9 19 0 23C-9 19-18 12-18 0V-16ZM-11-1L0-11L11-1V8L0-2L-11 8Z"/>',
    swords: '<g transform="rotate(45)"><path d="M-3 9V-18L0-25L3-18V9H10V14H3V24H-3V14H-10V9Z"/></g><g transform="rotate(-45)"><path d="M-3 9V-18L0-25L3-18V9H10V14H3V24H-3V14H-10V9Z"/></g>',
    axe: '<path d="M-3-23H3V23H-3Z"/><path d="M2-15Q11-13 18-20Q25-7 18 7Q11-1 2-3Z"/><g transform="scale(-1 1)"><path d="M2-15Q11-13 18-20Q25-7 18 7Q11-1 2-3Z"/></g>',
    hammer: '<g transform="rotate(38)"><path d="M-14-22H8L17-13L8-5H-14ZM-3-5H3V25H-3Z"/></g>',
    bow: '<path class="ln" style="stroke-width:5" d="M-7-21Q21 0-7 21"/><path class="ln" style="stroke-width:2" d="M-7-21V21"/><path class="ln" style="stroke-width:3" d="M-20 0H14"/><path d="M23 0L12-6V6Z"/>',
    trident: '<path class="ln" style="stroke-width:5" d="M0 21V-14M-14-12V-8Q-14 3 0 3Q14 3 14-8V-12"/><path d="M0-24L6-13H-6ZM-14-21L-8-10H-20ZM14-21L20-10H8Z"/>',
    anchor: '<path class="ln" style="stroke-width:5" d="M0-10V19M-9-5H9M-19 4Q-17 19 0 19Q17 19 19 4"/><circle class="ln" style="stroke-width:4" cy="-16" r="5"/>',
    ship: '<path d="M-22 8H22L15 20H-15ZM-2-23H2V9H-2ZM5-18Q19-8 18 4H5ZM-5-14Q-17-6-17 4H-5Z"/>',
    key: '<path class="ln" style="stroke-width:5" d="M0-2V20M1 19H9M1 11H7"/><circle class="ln" style="stroke-width:5" cy="-12" r="8"/>',
    eye: '<path fill-rule="evenodd" d="M-24 0Q0-26 24 0Q0 26-24 0ZM0-9A9 9 0 1 0 0 9A9 9 0 1 0 0-9Z"/><circle r="5"/>',
    hand: '<path class="ln" style="stroke-width:6" d="M-12 4V-10M-4 2V-18M4 2V-18M12 4V-12M14 14L21 3"/><path d="M-15 1H15V9Q14 22 0 22Q-14 22-15 9Z"/>',
    skull: '<path fill-rule="evenodd" d="M0-22C-15-22-21-11-20-1C-19 6-14 8-12 10V20H12V10C14 8 19 6 20-1C21-11 15-22 0-22ZM-8-9A5.500 5.500 0 1 0-8 2A5.500 5.500 0 1 0-8-9ZM8-9A5.500 5.500 0 1 0 8 2A5.500 5.500 0 1 0 8-9ZM0 4L-3 10H3ZM-5 15H-3V20H-5ZM3 15H5V20H3Z"/>',
    wolf: '<path fill-rule="evenodd" d="M-18-23L-7-12H7L18-23L20-2L11 8L5 21H-5L-11 8L-20-2ZM-12-4L-3 1L-9 3ZM12-4L3 1L9 3Z"/>',
    bull: '<path fill-rule="evenodd" d="M-10-7H10L7 14Q0 24-7 14ZM-7-1L-2 3L-6 5ZM7-1L2 3L6 5Z"/><path d="M9-7C18-7 20-14 18-22C27-12 24 4 9 4Z"/><g transform="scale(-1 1)"><path d="M9-7C18-7 20-14 18-22C27-12 24 4 9 4Z"/></g>',
    eagle: '<path d="M0-22L5-16L3-9Q12-19 24-17Q22-3 9 5L5 8L9 21L0 16L-9 21L-5 8L-9 5Q-22-3-24-17Q-12-19-3-9L-4-16Z"/>',
    snake: '<path class="ln" d="M10-15Q-6-24-10-13Q-12-4 1 0Q16 4 11 14Q4 22-16 18"/><path d="M6-21Q19-22 22-12Q14-7 5-11Z"/>',
    fish: '<path fill-rule="evenodd" d="M-23 0Q-6-18 10-3L22-13V13L10 3Q-6 18-23 0ZM-12-5A3 3 0 1 0-12 1A3 3 0 1 0-12-5Z"/>',
    spider: '<circle cy="6" r="9"/><circle cy="-6" r="5.500"/><path class="ln" style="stroke-width:3" d="M4-6L13-12L12-21M5-3L16-5L22-13M6 2L16 4L22 13M6 6L13 12L13 22"/><g transform="scale(-1 1)"><path class="ln" style="stroke-width:3" d="M4-6L13-12L12-21M5-3L16-5L22-13M6 2L16 4L22 13M6 6L13 12L13 22"/></g>',
    paw: '<path d="M0-1C8-1 15 8 14 15C13 22 5 19 0 19C-5 19-13 22-14 15C-15 8-8-1 0-1Z"/><ellipse cx="-17" cy="-3" rx="4.500" ry="6.500" transform="rotate(-25 -17 -3)"/><ellipse cx="-7" cy="-14" rx="4.500" ry="6.500" transform="rotate(-8 -7 -14)"/><ellipse cx="7" cy="-14" rx="4.500" ry="6.500" transform="rotate(8 7 -14)"/><ellipse cx="17" cy="-3" rx="4.500" ry="6.500" transform="rotate(25 17 -3)"/>',
    leaf: '<path fill-rule="evenodd" d="M19-21C-9-21-21-6-14 11L-21 19L-17 23L-10 15C8 19 21 5 19-21ZM-9 8L9-13L11-11L-6 11Z"/>',
    flower: '<g transform="rotate(0)"><circle cy="-13" r="7.500"/></g><g transform="rotate(72)"><circle cy="-13" r="7.500"/></g><g transform="rotate(144)"><circle cy="-13" r="7.500"/></g><g transform="rotate(216)"><circle cy="-13" r="7.500"/></g><g transform="rotate(288)"><circle cy="-13" r="7.500"/></g><circle r="4"/>',
    wheat: '<path class="ln" style="stroke-width:3" d="M0 22V-8"/><ellipse cy="-17" rx="4" ry="7"/><ellipse cx="8" cy="-9" rx="3.600" ry="7" transform="rotate(35 8 -9)"/><ellipse cx="8" cy="1" rx="3.600" ry="7" transform="rotate(35 8 1)"/><ellipse cx="8" cy="11" rx="3.600" ry="7" transform="rotate(35 8 11)"/><g transform="scale(-1 1)"><ellipse cx="8" cy="-9" rx="3.600" ry="7" transform="rotate(35 8 -9)"/><ellipse cx="8" cy="1" rx="3.600" ry="7" transform="rotate(35 8 1)"/><ellipse cx="8" cy="11" rx="3.600" ry="7" transform="rotate(35 8 11)"/></g>',
    gem: '<path fill-rule="evenodd" d="M-12-19H12L23-6L0 22L-23-6ZM-8-4L0 12L8-4Z"/>',
    chalice: '<path d="M-14-22H14C14-7 9 0 3 2V14H11V21H-11V14H-3V2C-9 0-14-7-14-22Z"/>',
    scales: '<path class="ln" style="stroke-width:4" d="M0-21V19M-9 20H9M-17-14H17"/><path class="ln" style="stroke-width:2" d="M-17-14L-23 3M-17-14L-11 3M17-14L23 3M17-14L11 3"/><path d="M-25 3H-9A8 8 0 0 1-25 3ZM9 3H25A8 8 0 0 1 9 3Z"/>',
    book: '<path d="M-23-15Q-10-20-2-13V18Q-10 11-23 15ZM23-15Q10-20 2-13V18Q10 11 23 15Z"/>',
    gear: '<g transform="rotate(0)"><path d="M-4-22H4L5-12H-5Z"/></g><g transform="rotate(45)"><path d="M-4-22H4L5-12H-5Z"/></g><g transform="rotate(90)"><path d="M-4-22H4L5-12H-5Z"/></g><g transform="rotate(135)"><path d="M-4-22H4L5-12H-5Z"/></g><g transform="rotate(180)"><path d="M-4-22H4L5-12H-5Z"/></g><g transform="rotate(225)"><path d="M-4-22H4L5-12H-5Z"/></g><g transform="rotate(270)"><path d="M-4-22H4L5-12H-5Z"/></g><g transform="rotate(315)"><path d="M-4-22H4L5-12H-5Z"/></g><circle class="ln" style="stroke-width:7" r="11"/>',
    hourglass: '<path d="M-16-23H16V-17H-16ZM-16 17H16V23H-16ZM-12-14H12Q11-4 2 0Q11 4 12 14H-12Q-11 4-2 0Q-11-4-12-14Z"/>',
    horseshoe: '<path class="ln" style="stroke-width:8" d="M-11 18Q-25-19 0-19Q25-19 11 18"/>'
  };
  var SIGN_NAMES = {
    sun: 'Солнце', crown: 'Корона', tower: 'Башня', sword: 'Меч', star: 'Звезда', moon: 'Месяц', tree: 'Дерево', wave: 'Волны',
    claw: 'Когти', eclipse: 'Затмение', flame: 'Пламя', drop: 'Капля', snow: 'Снежинка', bolt: 'Молния', mountain: 'Горы', shield: 'Щит',
    swords: 'Скрещённые мечи', axe: 'Секира', hammer: 'Молот', bow: 'Лук', trident: 'Трезубец', anchor: 'Якорь', ship: 'Корабль', key: 'Ключ',
    eye: 'Глаз', hand: 'Ладонь', skull: 'Череп', wolf: 'Волк', bull: 'Бык', eagle: 'Орёл', snake: 'Змея', fish: 'Рыба',
    spider: 'Паук', paw: 'Лапа', leaf: 'Лист', flower: 'Цветок', wheat: 'Колос', gem: 'Самоцвет', chalice: 'Кубок', scales: 'Весы',
    book: 'Книга', gear: 'Шестерня', hourglass: 'Песочные часы', horseshoe: 'Подкова'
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
    if (o.layer === 'pin') return svg('-60 -60 120 120', '<g transform="rotate(-2)"><path d="M-52-44H52V34L38 52H-52Z" fill="#e6d8ea" stroke="#3a2714" stroke-width="5" stroke-linejoin="round"/>' +
      '<path d="M-34 24H34M-34 38H14" stroke="#8b7352" stroke-width="5"/><path d="M-19 13C-15-8 0-25 23-27C21-8 8 6-9 5" fill="#6a3f86"/><path d="M-19 13C-10-2 2-12 13-18" fill="none" stroke="#e6d8ea" stroke-width="3"/>' +
      '<path d="M-24 16L-13 3" stroke="#6a3f86" stroke-width="5" stroke-linecap="round"/><circle cy="-43" r="12" fill="#a56cc4" stroke="#24150c" stroke-width="4"/></g>');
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
    var list = DATA.layers.filter(function (o) { return App.settings[o.layer] && App.isVisible(o) && o.id !== App.draftId && !(edit && o.layer === 'pin'); });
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
    if (o.layer === 'pin') return 'Заметка ' + (o.by || 'игрока');
    if (o.layer === 'quest') return 'Задание · ' + (STATUS[o.status] || STATUS['new'])[0].toLowerCase();
    var n = level(o);
    return n === 4 ? 'Особо опасная зона' : 'Опасная зона · угроза ' + n + ' из 3';
  }

  Object.assign(App, {
    layerType: typeOf, layerIcon: icon, layerCenter: center, signs: Object.keys(SIGNS), signNames: SIGN_NAMES, signSvg: signSvg, questStatus: STATUS,
    onRender: render, onFocus: function (a, b) { showLands([a, b]); },
    onToggle: function (kind) {
      render();
      if (App.settings[kind] && !DATA.layers.some(function (o) { return o.layer === kind && App.isVisible(o); }))
        App.toast(EMPTY[kind] + (App.master && kind !== 'pin' ? '. Добавь в редакторе' : ''));
    },
    layerBounds: function (o) {
      return L.latLngBounds((o.points || []).concat(spots(o)).map(function (p) { return App.toLL(p[0], p[1]); }));
    }
  });
  render();
})();
