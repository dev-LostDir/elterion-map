/* Редактор карты: рисование регионов, расстановка мест, правка текстов. Сохраняет сразу в базу. */
(function () {
  'use strict';

  var App = window.ElterionApp;
  var DB = window.ElterionDB, Notes = window.ElterionNotes;
  if (!App || !DB || !Notes) return;
  var map = App.map, DATA = App.data, esc = App.esc;

  var panel = document.getElementById('editor');
  var toggleBtn = document.getElementById('editor-toggle');
  var coordsBox = document.getElementById('coords');

  var active = false;
  var draft = null;          // { kind: вид записи, area: рисуется контуром, layer: запись слоя, obj, points, x, y, closed, isNew }
  var draftLayers = L.layerGroup().addTo(map);
  var saving = false;
  var freshCode = null;      // только что созданный код игрока: { name, code }

  var REGION_KEYS = ['id', 'name', 'type', 'color', 'label', 'summary', 'description', 'details', 'hooks', 'draft', 'hidden', 'points'];
  var PLACE_KEYS = ['id', 'name', 'type', 'kind', 'x', 'y', 'radius', 'label', 'region', 'summary', 'description', 'details', 'hooks', 'draft', 'hidden'];
  var KEYS = {
    region: REGION_KEYS, place: PLACE_KEYS,
    faction: ['id', 'name', 'color', 'sign', 'flags', 'summary', 'description', 'hidden', 'points'],
    danger: ['id', 'name', 'level', 'at', 'summary', 'description', 'hidden', 'points'],
    rumor: ['id', 'name', 'x', 'y', 'size', 'summary', 'description', 'hidden'],
    quest: ['id', 'name', 'status', 'x', 'y', 'size', 'summary', 'description', 'hidden']
  };
  // Новые записи слоёв сначала видит только мастер, чтобы ничего не раскрыть случайно.
  var LAYERS = {
    faction: { add: '+ Фракция', fresh: 'Новая фракция', area: true, obj: { color: '#d8a52a', sign: 'sun', flags: [] } },
    danger: { add: '+ Опасная зона', fresh: 'Новая опасная зона', area: true, obj: { level: 1 } },
    rumor: { add: '+ Слух', fresh: 'Новый слух', obj: {} },
    quest: { add: '+ Задание', fresh: 'Новое задание', obj: { status: 'new' } }
  };

  // Личные заметки для персонажей бывают у регионов, мест и опасных зон.
  function hasNotes(kind) { return !LAYERS[kind] || kind === 'danger'; }

  function updateBadge() {
    toggleBtn.querySelector('.name').textContent = active ? 'Закрыть редактор' : 'Редактор';
  }

  // ---------- Форматирование данных ----------

  function canon(o, keys) {
    var out = {};
    keys.forEach(function (k) {
      if (o[k] === undefined) return;
      if ((k === 'hidden' || k === 'region') && !o[k]) return;
      out[k] = o[k];
    });
    return out;
  }
  var TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
  function slug(name) {
    var s = String(name || '').toLowerCase().split('').map(function (c) { return TR[c] !== undefined ? TR[c] : c; }).join('');
    s = s.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'place';
    var base = s, n = 2;
    while (App.findById(s)) s = base + '_' + n++;
    return s;
  }

  // ---------- Включение редактора ----------
  toggleBtn.addEventListener('click', function () { if (!active && window.ElterionPath) ElterionPath.close();
  if (!active || leaveForm()) setActive(!active); });

  // Форма открыта, и в ней что-то поменяли: спрашиваем, прежде чем закрыть.
  function changed() {
    if (!draft) return false;
    if (formOf === draft && document.getElementById('ed-name')) readForm();
    return stateOf(draft) !== draft.was;
  }
  function stateOf(d) { return JSON.stringify([d.obj, d.points, d.x, d.y, d.secret, d.notes]); }
  function leaveForm() { return !saving && (!changed() || confirm('Закрыть без сохранения? Правки пропадут.')); }
  window.addEventListener('beforeunload', function (e) { if (changed()) { e.preventDefault(); e.returnValue = ''; } });

  function setActive(v) {
    active = v;
    freshCode = null;
    document.body.classList.toggle('editing', v);
    panel.hidden = !v;
    coordsBox.hidden = !v;
    App.setEditMode(v);
    toggleBtn.classList.toggle('active', v);
    if (v) {
      map.doubleClickZoom.disable();
      map.on('click', onMapClick);
      map.on('mousemove', onMove);
      App.onObjectClick = function (obj) { if (!draft) { App.closePanel(); edit(obj); } return true; };
      App.closePanel();
    } else if (App.onObjectClick) {
      cancelDraft();
      map.doubleClickZoom.enable();
      map.off('click', onMapClick);
      map.off('mousemove', onMove);
      App.onObjectClick = null;
    }
    updateBadge();
    renderPanel();
  }

  function onMove(e) {
    var p = App.fromLL(e.latlng);
    coordsBox.textContent = 'x: ' + p[0] + '   y: ' + p[1];
  }

  // ---------- Черновик объекта ----------
  function startNew(kind) {
    cancelDraft();
    var lay = LAYERS[kind];
    draft = lay
      ? { kind: kind, layer: true, area: !!lay.area, isNew: true, closed: false, placed: false, points: [], x: 0, y: 0, secret: '', notes: {},
          obj: Object.assign({ layer: kind, name: '', summary: '', description: '', hidden: true }, JSON.parse(JSON.stringify(lay.obj))) }
      : kind === 'region'
      ? { kind: 'region', area: true, isNew: true, closed: false, points: [], obj: { name: '', type: 'Регион', color: '#f2cf6b', summary: '', description: '', details: [], hooks: [], draft: true }, secret: '', notes: {} }
      : { kind: 'place', isNew: true, placed: false, x: 0, y: 0, obj: { name: '', type: 'Город', kind: 'town', radius: 45, summary: '', description: '', details: [], hooks: [], draft: true }, secret: '', notes: {} };
    if (hasNotes(kind)) Notes.players().forEach(function (p) { draft.notes[p.id] = ''; });
    draft.was = stateOf(draft);
    App.setInteractive(false);
    map.getContainer().classList.add('drawing');
    redrawDraft();
    renderPanel();
  }

  function edit(obj) {
    cancelDraft();
    if (App.isRegion(obj) || (obj.layer && obj.points)) {
      draft = { kind: obj.layer || 'region', layer: !!obj.layer, area: true, isNew: false, closed: true, points: obj.points.map(function (p) { return p.slice(); }), obj: JSON.parse(JSON.stringify(obj)), ref: obj };
    } else {
      draft = { kind: obj.layer || 'place', layer: !!obj.layer, isNew: false, placed: true, x: obj.x, y: obj.y, obj: JSON.parse(JSON.stringify(obj)), ref: obj };
    }
    draft.secret = Notes.secret(obj.id);
    draft.notes = {};
    if (hasNotes(draft.kind)) Notes.players().forEach(function (p) { draft.notes[p.id] = Notes.get(p.id, obj.id); });
    App.draftId = obj.id;
    App.setInteractive(false);
    map.getContainer().classList.add('drawing');
    redrawDraft();
    renderPanel();
    readForm();
    draft.was = stateOf(draft);
  }

  function cancelDraft() {
    draft = null;
    App.draftId = null;
    draftLayers.clearLayers();
    map.getContainer().classList.remove('drawing');
    if (active) App.setInteractive(true);
  }

  function onMapClick(e) {
    if (!draft || saving) return;
    var p = App.fromLL(e.latlng);
    if (draft.labelMode) {
      draft.obj.label.line.push(p);
    } else if (draft.flagMode) {
      draft.obj.flags.push(p);
    } else if (!draft.area) {
      draft.x = p[0]; draft.y = p[1]; draft.placed = true;
    } else if (!draft.closed) {
      draft.points.push(p);
    } else {
      insertNearest(p);
    }
    redrawDraft();
    renderPanel();
  }

  function insertNearest(p) {
    var pts = draft.points, best = 0, bestD = Infinity;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      var d = segDist(p, a, b);
      if (d < bestD) { bestD = d; best = i; }
    }
    pts.splice(best + 1, 0, p);
  }
  function segDist(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    var t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    var x = a[0] + t * dx, y = a[1] + t * dy;
    return Math.hypot(p[0] - x, p[1] - y);
  }

  // ---------- Надпись: линия, вдоль которой пишется название ----------
  function startLabel() {
    readForm();
    draft.labelBefore = draft.obj.label;
    draft.obj.label = Object.assign({ size: 40 }, draft.labelBefore, { line: [] });
    draft.labelMode = true;
    redrawDraft(); renderPanel();
  }
  function endLabel(keep) {
    if (keep && draft.obj.label.line.length < 2) return;
    if (!keep) draft.obj.label = draft.labelBefore;
    draft.labelMode = false;
    redrawDraft(); renderPanel();
  }
  function drawLabel() {
    var lab = draft.obj.label;
    if (!lab) return;
    if (lab.line.length > 1) {
      L.polygon(App.labelBand(lab, 0).map(function (p) { return App.toLL(p[0], p[1]); }),
        { color: '#7fd8ff', weight: 2, fillOpacity: 0.12, pane: 'editor', interactive: false }).addTo(draftLayers);
    }
    if (draft.labelMode) lab.line.forEach(function (p) {
      L.circleMarker(App.toLL(p[0], p[1]), { radius: 5, color: '#7fd8ff', fillOpacity: 1, pane: 'editor', interactive: false }).addTo(draftLayers);
    });
  }

  // ---------- Знамёна фракции ----------
  function startFlags() {
    readForm();
    draft.obj.flags = draft.obj.flags || [];
    draft.flagsBefore = draft.obj.flags.slice();
    draft.flagMode = true;
    redrawDraft(); renderPanel();
  }
  function endFlags(keep) {
    if (!keep) draft.obj.flags = draft.flagsBefore;
    draft.flagMode = false;
    redrawDraft(); renderPanel();
  }
  function drawFlags() {
    var o = draft.obj, auto = !o.flags || !o.flags.length;
    (auto ? [App.layerCenter(draft.points)] : o.flags).forEach(function (p, i) {
      var m = L.marker(App.toLL(p[0], p[1]), { draggable: true, pane: 'editor', keyboard: false, icon: App.layerIcon(Object.assign({}, o, { hidden: false }), i === 0) });
      m.on('dragend', function (ev) {
        var at = App.fromLL(ev.target.getLatLng());
        if (auto) o.flags = [at]; else o.flags[i] = at;
        redrawDraft(); renderPanel();
      });
      m.on('contextmenu', function (ev) { L.DomEvent.stop(ev); if (!auto) { o.flags.splice(i, 1); redrawDraft(); renderPanel(); } });
      m.on('click', function (ev) { L.DomEvent.stop(ev); });
      m.addTo(draftLayers);
    });
  }
  function drawSkulls() {
    var c = draft.obj.at || App.layerCenter(draft.points);
    var m = L.marker(App.toLL(c[0], c[1]), { pane: 'editor', draggable: true, keyboard: false, icon: App.layerIcon(Object.assign({}, draft.obj, { hidden: false })) });
    m.on('dragend', function (ev) { draft.obj.at = App.fromLL(ev.target.getLatLng()); redrawDraft(); renderPanel(); });
    m.on('contextmenu', function (ev) { L.DomEvent.stop(ev); delete draft.obj.at; redrawDraft(); renderPanel(); });
    m.on('click', function (ev) { L.DomEvent.stop(ev); });
    m.addTo(draftLayers);
  }

  function redrawDraft() {
    draftLayers.clearLayers();
    if (!draft) return;
    drawLabel();
    if (draft.labelMode) return;
    var color = draft.obj.color || (draft.kind === 'danger' ? '#e0473a' : '#f2cf6b');
    if (draft.area) {
      var lls = draft.points.map(function (p) { return App.toLL(p[0], p[1]); });
      if (lls.length > 1) {
        var shape = draft.closed ? L.polygon(lls, { color: color, weight: 2, fillOpacity: 0.2, pane: 'editor', interactive: false })
          : L.polyline(lls, { color: color, weight: 2, dashArray: '6 6', pane: 'editor', interactive: false });
        shape.isContour = true;
        shape.addTo(draftLayers);
      }
      draft.points.forEach(function (p, i) {
        var m = L.marker(App.toLL(p[0], p[1]), {
          draggable: true, pane: 'editor', keyboard: false,
          icon: L.divIcon({ className: 'vertex-icon' + (i === 0 ? ' first' : ''), iconSize: [14, 14] })
        });
        m.on('drag', function (ev) { draft.points[i] = App.fromLL(ev.target.getLatLng()); redrawShapeOnly(); });
        m.on('dragend', function () { redrawDraft(); renderPanel(); });
        m.on('contextmenu', function (ev) {
          L.DomEvent.stop(ev);
          draft.points.splice(i, 1);
          if (draft.points.length < 3) draft.closed = false;
          redrawDraft(); renderPanel();
        });
        m.on('click', function (ev) {
          L.DomEvent.stop(ev);
          if (i === 0 && !draft.closed && draft.points.length >= 3) finishContour();
        });
        if (!draft.flagMode) m.addTo(draftLayers);
      });
      if (draft.closed && draft.kind === 'faction') drawFlags();
      if (draft.closed && draft.kind === 'danger') drawSkulls();
    } else if (draft.placed) {
      var ll = App.toLL(draft.x, draft.y);
      if (!draft.layer) L.circle(ll, { radius: +draft.obj.radius || 40, color: '#ff7b5c', weight: 2, fillOpacity: 0.15, pane: 'editor', interactive: false }).addTo(draftLayers);
      var pm = L.marker(ll, { draggable: true, pane: 'editor', icon: draft.layer ? App.layerIcon(Object.assign({}, draft.obj, { hidden: false })) : L.divIcon({ className: 'point-icon', iconSize: [18, 18] }) });
      pm.on('dragend', function (ev) { var p = App.fromLL(ev.target.getLatLng()); draft.x = p[0]; draft.y = p[1]; redrawDraft(); renderPanel(); });
      pm.addTo(draftLayers);
    }
  }
  function redrawShapeOnly() {
    draftLayers.eachLayer(function (l) {
      if (l.isContour) l.setLatLngs(draft.points.map(function (p) { return App.toLL(p[0], p[1]); }));
    });
  }

  function finishContour() {
    if (draft && draft.points.length >= 3) { draft.closed = true; redrawDraft(); renderPanel(); }
  }

  // ---------- Сборка объекта из формы ----------
  function readForm() {
    var o = draft.obj;
    function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }
    function lines(id) { return val(id).split('\n').map(function (s) { return s.trim(); }).filter(Boolean); }
    o.name = val('ed-name').trim();
    if (!draft.layer) o.type = val('ed-type').trim();
    o.summary = val('ed-summary').trim();
    o.description = val('ed-desc').trim();
    if (!draft.layer) { o.details = lines('ed-details'); o.hooks = lines('ed-hooks'); }
    draft.secret = val('ed-secret').trim();
    Object.keys(draft.notes).forEach(function (pid) { draft.notes[pid] = val('ed-note-' + pid).trim(); });
    if (draft.layer) {
      o.hidden = val('ed-who') === 'master';
      if (draft.kind === 'danger') o.level = +val('ed-level') || 1;
      if (draft.kind === 'quest') o.status = val('ed-status');
      if (!draft.area) o.size = +val('ed-size') || 100;
    } else {
      o.draft = document.getElementById('ed-draft').checked;
      o.hidden = document.getElementById('ed-hidden').checked;
    }
    if (draft.area) {
      if (draft.kind !== 'danger') o.color = val('ed-color');
      o.points = draft.points.map(function (p) { return p.slice(); });
    } else {
      if (!draft.layer) { o.kind = val('ed-kind'); o.radius = Math.max(5, parseInt(val('ed-radius'), 10) || 40); }
      o.x = draft.x; o.y = draft.y;
    }
    var idField = document.getElementById('ed-id');
    if (draft.isNew) o.id = (idField && idField.value.trim()) || '';
    return o;
  }

  function why(e) {
    return e.signedOut || e.code === '42501' ? 'Вход мастера закончился. Войди заново через значок с ключом, форма останется открытой'
      : e.code === '23505' ? 'Такой код уже занят, впиши другой'
      : e.code === 'P0002' ? 'Этого объекта уже нет в базе'
      : 'Не сохранилось: нет связи с базой. Форма осталась открытой, попробуй ещё раз';
  }
  // Пока идёт запись, форма заблокирована; при ошибке всё введённое остаётся на месте.
  async function send(job, done) {
    if (saving) return;
    saving = true;
    panel.querySelectorAll('button, input, textarea, select').forEach(function (el) { el.disabled = true; });
    try { await job(); }
    catch (e) {
      saving = false;
      renderPanel();
      App.toast(why(e));
      return;
    }
    saving = false;
    cancelDraft();
    try { await Notes.reload(); App.toast(done); }
    catch (e) { App.toast(done + '. Карта обновится, когда вернётся связь'); }
    renderPanel();
  }

  function saveDraft() {
    var o = readForm();
    if (!o.name) { App.toast('Напиши название'); return; }
    if (draft.area && draft.points.length < 3) { App.toast('В контуре нужно минимум 3 точки'); return; }
    var d = draft, id = d.isNew ? '' : d.ref.id;
    if (d.isNew) {
      id = o.id ? o.id.replace(/[^a-z0-9_]+/gi, '_').slice(0, 70) : slug(o.name);
      if (App.findById(id)) id = slug(id);
    }
    var saved = canon(Object.assign({}, o, { id: id }), KEYS[d.kind]);
    send(async function () {
      await DB.save(d.kind, saved, d.secret, d.notes, d.isNew);
      if (!d.layer) return;
      App.showLayer(d.kind); // чтобы сразу увидеть, что получилось
      if (saved.hidden) App.showMaster();
    }, d.layer && saved.hidden ? 'Сохранено. Это видишь только ты' : 'Сохранено');
  }

  function deleteCurrent() {
    if (!draft || draft.isNew) return;
    var id = draft.ref.id;
    if (!confirm('Удалить «' + draft.ref.name + '» с карты вместе с секретом и заметками?')) return;
    send(function () { return DB.remove(id); }, 'Удалено');
  }

  // ---------- Игроки и резервная копия ----------
  // Код придумывает мастер. В базу уходит только отпечаток слова без пробелов и дефисов, большими буквами.
  async function askCode(name) {
    var text = (prompt('Код для ' + name + ': слово латиницей, от 6 букв или цифр. Большие и маленькие буквы не важны:') || '').trim();
    if (!text) return null;
    var raw = Notes.cleanCode(text);
    if (raw.length < 6 || /[^A-Za-z0-9 -]/.test(text)) { App.toast('Нужно не меньше 6 латинских букв или цифр'); return null; }
    var hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
    return { code: text.replace(/ +/g, '-'), hash: Array.from(hash, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('') };
  }
  async function newPlayer() {
    var name = (prompt('Имя персонажа в родительном падеже, как в заголовке «Заметки для …»:') || '').trim();
    if (!name) return;
    var c = await askCode(name);
    if (!c) return;
    var base = slug(name).slice(0, 60), id = base, n = 2;
    while (Notes.players().some(function (p) { return p.id === id; })) id = base + '_' + n++;
    send(async function () {
      await DB.addPlayer({ id: id, name: name, sort: Notes.players().length + 1, code_hash: c.hash });
      freshCode = { name: name, code: c.code };
    }, 'Игрок добавлен');
  }
  async function newCode(id) {
    var p = Notes.players().filter(function (x) { return x.id === id; })[0];
    var c = p && await askCode(p.name);
    if (!c || !confirm('Заменить код для ' + p.name + ' на «' + c.code + '»? Старый код и ссылка перестанут работать.')) return;
    send(async function () { await DB.setCode(id, c.hash); freshCode = { name: p.name, code: c.code }; }, 'Код заменён');
  }
  async function backup() {
    try {
      var text = JSON.stringify(await DB.backup(), null, 2);
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = 'elterion-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      App.toast('Копия скачана. В ней секреты, никому её не отправляй');
    } catch (e) { App.toast('Не вышло: нет связи с базой'); }
  }

  // ---------- Панель ----------
  var formOf = null; // черновик, чья форма сейчас на экране
  function renderPanel() {
    // Форма перерисовывается при каждом сдвиге точки: сначала забираем то, что уже введено.
    if (draft && formOf === draft && document.getElementById('ed-name')) readForm();
    formOf = null;
    if (!active) { panel.innerHTML = ''; return; }
    var h = '<h2>Редактор карты</h2>';
    if (!draft) {
      h += '<div class="row"><button class="btn" data-act="new-region">+ Регион</button><button class="btn" data-act="new-place">+ Место</button></div>';
      h += '<p class="hint">Или нажми на существующий регион или место, чтобы изменить текст, контур или положение.</p>';
      h += '<hr><h3>Слои</h3><div class="row">' + Object.keys(LAYERS).map(function (k) { return '<button class="btn" data-act="new-layer" data-id="' + k + '">' + LAYERS[k].add + '</button>'; }).join('') + '</div>';
      h += Object.keys(LAYERS).map(function (k) {
        return DATA.layers.filter(function (o) { return o.layer === k; }).map(function (o) {
          return '<button class="entry" data-act="edit" data-id="' + esc(o.id) + '"><span>' + esc(o.name) + '</span><small>' + esc(App.layerType(o).split(' · ')[0]) + (o.hidden ? ' · скрыто' : '') + '</small></button>';
        }).join('');
      }).join('');
      h += '<hr><h3>Игроки</h3>';
      if (freshCode) h += '<div class="notice">Код для ' + esc(freshCode.name) + ': <b>' + esc(freshCode.code) + '</b><br>Ссылка:<br><input type="text" readonly value="' + esc(Notes.site + '#code=' + freshCode.code) + '"><br>Сохрани сейчас: потом код нигде не посмотреть, можно только сделать новый.</div>';
      h += Notes.players().map(function (p) { return '<div class="row player"><span>Заметки для ' + esc(p.name) + '</span><button class="btn secondary" data-act="new-code" data-id="' + esc(p.id) + '">Новый код</button></div>'; }).join('');
      h += '<div class="row"><button class="btn secondary" data-act="new-player">+ Игрок</button><button class="btn secondary" data-act="backup">Скачать копию всего</button></div>';
    } else if (draft.labelMode) {
      var ll = draft.obj.label;
      h += '<p class="hint"><b>Надпись.</b> Кликни там, где название должно начинаться, потом там, где закончиться. Если нужна дуга, ставь точки вдоль неё по порядку.</p>';
      h += '<label>Высота надписи, пикселей</label><input type="number" id="ed-lsize" min="10" max="300" value="' + esc(ll.size) + '">';
      h += '<div class="row"><button class="btn" data-act="label-done"' + (ll.line.length > 1 ? '' : ' disabled') + '>Готово</button>' +
        '<button class="btn secondary" data-act="label-undo"' + (ll.line.length ? '' : ' disabled') + '>Отменить точку</button>' +
        '<button class="btn secondary" data-act="label-cancel">Отмена</button></div>';
    } else if (draft.flagMode) {
      var fl = draft.obj.flags.length;
      h += '<p class="hint"><b>Знамёна.</b> Нажимай на карту там, где они должны стоять. Первое будет крупнее, поставь его у столицы. Знамя можно перетащить, правый клик убирает его.</p><p class="hint">Знамён: ' + fl + '</p>';
      h += '<div class="row"><button class="btn" data-act="flags-done">Готово</button><button class="btn secondary" data-act="flags-undo"' + (fl ? '' : ' disabled') + '>Убрать последнее</button><button class="btn secondary" data-act="flags-cancel">Отмена</button></div>';
    } else if (draft.area && !draft.closed) {
      h += '<p class="hint"><b>' + (draft.layer ? LAYERS[draft.kind].fresh : 'Новый регион') + '.</b> Кликай по карте вдоль границы. Точку можно перетащить, правый клик удаляет её. Чтобы замкнуть контур, нажми на первую (зелёную) точку или кнопку ниже.</p>';
      h += '<p class="hint">Точек: ' + draft.points.length + '</p>';
      h += '<div class="row"><button class="btn secondary" data-act="undo"' + (draft.points.length ? '' : ' disabled') + '>Отменить точку</button>' +
        '<button class="btn" data-act="finish"' + (draft.points.length >= 3 ? '' : ' disabled') + '>Замкнуть контур</button>' +
        '<button class="btn secondary" data-act="cancel">Отмена</button></div>';
    } else if (!draft.area && !draft.placed) {
      h += draft.layer ? '<p class="hint"><b>' + LAYERS[draft.kind].fresh + '.</b> Кликни по карте там, куда приколоть записку.</p>'
        : '<p class="hint"><b>Новое место.</b> Кликни по карте там, где стоит город или ориентир.</p>';
      h += '<div class="row"><button class="btn secondary" data-act="cancel">Отмена</button></div>';
    } else {
      h += draft.layer ? layerForm() : formHtml();
      formOf = draft;
    }
    panel.innerHTML = h;
  }

  function noteFields() {
    var h = '';
    Notes.players().forEach(function (p) {
      if (draft.notes[p.id] === undefined) return;
      h += '<label>Заметки для ' + esc(p.name) + '</label><textarea id="ed-note-' + esc(p.id) + '">' + esc(draft.notes[p.id]) + '</textarea>';
    });
    return h;
  }
  function formHtml() {
    var o = draft.obj, isReg = draft.kind === 'region';
    var h = '<p class="hint"><b>' + (draft.isNew ? (isReg ? 'Новый регион' : 'Новое место') : 'Правка: ' + esc(o.name)) + '</b></p>';
    if (isReg) h += '<p class="hint">Перетаскивай точки контура. Клик по карте добавляет точку в ближайший край, правый клик по точке удаляет её.</p>';
    else h += '<p class="hint">Перетащи метку, чтобы сдвинуть место. Координаты: ' + draft.x + ', ' + draft.y + '</p>';
    if (draft.isNew) h += '<label>Код (латиницей, можно оставить пустым)</label><input type="text" id="ed-id" value="' + esc(o.id || '') + '">';
    h += '<label>Название</label><input type="text" id="ed-name" value="' + esc(o.name) + '">';
    h += '<label>Тип (например: Город, Лес, Перевал)</label><input type="text" id="ed-type" value="' + esc(o.type) + '">';
    if (isReg) {
      h += '<label>Цвет контура в редакторе</label><input type="color" id="ed-color" value="' + esc(o.color || '#f2cf6b') + '">';
    } else {
      h += '<label>Вид</label><select id="ed-kind"><option value="town"' + (o.kind !== 'landmark' ? ' selected' : '') + '>Поселение</option>' +
        '<option value="landmark"' + (o.kind === 'landmark' ? ' selected' : '') + '>Ориентир</option></select>';
      h += '<label>Радиус места в редакторе, пикселей</label><input type="number" id="ed-radius" min="5" max="400" value="' + esc(o.radius || 40) + '">';
    }
    h += '<label>Надпись на карте</label><p class="hint">' + (App.hasLabel(o) ? 'Место отмечено голубой рамкой. Текст берётся из поля «Название».' :
      'Места для надписи нет, поэтому на карте название не видно. Объект можно найти через поиск.') + '</p>' +
      '<div class="row"><button class="btn secondary" data-act="label">' + (App.hasLabel(o) ? 'Разместить заново' : 'Разместить надпись') + '</button></div>';
    h += '<label>Кратко (видно при наведении)</label><textarea id="ed-summary">' + esc(o.summary) + '</textarea>';
    h += '<label>Описание</label><textarea id="ed-desc" rows="4">' + esc(o.description) + '</textarea>';
    h += '<label>Примечательное (по строке на пункт)</label><textarea id="ed-details">' + esc((o.details || []).join('\n')) + '</textarea>';
    h += '<label>Зацепки для приключений (по строке)</label><textarea id="ed-hooks">' + esc((o.hooks || []).join('\n')) + '</textarea>';
    h += '<label>Секрет мастера (игроки не видят)</label><textarea id="ed-secret">' + esc(draft.secret) + '</textarea>';
    h += noteFields();
    h += '<label class="check"><input type="checkbox" id="ed-draft"' + (o.draft ? ' checked' : '') + '> Черновое описание</label>';
    h += '<label class="check"><input type="checkbox" id="ed-hidden"' + (o.hidden ? ' checked' : '') + '> Скрыть от игроков</label>';
    h += '<div class="row"><button class="btn" data-act="save">Сохранить</button>' +
      (draft.isNew ? '' : '<button class="btn danger" data-act="delete">Удалить</button>') +
      '<button class="btn secondary" data-act="cancel">Отмена</button></div>';
    return h;
  }

  function options(list, now) {
    return list.map(function (v) { return '<option value="' + v[0] + '"' + (String(now) === String(v[0]) ? ' selected' : '') + '>' + v[1] + '</option>'; }).join('');
  }
  function layerForm() {
    var o = draft.obj, k = draft.kind, n = (o.flags || []).length;
    var h = '<p class="hint"><b>' + (draft.isNew ? LAYERS[k].fresh : 'Правка: ' + esc(o.name)) + '</b></p><p class="hint">' +
      (draft.area ? 'Перетаскивай точки контура. Клик по карте добавляет точку в ближайший край, правый клик по точке удаляет её.' + (k === 'danger' ? ' Череп тоже можно перетащить, если он закрыл название.' : '') : 'Перетащи записку или нажми на карту, чтобы переставить её.') + '</p>';
    h += '<label>Название</label><input type="text" id="ed-name" value="' + esc(o.name) + '">';
    if (k === 'danger') h += '<label>Насколько опасно</label><select id="ed-level">' + options([[1, '1 череп'], [2, '2 черепа'], [3, '3 черепа'], [4, 'Череп со звездой: особо опасная зона']], o.level || 1) + '</select>';
    if (k === 'quest') h += '<label>Состояние</label><select id="ed-status">' + options(Object.keys(App.questStatus).map(function (s) { return [s, App.questStatus[s][0]]; }), o.status || 'new') + '</select>';
    if (!draft.area) h += '<label>Размер записки: <output id="ed-size-now">' + (o.size || 100) + '%</output></label><input type="range" id="ed-size" min="50" max="250" step="10" value="' + (+o.size || 100) + '">';
    h += '<label>Кто видит</label><select id="ed-who">' + options([['master', 'Только мастер'], ['all', 'Все игроки']], o.hidden ? 'master' : 'all') + '</select>';
    if (k === 'faction') {
      h += '<label>Цвет</label><input type="color" id="ed-color" value="' + esc(o.color || '#d8a52a') + '"><label>Знак на знамени</label><div class="signs">' +
        App.signs.map(function (s) { return '<button type="button" class="sign' + (s === o.sign ? ' active' : '') + '" data-act="sign" data-id="' + s + '" title="' + App.signNames[s] + '" aria-label="' + App.signNames[s] + '" aria-pressed="' + (s === o.sign) + '">' + App.signSvg(s) + '</button>'; }).join('') + '</div>';
      h += '<label>Знамёна</label><p class="hint">' + (n ? 'Стоит: ' + n + '. Их можно перетаскивать, правый клик убирает знамя.' : 'Пока одно, посередине земель. Его можно перетащить.') + '</p>' +
        '<div class="row"><button class="btn secondary" data-act="flags">' + (n ? 'Добавить знамёна' : 'Расставить знамёна') + '</button></div>';
    }
    h += '<label>Кратко (видно при наведении)</label><textarea id="ed-summary">' + esc(o.summary) + '</textarea>';
    h += '<label>Описание</label><textarea id="ed-desc" rows="4">' + esc(o.description) + '</textarea>';
    h += '<label>Секрет мастера (игроки не видят)</label><textarea id="ed-secret">' + esc(draft.secret) + '</textarea>' + noteFields();
    return h + '<div class="row"><button class="btn" data-act="save">Сохранить</button>' +
      (draft.isNew ? '' : '<button class="btn danger" data-act="delete">Удалить</button>') + '<button class="btn secondary" data-act="cancel">Отмена</button></div>';
  }

  panel.addEventListener('input', function (e) {
    if (!draft) return;
    if (e.target.id === 'ed-lsize') { draft.obj.label.size = Math.max(10, +e.target.value || 40); redrawDraft(); return; }
    if (e.target.id === 'ed-radius' && draft.kind === 'place') { draft.obj.radius = +e.target.value || 40; redrawDraft(); }
    if (e.target.id === 'ed-size') { draft.obj.size = +e.target.value; document.getElementById('ed-size-now').textContent = e.target.value + '%'; redrawDraft(); }
    if (e.target.id === 'ed-level') { draft.obj.level = +e.target.value; redrawDraft(); }
    if (e.target.id === 'ed-status') {
      draft.obj.status = e.target.value; redrawDraft();
      document.getElementById('ed-who').value = e.target.value === 'new' ? 'master' : 'all'; // выданное задание игроки видят
    }
    if (e.target.id === 'ed-color' && draft.area) { draft.obj.color = e.target.value; redrawDraft(); }
  });

  panel.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'new-region') startNew('region');
    else if (act === 'new-place') startNew('place');
    else if (act === 'new-layer') startNew(b.getAttribute('data-id'));
    else if (act === 'edit') { var it = App.findById(b.getAttribute('data-id')); if (it) { edit(it); map.flyToBounds(App.layerBounds(it), { padding: [60, 60], maxZoom: Math.max(map.getZoom(), -0.5), duration: 0.6 }); } }
    else if (act === 'sign') { draft.obj.sign = b.getAttribute('data-id'); redrawDraft(); renderPanel(); }
    else if (act === 'flags') startFlags();
    else if (act === 'flags-done') endFlags(true);
    else if (act === 'flags-undo') { draft.obj.flags.pop(); redrawDraft(); renderPanel(); }
    else if (act === 'flags-cancel') endFlags(false);
    else if (act === 'undo') { draft.points.pop(); redrawDraft(); renderPanel(); }
    else if (act === 'label') startLabel();
    else if (act === 'label-done') endLabel(true);
    else if (act === 'label-undo') { draft.obj.label.line.pop(); redrawDraft(); renderPanel(); }
    else if (act === 'label-cancel') endLabel(false);
    else if (act === 'finish') finishContour();
    else if (act === 'cancel') { if (leaveForm()) { cancelDraft(); renderPanel(); Notes.poll(); } }
    else if (act === 'save') saveDraft();
    else if (act === 'delete') deleteCurrent();
    else if (act === 'new-player') newPlayer();
    else if (act === 'new-code') newCode(b.getAttribute('data-id'));
    else if (act === 'backup') backup();
  });

  document.addEventListener('keydown', function (e) {
    if (!active || !draft || saving || document.querySelector('dialog[open]')) return;
    var typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (typing) return;
    if (draft.labelMode) {
      if (e.key === 'Escape') endLabel(false);
      else if (e.key === 'Enter') endLabel(true);
      return;
    }
    if (draft.flagMode) { if (e.key === 'Escape' || e.key === 'Enter') endFlags(e.key === 'Enter'); return; }
    if (e.key === 'Escape') { if (leaveForm()) { cancelDraft(); renderPanel(); } }
    else if (e.key === 'Enter' && draft.area && !draft.closed) finishContour();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && draft.area && draft.points.length) {
      e.preventDefault(); draft.points.pop(); redrawDraft(); renderPanel();
    }
  });

  App.busy = function () { return !!draft; };
  window.ElterionEditor = {
    // Вызывается после каждого обновления данных и при входе или выходе мастера.
    refresh: function () {
      if (active && !Notes.ready() && !DB.signedIn() && !draft) setActive(false);
      else if (active && !draft && !saving) renderPanel();
    },
    close: function () { if (active) { cancelDraft(); setActive(false); } }
  };
  updateBadge();
})();
