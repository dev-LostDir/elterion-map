/* Путь отряда: метка, линия до цели, поиск дороги и расчёт дней. Меняет путь только мастер. */
(function () {
  'use strict';

  var App = window.ElterionApp, DB = window.ElterionDB, NET = window.MAP_ROADS;
  if (!App || !DB || !NET) return;
  var map = App.map, esc = App.esc;
  var LAND = 3250; // ширина материка в пикселях карты, от неё считается масштаб
  var DEF = { days: 32, pace: 1, path: 75, off: 50, pass: 35, sea: 200 };
  var KIND = { road: 'тракт', path: 'просёлок', off: 'бездорожье', pass: 'перевал', sea: 'морем' };

  // Состояние. wps: точки пути по порядку, k: на какой из них сейчас отряд, old: прежний план после поворота.
  var st = blank();
  var exists = false;       // есть ли отряд в базе
  var dirty = false, saving = false, failed = '', timer = null, rev = 0;
  var active = false;       // открыта панель мастера
  var mode = 'plan';        // plan, start (выбор места отряда), where и to (поворот)
  var sel = -1, drag = false;

  // ---------- Дорожная сеть ----------
  var nodes = [], index = {}, links = [];
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function nodeAt(p) {
    var k = p.map(function (v) { return v.toFixed(1); }).join();
    if (index[k] === undefined) { index[k] = nodes.push(p) - 1; links.push([]); }
    return index[k];
  }
  // Сглаженная кривая через все точки дороги: сами точки сохраняются, поэтому перекрёстки не расходятся.
  function smooth(p) {
    var out = [p[0]];
    for (var i = 0; i < p.length - 1; i++) {
      var a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c, n = Math.max(1, Math.round(dist(b, c) / 14));
      for (var k = 1; k < n; k++) out.push([between(a[0], b[0], c[0], d[0], k / n), between(a[1], b[1], c[1], d[1], k / n)]);
      out.push(c);
    }
    return out;
  }
  function between(a, b, c, d, t) {
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  }
  NET.roads.forEach(function (r) {
    var p = smooth(r[1]);
    for (var i = 1; i < p.length; i++) {
      var a = nodeAt(p[i - 1]), b = nodeAt(p[i]), d = dist(p[i - 1], p[i]);
      if (a === b) continue;
      links[a].push([b, d, r[0]]);
      links[b].push([a, d, r[0]]);
    }
  });
  // В глубине перевала вокруг скалы: сойти с тропы или срезать на неё нельзя.
  var inPass = links.map(function (l) { return l.length > 0 && l.every(function (x) { return x[2] === 'pass'; }); });
  function side(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
  function blocked(a, b) {
    return NET.barriers.some(function (line) {
      for (var i = 1; i < line.length; i++) {
        var c = line[i - 1], d = line[i];
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
      }
      return false;
    });
  }

  function speed(kind) { return kind === 'road' ? 1 : Math.max(5, +st.set[kind] || DEF[kind]) / 100; }
  // Напрямик идут неохотно: при выборе дороги бездорожье считается втрое дольше, в днях этой надбавки нет.
  function offCost(a, b) { return dist(a, b) / speed('off') * 3 + (blocked(a, b) ? 4000 : 0); }

  function joinCost(p, i) { return offCost(p, nodes[i]) + (inPass[i] && dist(p, nodes[i]) > 60 ? 4000 : 0); }

  // Самый быстрый путь: по дорогам, а до них и от них напрямик. Возвращает точки и вид каждого отрезка.
  var memo = {}, memoSize = 0;
  function route(a, b) {
    var key = JSON.stringify([a, b, st.set]);
    if (memo[key]) return memo[key];
    if (++memoSize > 300) { memo = {}; memoSize = 1; }
    var cost = nodes.map(function (n, i) { return joinCost(a, i); }), from = [], kind = [], done = [], heap = [];
    function push(i) {
      var item = [cost[i], i], at = heap.push(item) - 1;
      while (at) {
        var up = (at - 1) >> 1;
        if (heap[up][0] <= item[0]) break;
        heap[at] = heap[up]; at = up;
      }
      heap[at] = item;
    }
    function pop() {
      var top = heap[0], last = heap.pop(), n = heap.length, at = 0;
      if (!n) return top;
      for (;;) {
        var kid = 2 * at + 1;
        if (kid >= n) break;
        if (kid + 1 < n && heap[kid + 1][0] < heap[kid][0]) kid++;
        if (heap[kid][0] >= last[0]) break;
        heap[at] = heap[kid]; at = kid;
      }
      heap[at] = last;
      return top;
    }
    nodes.forEach(function (n, i) { push(i); });
    while (heap.length) {
      var u = pop()[1];
      if (done[u]) continue;
      done[u] = true;
      links[u].forEach(function (l) {
        var c = cost[u] + l[1] / speed(l[2]);
        if (c < cost[l[0]] - 1e-6) { cost[l[0]] = c; from[l[0]] = u; kind[l[0]] = l[2]; push(l[0]); }
      });
    }
    var best = offCost(a, b), end;
    nodes.forEach(function (n, i) {
      var c = cost[i];
      if (c < best - 1e-6 && (c = cost[i] + joinCost(b, i)) < best - 1e-6) { best = c; end = i; }
    });
    var pts = [b], kinds = ['off'];
    for (var i = end; i !== undefined; i = from[i]) { pts.unshift(nodes[i]); kinds.unshift(kind[i] || 'off'); }
    pts.unshift(a);
    var out = { pts: [a], kinds: [] };
    for (var j = 1; j < pts.length; j++) {
      if (dist(pts[j], out.pts[out.pts.length - 1]) > 0.5) { out.pts.push(pts[j]); out.kinds.push(kinds[j - 1]); }
    }
    return (memo[key] = out);
  }

  // ---------- Загрузка и сохранение ----------
  function blank() { return { wps: [], k: 0, old: null, hide: false, set: Object.assign({}, DEF) }; }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function point(p) { return Array.isArray(p) && p.length === 2 && isFinite(p[0]) && isFinite(p[1]); }
  function read(d) {
    var s = blank();
    if (!d) return s;
    s.wps = (Array.isArray(d.wps) ? d.wps : [d.at]).filter(point);
    s.k = Math.max(0, Math.min(s.wps.length - 1, +d.k || 0));
    if (d.old && point(d.old.from) && Array.isArray(d.old.goals)) s.old = { from: d.old.from, goals: d.old.goals.filter(point) };
    s.hide = !!d.hide;
    Object.keys(DEF).forEach(function (k) { if (d.set && +d.set[k] > 0) s.set[k] = +d.set[k]; });
    return s;
  }

  // Свежие данные из базы. Скрытый путь лежит в секрете мастера, игрокам приходит только место отряда.
  function load(row, secret) {
    if (dirty || drag) return;
    exists = !!row;
    var d = row && row.data;
    if (row && secret) { try { d = JSON.parse(secret); } catch (e) {} }
    var next = read(d);
    if (same(next, st)) return;
    var before = st;
    st = next; mode = active && !st.wps.length ? 'start' : 'plan'; sel = -1;
    draw(); travel(before);
  }

  function change(fn) {
    var before = copy(st);
    fn();
    if (same(before, st)) { draw(); return; }
    dirty = true; rev++; failed = '';
    clearTimeout(timer); timer = setTimeout(save, 200);
    draw(); travel(before);
  }
  async function save() {
    clearTimeout(timer);
    if (saving || !dirty || !st.wps.length) return;
    if (drag) { timer = setTimeout(save, 200); return; }
    saving = true; drawState();
    var mine = rev, full = Object.assign({ name: 'Отряд', at: st.wps[st.k] }, copy(st));
    try {
      await DB.save('party', Object.assign({ id: 'party' }, st.hide ? { name: full.name, at: full.at } : full), st.hide ? JSON.stringify(full) : '', {}, !exists);
      exists = true;
      if (mine === rev) dirty = false; else timer = setTimeout(save, 300);
    } catch (e) {
      var taken = e.code === '23505', gone = e.code === 'P0002';
      if (taken) exists = true;
      if (gone) exists = false;
      if (dirty) {
        failed = e.signedOut || e.code === '42501' ? 'Вход мастера закончился. Войди заново через значок с ключом, путь сохранится сам.' : 'Не сохранилось, пробую ещё раз…';
        timer = setTimeout(save, taken || gone ? 300 : 6000);
      }
    }
    saving = false;
    if (!dirty) failed = '';
    drawState();
  }
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- Слои карты ----------
  // Линия лежит под зонами названий, чтобы места под ней по-прежнему открывались.
  map.createPane('route').style.zIndex = 408;
  map.createPane('party').style.zIndex = 625;
  var svg = L.svg({ pane: 'route', padding: 0.5 });
  function poly(cls, weight, live) {
    return L.polyline([], { pane: 'route', renderer: svg, className: cls, weight: weight, interactive: !!live }).addTo(map);
  }
  var lines = {
    old: poly('route-old', 4), past: poly('route-past', 4),
    wide: poly('route-halo wide', 22), halo: poly('route-halo', 13), base: poly('route-case', 9), dash: poly('route-dash', 4.5),
    grab: poly('route-grab', 26, true)
  };
  var dots = L.layerGroup().addTo(map);
  var FLAG = '<svg viewBox="-8 -54 52 60" aria-hidden="true"><ellipse cy="2" rx="14" ry="4" opacity=".45"/><path d="M0 2V-50" stroke="#2b160c" stroke-width="6" stroke-linecap="round"/><path d="M0 2V-50" stroke="#c79a4b" stroke-width="3" stroke-linecap="round"/><path d="M1-49H41L32-35L41-21H1Z" fill="#8e1f1b" stroke="#2b0b08" stroke-width="2.5"/><circle cx="16" cy="-35" r="8" fill="none" stroke="#f2cf6b" stroke-width="2"/><path d="M19-42A8 8 0 1 0 19-28A9 9 0 0 1 19-42" fill="#f2cf6b"/></svg>';
  var GOAL = '<svg viewBox="-20 -20 40 40" aria-hidden="true"><path d="M-12-12L12 12M12-12L-12 12" stroke="#2b0b08" stroke-width="13" stroke-linecap="round"/><path d="M-12-12L12 12M12-12L-12 12" stroke="#e0473a" stroke-width="7" stroke-linecap="round"/></svg>';
  var party = L.marker([0, 0], { pane: 'party', keyboard: false, zIndexOffset: 500, icon: L.divIcon({ className: 'party-icon', html: FLAG, iconSize: [42, 48], iconAnchor: [6, 45] }) });
  party.bindTooltip('', { className: 'map-tip', direction: 'top', offset: [10, -42], opacity: 1 });

  function ll(p) { return App.toLL(p[0], p[1]); }
  function legs(from, to) { var o = []; for (var i = from; i < to; i++) o.push(route(st.wps[i], st.wps[i + 1])); return o; }
  function join(ls) { return ls.reduce(function (o, l) { return o.concat(o.length ? l.pts.slice(1) : l.pts); }, []).map(ll); }
  function setLine(line) { ['wide', 'halo', 'base', 'dash'].forEach(function (k) { lines[k].setLatLngs(line); }); }

  // ---------- Дни ----------
  function count(ls) {
    var perDay = LAND / st.set.days * st.set.pace, by = {}, all = 0;
    ls.forEach(function (l) {
      l.kinds.forEach(function (k, i) {
        var d = dist(l.pts[i], l.pts[i + 1]) / speed(k) / perDay;
        by[k] = (by[k] || 0) + d; all += d;
      });
    });
    return { all: all, by: by };
  }
  function days(v) {
    if (v < 0.25) return 'меньше полудня';
    var h = Math.round(v * 2) / 2, n = Math.floor(h), t = n % 100, o = n % 10;
    if (h === 0.5) return 'полдня';
    if (h !== n) return n + ',5 дня';
    return n + ' ' + (t > 10 && t < 15 ? 'дней' : o === 1 ? 'день' : o > 1 && o < 5 ? 'дня' : 'дней');
  }
  function placeName(p) {
    var best = '', d = 60;
    App.data.places.forEach(function (o) {
      var v = dist([o.x, o.y], p);
      if (v < d && App.isVisible(o)) { d = v; best = o.name; }
    });
    return best;
  }

  // ---------- Рисование ----------
  function draw() {
    var n = st.wps.length, ahead = legs(st.k, n - 1), line = join(ahead), canEdit = active && mode === 'plan';
    setLine(line);
    lines.grab.setLatLngs(canEdit ? line : []);
    lines.past.setLatLngs(join(legs(0, st.k)));
    lines.old.setLatLngs(st.old ? join(st.old.goals.map(function (g, i) { return route(i ? st.old.goals[i - 1] : st.old.from, g); })) : []);
    dots.clearLayers();
    if (n > 1) st.wps.forEach(function (w, i) { if (i !== st.k && (i || active)) addDot(w, i, n, canEdit && i > st.k, ahead); });
    stopTravel();
    if (n) {
      party.setLatLng(ll(st.wps[st.k])).addTo(map);
      var here = placeName(st.wps[st.k]), to = n - 1 > st.k ? placeName(st.wps[n - 1]) : '';
      party.setTooltipContent('<b>Отряд</b>' + (here || to ? '<br>' + esc(here || 'в дороге') + (to ? ' → ' + esc(to) : '') : ''));
    } else party.remove();
    drawPanel();
  }
  function addDot(w, i, n, can, ahead) {
    var goal = i === n - 1, passed = i < st.k;
    var m = L.marker(ll(w), {
      pane: 'party', draggable: can, interactive: can, keyboard: can,
      icon: L.divIcon({
        className: 'way-icon' + (goal ? ' goal' : '') + (passed ? ' passed' : '') + (i === sel ? ' picked' : ''),
        html: goal ? GOAL : '<i>' + (i || '') + '</i>', iconSize: [32, 32]
      })
    }).addTo(dots);
    if (goal) m.bindTooltip(esc(days(count(ahead).all)), { permanent: true, direction: 'bottom', offset: [0, 14], className: 'route-days', pane: 'party' });
    if (!can) return;
    m.on('click', function (e) { L.DomEvent.stop(e); sel = sel === i ? -1 : i; draw(); });
    m.on('dragstart', function () { drag = true; });
    m.on('drag', function () { preview(i, App.fromLL(m.getLatLng())); });
    m.on('dragend', function () {
      var p = App.fromLL(m.getLatLng());
      drag = false; sel = -1;
      change(function () { st.wps[i] = snap(p); });
    });
  }
  // Пока точку тащат, меняется только линия.
  function preview(i, p) {
    var keep = st.wps[i];
    st.wps[i] = p;
    setLine(join(legs(st.k, st.wps.length - 1)));
    st.wps[i] = keep;
  }

  // Метка проезжает по дороге, если старое и новое место лежат на одном пути.
  var ride = 0;
  function stopTravel() { cancelAnimationFrame(ride); ride = 0; }
  function wayBetween(w, i, b) {
    var j = -1;
    w.forEach(function (p, x) { if (same(p, b) && (j < 0 || Math.abs(x - i) < Math.abs(j - i))) j = x; });
    if (i < 0 || j < 0 || i === j) return null;
    var way = [];
    for (var x = Math.min(i, j); x < Math.max(i, j); x++) way = way.concat(route(w[x], w[x + 1]).pts);
    return i > j ? way.reverse() : way;
  }
  function travel(before) {
    if (!before.wps.length || !st.wps.length) return;
    var a = before.wps[before.k], b = st.wps[st.k];
    if (same(a, b) || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var way = wayBetween(before.wps, before.k, b) || wayBetween(st.wps, st.wps.findIndex(function (p) { return same(p, a); }), b);
    if (!way) return;
    var len = [0];
    for (var i = 1; i < way.length; i++) len.push(len[i - 1] + dist(way[i], way[i - 1]));
    var total = len[len.length - 1], time = Math.min(3000, 700 + total * 2), t0 = performance.now(), at = 1;
    (function step(now) {
      var t = Math.max(0, Math.min(1, (now - t0) / time)), s = total * t * t * (3 - 2 * t);
      while (at < len.length - 1 && len[at] < s) at++;
      var u = (s - len[at - 1]) / (len[at] - len[at - 1] || 1), p = way[at - 1], q = way[at];
      party.setLatLng(ll([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]));
      ride = t < 1 ? requestAnimationFrame(step) : 0;
    })(t0);
  }

  // ---------- Выбор точек ----------
  function unitsPerPx() { return 1 / map.getZoomScale(map.getZoom(), 0); }
  function tidy(p) { return p.map(function (v) { return Math.round(v * 10) / 10; }); }
  // Клик рядом с городом попадает в город, рядом с дорогой на дорогу.
  function snap(p) {
    var best = null, d = Infinity;
    App.data.places.forEach(function (o) {
      var v = dist([o.x, o.y], p);
      if (v < d && v < Math.min(60, (o.radius || 40) * 0.8) && App.isVisible(o)) { d = v; best = [o.x, o.y]; }
    });
    if (best) return best;
    d = Math.max(14, 10 * unitsPerPx());
    nodes.forEach(function (n) { var v = dist(n, p); if (v < d) { d = v; best = n; } });
    return tidy(best || p);
  }
  function middle(r) {
    var x = 0, y = 0, a = 0, p = r.points, inside = false, i, j;
    for (i = 0, j = p.length - 1; i < p.length; j = i++) {
      var f = p[j][0] * p[i][1] - p[i][0] * p[j][1];
      a += f; x += (p[j][0] + p[i][0]) * f; y += (p[j][1] + p[i][1]) * f;
    }
    var c = a ? [x / (3 * a), y / (3 * a)] : p[0];
    for (i = 0, j = p.length - 1; i < p.length; j = i++) {
      if ((p[i][1] > c[1]) !== (p[j][1] > c[1]) && c[0] < (p[j][0] - p[i][0]) * (c[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
    }
    if (!inside && App.hasLabel(r)) { var l = r.label.line; c = l[Math.floor(l.length / 2)]; } // середина изогнутого региона бывает мимо него
    return tidy(c);
  }
  // Ближайшая точка оставшегося пути.
  function nearLine(p) {
    var best = { d: Infinity };
    legs(st.k, st.wps.length - 1).forEach(function (l, i) {
      for (var j = 1; j < l.pts.length; j++) {
        var a = l.pts[j - 1], b = l.pts[j], q = dist(a, b);
        var t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (q * q)));
        var c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = dist(p, c);
        if (d < best.d) best = { d: d, p: c, leg: st.k + i };
      }
    });
    return best;
  }

  var lastDrag = 0;
  function click(latlng, obj) {
    if (Date.now() - lastDrag < 300) return;
    if (obj && obj.layer && obj.x === undefined) obj = null; // знамя или опасная зона: берём саму точку под курсором
    var p = App.fromLL(latlng), px = unitsPerPx();
    if (mode === 'where') {
      var hit = nearLine(p);
      if (hit.d > 30 * px) { App.toast('Нажми на саму линию пути'); return; }
      change(function () {
        var at = tidy(hit.p), goals = st.wps.slice(hit.leg + 1);
        st.wps = st.wps.slice(0, hit.leg + 1);
        if (dist(at, st.wps[hit.leg]) > 3) st.wps.push(at); else at = st.wps[hit.leg];
        st.k = st.wps.length - 1;
        st.old = { from: at, goals: goals };
        mode = 'to';
      });
      return;
    }
    var to = obj ? (App.isRegion(obj) ? middle(obj) : [obj.x, obj.y]) : snap(p);
    if (mode === 'start') { change(function () { st.wps = [to]; st.k = 0; st.old = null; mode = 'plan'; }); return; }
    if (sel > 0 && !obj) { sel = -1; draw(); return; }
    if (!obj && mode === 'plan' && st.wps.length - 1 > st.k && nearLine(p).d < 12 * px) return; // нажали на линию, а не на новую цель
    if (same(to, st.wps[st.wps.length - 1])) return;
    change(function () { st.wps.push(to); mode = 'plan'; sel = -1; });
  }
  party.on('click', function (e) { if (active) click(e.latlng); });

  // Потянуть за линию: появляется новая промежуточная точка.
  lines.grab.getElement().addEventListener('pointerdown', function (e) {
    if (!active || mode !== 'plan' || e.button || drag) return;
    var hit = nearLine(App.fromLL(map.mouseEventToLatLng(e)));
    if (!hit.p) return;
    var at = hit.leg + 1, moved = false;
    map.dragging.disable();
    function move(v) {
      if (v.pointerId !== e.pointerId) return;
      if (!moved && Math.hypot(v.clientX - e.clientX, v.clientY - e.clientY) < 6) return;
      var p = App.fromLL(map.mouseEventToLatLng(v));
      if (!moved) { moved = drag = true; st.wps.splice(at, 0, p); }
      st.wps[at] = p;
      preview(at, p);
    }
    function end(v) {
      if (v.pointerId !== e.pointerId) return;
      ['pointermove', 'pointerup', 'pointercancel'].forEach(function (t, i) { window.removeEventListener(t, i ? end : move); });
      map.dragging.enable();
      if (!moved) return;
      lastDrag = Date.now(); drag = false;
      var p = st.wps.splice(at, 1)[0];
      if (v.type === 'pointerup' && active) change(function () { st.wps.splice(at, 0, snap(p)); sel = -1; }); else draw();
    }
    ['pointermove', 'pointerup', 'pointercancel'].forEach(function (t, i) { window.addEventListener(t, i ? end : move); });
  });

  // ---------- Панель мастера ----------
  var btn = document.getElementById('path-btn');
  var box = document.getElementById('path-panel');
  function hint() {
    var n = st.wps.length;
    if (mode === 'start') return 'Где сейчас отряд? Нажми на регион, город, ориентир или любую точку карты.';
    if (mode === 'where') return 'Нажми на линии туда, где отряд свернул.';
    if (mode === 'to') return 'Теперь нажми туда, куда он пошёл.';
    if (sel > 0) return (sel === n - 1 ? 'Цель выбрана.' : 'Точка ' + sel + ' выбрана.') + ' Её можно перетащить или убрать.';
    if (n - 1 <= st.k) return 'Куда идёт отряд? Нажми на регион, город, ориентир или любую точку карты.';
    return 'Нажми на карту, чтобы добавить точку, или потяни за линию, чтобы сделать крюк.';
  }
  function button(act, text, off, cls) {
    return '<button type="button" class="btn ' + (cls || 'secondary') + '" data-act="' + act + '"' + (off ? ' disabled' : '') + '>' + text + '</button>';
  }
  function summary(n) {
    var c = count(legs(st.k, n - 1));
    var parts = ['road', 'path', 'pass', 'off', 'sea'].filter(function (k) { return c.by[k] >= 0.25; }).map(function (k) { return KIND[k] + ': ' + days(c.by[k]); });
    return '<div class="sum"><b>Осталось: ' + days(c.all) + '</b>' + (parts.length ? '<span>' + parts.join(', ') + '</span>' : '') +
      (st.k ? '<span>Весь путь: ' + days(count(legs(0, n - 1)).all) + '</span>' : '') + '</div>';
  }
  function settings() {
    var pace = [[1.25, 'Быстрый'], [1, 'Обычный'], [0.75, 'Медленный']].map(function (p) {
      return '<option value="' + p[0] + '"' + (st.set.pace === p[0] ? ' selected' : '') + '>' + p[1] + '</option>';
    }).join('');
    var nums = [['path', 'Просёлок'], ['off', 'Бездорожье'], ['pass', 'Перевал'], ['sea', 'Морем']].map(function (p) {
      return '<label>' + p[1] + ', %<input type="number" min="5" max="500" data-set="' + p[0] + '" value="' + st.set[p[0]] + '"></label>';
    }).join('');
    return '<details' + (box.querySelector('details[open]') ? ' open' : '') + '><summary>Расчёт дней</summary>' +
      '<label>Темп отряда<select data-set="pace">' + pace + '</select></label>' +
      '<label>Материк с запада на восток по тракту, дней<input type="number" min="1" max="999" data-set="days" value="' + st.set.days + '"></label>' +
      '<div class="nums">' + nums + '</div><p class="hint">Проценты считаются от скорости на тракте.</p></details>';
  }
  function drawPanel() {
    btn.classList.toggle('active', active);
    btn.querySelector('.name').textContent = active ? 'Закрыть путь' : 'Путь';
    box.hidden = !active;
    if (!active) return;
    var n = st.wps.length, left = n - 1 > st.k, plan = mode === 'plan';
    var h = '<h2>Путь отряда</h2><p class="hint now" aria-live="polite">' + hint() + '</p>';
    if (n > 1 && mode !== 'start') h += '<div class="row steps">' + button('back', '◀ Точка назад', !plan || !st.k) + button('next', 'Точка вперёд ▶', !plan || !left) + '</div>';
    if (n) {
      h += '<div class="row">';
      if (mode === 'where' || mode === 'start') h += button('cancel', 'Отмена');
      else {
        if (plan && left) h += button('turn', 'Свернуть с пути');
        if (st.old) h += button('return', mode === 'to' ? 'Вернуться на прежний путь' : 'Потом к прежней цели');
        if (sel > 0) h += button('remove', 'Убрать точку');
        if (plan && n > 1) h += button('end', 'Конец пути', false, 'primary');
      }
      h += '</div>' + (left ? summary(n) : '') +
        '<label class="check"><input type="checkbox" data-set="hide"' + (st.hide ? ' checked' : '') + '> Скрыть путь от игроков</label>' + settings();
      if (mode !== 'start') h += '<div class="row">' + button('move', 'Переставить отряд') + '</div>';
    }
    box.innerHTML = h + '<p class="hint state" role="status"></p>';
    drawState();
  }
  function drawState() {
    var s = box.querySelector('.state');
    if (s) s.textContent = failed || (saving || dirty ? 'Сохраняю…' : exists ? 'Сохранено' : '');
  }

  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'), act = b && b.dataset.act;
    if (!act) return;
    if (act === 'back') change(function () { st.k--; sel = -1; });
    else if (act === 'next') change(function () { st.k++; sel = -1; });
    else if (act === 'turn') { mode = 'where'; sel = -1; draw(); }
    else if (act === 'cancel') { mode = 'plan'; draw(); }
    else if (act === 'move') { mode = 'start'; sel = -1; draw(); }
    else if (act === 'return') change(function () { st.wps = st.wps.concat(st.old.goals); st.old = null; mode = 'plan'; sel = -1; });
    else if (act === 'remove') change(function () { st.wps.splice(sel, 1); sel = -1; });
    else if (act === 'end') change(function () { st.wps = [st.wps[st.wps.length - 1]]; st.k = 0; st.old = null; sel = -1; });
  });
  box.addEventListener('change', function (e) {
    var el = e.target, k = el.dataset.set;
    if (!k) return;
    change(function () {
      if (k === 'hide') st.hide = el.checked;
      else if (k === 'pace') st.set.pace = +el.value;
      else st.set[k] = Math.max(+el.min, Math.min(+el.max, Math.round(parseFloat(el.value)) || DEF[k]));
    });
  });

  // ---------- Включение ----------
  function onMap(e) { click(e.latlng); }
  function open() {
    if (active) return;
    if (App.busy && App.busy()) { App.toast('Сначала сохрани или закрой форму редактора'); return; }
    if (window.ElterionEditor) ElterionEditor.close();
    App.closePanel();
    active = true; mode = st.wps.length ? 'plan' : 'start';
    map.on('click', onMap);
    map.doubleClickZoom.disable();
    App.onObjectClick = function (o, e) { click(e.latlng, o); return true; };
    map.getContainer().classList.add('drawing', 'routing');
    draw();
    if (window.innerWidth > 700) return;
    // На телефоне меню и панель закрывают карту: меню сворачиваем, отряд показываем над панелью.
    document.getElementById('controls').classList.add('collapsed');
    if (st.wps.length) map.panInside(ll(st.wps[st.k]), { paddingTopLeft: [50, 150], paddingBottomRight: [70, Math.round(window.innerHeight * 0.42) + 60] });
  }
  function close() {
    if (!active) return;
    active = false; mode = 'plan'; sel = -1;
    map.off('click', onMap);
    map.doubleClickZoom.enable();
    App.onObjectClick = null;
    map.getContainer().classList.remove('drawing', 'routing');
    draw();
  }
  btn.addEventListener('click', function () { if (active) close(); else open(); });
  document.addEventListener('keydown', function (e) {
    if (!active || e.key !== 'Escape' || /INPUT|SELECT/.test(document.activeElement.tagName) || document.querySelector('dialog[open]')) return;
    if (mode === 'where' || (mode === 'start' && st.wps.length)) { mode = 'plan'; draw(); } else if (sel > 0) { sel = -1; draw(); }
  });

  window.ElterionPath = {
    load: load, close: close,
    busy: function () { return dirty || saving || drag; },
    // Мастер вышел: несохранённое забываем, скрытый путь убираем с экрана.
    drop: function () {
      clearTimeout(timer); dirty = false; failed = ''; rev++;
      if (st.hide) st = read({ at: st.wps[st.k] });
      close(); draw();
    }
  };
  draw();
})();
