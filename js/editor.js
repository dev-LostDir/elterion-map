/* Редактор карты: рисование регионов, расстановка мест, правка текстов и выгрузка places.js. */
(function () {
  'use strict';

  var App = window.ElterionApp;
  if (!App || !App.local) return; // на сайте редактора нет
  var map = App.map, DATA = App.data, esc = App.esc;
  var Notes = window.ElterionNotes; // заметки игроков, есть только у мастера
  var WORK_KEY = 'elterion-map-working-copy';

  var panel = document.getElementById('editor');
  var toggleBtn = document.getElementById('editor-toggle');
  var coordsBox = document.getElementById('coords');

  var ORIGINAL = snapshot();
  var active = false;
  var draft = null;          // { kind: 'region'|'place', obj, points, x, y, closed, isNew }
  var draftLayers = L.layerGroup().addTo(map);
  var restoreOffer = null;

  var REGION_KEYS = ['id', 'name', 'type', 'color', 'label', 'summary', 'description', 'details', 'hooks', 'draft', 'hidden', 'points'];
  var PLACE_KEYS = ['id', 'name', 'type', 'kind', 'x', 'y', 'radius', 'label', 'region', 'summary', 'description', 'details', 'hooks', 'draft', 'hidden'];

  // ---------- Черновик правок в браузере ----------
  function snapshot() { return JSON.parse(JSON.stringify({ regions: DATA.regions, places: DATA.places })); }
  function sameAsOriginal() { return JSON.stringify(snapshot()) === JSON.stringify(ORIGINAL); }
  function saveWorkingCopy() {
    try {
      if (sameAsOriginal()) localStorage.removeItem(WORK_KEY);
      else localStorage.setItem(WORK_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data: snapshot() }));
    } catch (e) {}
    updateBadge();
  }
  (function checkWorkingCopy() {
    try {
      var raw = localStorage.getItem(WORK_KEY);
      if (!raw) return;
      var wc = JSON.parse(raw);
      // Пустые секреты из старых правок убираем, непустые перенесём в заметки при возврате.
      wc.data.regions.concat(wc.data.places).forEach(function (o) { if (!o.secret) delete o.secret; });
      // Правки, сделанные до появления надписей: берём надписи из файла.
      [['regions', REGION_KEYS], ['places', PLACE_KEYS]].forEach(function (t) {
        wc.data[t[0]] = wc.data[t[0]].map(function (o) {
          var src = ORIGINAL[t[0]].filter(function (s) { return s.id === o.id; })[0];
          if (o.label !== undefined || !src || !src.label) return o;
          var fixed = canon(Object.assign({}, o, { label: src.label }), t[1]);
          if (o.secret) fixed.secret = o.secret;
          return fixed;
        });
      });
      if (JSON.stringify(wc.data) === JSON.stringify(ORIGINAL)) { localStorage.removeItem(WORK_KEY); return; }
      restoreOffer = wc;
    } catch (e) {}
  })();
  function updateBadge() {
    var dirty = !sameAsOriginal() || Notes.dirty();
    toggleBtn.querySelector('.name').textContent = (active ? 'Закрыть редактор' : 'Редактор') + (dirty || restoreOffer ? ' •' : '');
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
  function fmtObj(o, indent) {
    var pad = indent || '    ';
    var keys = Object.keys(o);
    var lines = keys.map(function (k, i) {
      var v = o[k], s;
      if (k === 'points') s = '[' + v.map(function (p) { return '[' + p[0] + ', ' + p[1] + ']'; }).join(', ') + ']';
      else if (k === 'label') s = '{ line: [' + v.line.map(function (p) { return '[' + p[0] + ', ' + p[1] + ']'; }).join(', ') + '], size: ' + v.size + (v.caps ? ', caps: true' : '') + (v.wrap ? ', wrap: true' : '') + ' }';
      else if (Array.isArray(v)) s = '[' + v.map(function (x) { return JSON.stringify(x); }).join(', ') + ']';
      else s = JSON.stringify(v);
      return pad + '  ' + k + ': ' + s + (i < keys.length - 1 ? ',' : '');
    });
    return pad + '{\n' + lines.join('\n') + '\n' + pad + '}';
  }
  function serializeAll() {
    var head = [
      '// ============================================================',
      '//  Данные карты Эльтериона',
      '//  Здесь все регионы и места. Правь тексты прямо в этом файле.',
      '//  Координаты указаны в пикселях исходной картинки ' + DATA.image.width + ' x ' + DATA.image.height + ':',
      '//  x слева направо, y сверху вниз.',
      '//  draft: true значит, что описание черновое и его стоит переписать.',
      '//  Этот файл видят все. Секреты мастера и заметки игроков лежат в private/notes.js.',
      '//  label: где на карте писать название (line: линия, вдоль которой идёт',
      '//  текст, size: высота, caps: заглавными, wrap: каждое слово с новой строки).',
      '// ============================================================'
    ].join('\n');
    return head + '\nwindow.MAP_DATA = {\n' +
      '  image: { url: ' + JSON.stringify(DATA.image.url) + ', width: ' + DATA.image.width + ', height: ' + DATA.image.height + ' },\n\n' +
      '  // Регионы: контуры (points) из точек [x, y]\n  regions: [\n' +
      DATA.regions.map(function (r) { return fmtObj(canon(r, REGION_KEYS)); }).join(',\n') + '\n  ],\n\n' +
      '  // Места: города (kind: "town") и ориентиры (kind: "landmark"), radius в пикселях карты\n  places: [\n' +
      DATA.places.map(function (p) { return fmtObj(canon(p, PLACE_KEYS)); }).join(',\n') + '\n  ]\n};\n';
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
  toggleBtn.addEventListener('click', function () { setActive(!active); });

  function setActive(v) {
    active = v;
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
    } else {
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
    draft = kind === 'region'
      ? { kind: 'region', isNew: true, closed: false, points: [], obj: { name: '', type: 'Регион', color: '#f2cf6b', summary: '', description: '', details: [], hooks: [], draft: true } }
      : { kind: 'place', isNew: true, placed: false, x: 0, y: 0, obj: { name: '', type: 'Город', kind: 'town', radius: 45, summary: '', description: '', details: [], hooks: [], draft: true } };
    App.setInteractive(false);
    map.getContainer().classList.add('drawing');
    redrawDraft();
    renderPanel();
  }

  function edit(obj) {
    cancelDraft();
    if (App.isRegion(obj)) {
      draft = { kind: 'region', isNew: false, closed: true, points: obj.points.map(function (p) { return p.slice(); }), obj: JSON.parse(JSON.stringify(obj)), ref: obj };
    } else {
      draft = { kind: 'place', isNew: false, placed: true, x: obj.x, y: obj.y, obj: JSON.parse(JSON.stringify(obj)), ref: obj };
    }
    App.setInteractive(false);
    map.getContainer().classList.add('drawing');
    redrawDraft();
    renderPanel();
  }

  function cancelDraft() {
    draft = null;
    draftLayers.clearLayers();
    map.getContainer().classList.remove('drawing');
    if (active) App.setInteractive(true);
  }

  function onMapClick(e) {
    if (!draft) return;
    var p = App.fromLL(e.latlng);
    if (draft.labelMode) {
      draft.obj.label.line.push(p);
    } else if (draft.kind === 'place') {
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

  function redrawDraft() {
    draftLayers.clearLayers();
    if (!draft) return;
    drawLabel();
    if (draft.labelMode) return;
    var color = draft.obj.color || '#f2cf6b';
    if (draft.kind === 'region') {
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
        m.addTo(draftLayers);
      });
    } else if (draft.placed) {
      var ll = App.toLL(draft.x, draft.y);
      L.circle(ll, { radius: +draft.obj.radius || 40, color: '#ff7b5c', weight: 2, fillOpacity: 0.15, pane: 'editor', interactive: false }).addTo(draftLayers);
      var pm = L.marker(ll, { draggable: true, pane: 'editor', icon: L.divIcon({ className: 'point-icon', iconSize: [18, 18] }) });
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
    o.type = val('ed-type').trim();
    o.summary = val('ed-summary').trim();
    o.description = val('ed-desc').trim();
    o.details = lines('ed-details');
    o.hooks = lines('ed-hooks');
    if (Notes.ready()) {
      draft.notes = {};
      draft.notes[Notes.SECRET] = val('ed-secret').trim();
      Notes.players().forEach(function (p) { draft.notes[p.id] = val('ed-note-' + p.id).trim(); });
    }
    o.draft = document.getElementById('ed-draft').checked;
    o.hidden = document.getElementById('ed-hidden').checked;
    if (draft.kind === 'region') {
      o.color = val('ed-color');
      o.points = draft.points.map(function (p) { return p.slice(); });
    } else {
      o.kind = val('ed-kind');
      o.radius = Math.max(5, parseInt(val('ed-radius'), 10) || 40);
      o.x = draft.x; o.y = draft.y;
    }
    var idField = document.getElementById('ed-id');
    if (draft.isNew) o.id = (idField && idField.value.trim()) || '';
    return o;
  }

  function currentJson() {
    if (!draft) return '';
    var o = JSON.parse(JSON.stringify(readForm()));
    if (draft.isNew && !o.id) o.id = slug(o.name);
    return fmtObj(canon(o, draft.kind === 'region' ? REGION_KEYS : PLACE_KEYS), '    ') + ',';
  }

  function saveDraft() {
    var o = readForm();
    if (!o.name) { App.toast('Напиши название'); return; }
    if (draft.kind === 'region' && draft.points.length < 3) { App.toast('В контуре нужно минимум 3 точки'); return; }
    var keys = draft.kind === 'region' ? REGION_KEYS : PLACE_KEYS;
    var list = draft.kind === 'region' ? DATA.regions : DATA.places;
    var saved;
    if (draft.isNew) {
      o.id = o.id ? o.id.replace(/[^a-z0-9_]+/gi, '_') : slug(o.name);
      if (App.findById(o.id)) o.id = slug(o.id);
      saved = canon(o, keys);
      list.push(saved);
    } else {
      o.id = draft.ref.id;
      saved = canon(o, keys);
      list[list.indexOf(draft.ref)] = saved;
    }
    if (draft.notes) Notes.set(o.id, draft.notes);
    cancelDraft();
    App.render();
    saveWorkingCopy();
    renderPanel();
    App.toast('Сохранено на карте. Не забудь скачать файлы');
  }

  function deleteCurrent() {
    if (!draft || draft.isNew) return;
    if (!confirm('Удалить «' + draft.ref.name + '» с карты?')) return;
    var list = draft.kind === 'region' ? DATA.regions : DATA.places;
    list.splice(list.indexOf(draft.ref), 1);
    cancelDraft();
    App.render();
    saveWorkingCopy();
    renderPanel();
  }

  function download(name, text, where) {
    var blob = new Blob([text], { type: 'text/javascript;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    App.toast('Файл скачан. Замени им ' + where);
  }

  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); App.toast('Скопировано'); } catch (e) { App.toast('Не вышло скопировать, выдели текст вручную'); }
      ta.remove();
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { App.toast('Скопировано'); }, fallback);
    else fallback();
  }

  // ---------- Панель ----------
  var formOf = null; // черновик, чья форма сейчас на экране
  function renderPanel() {
    // Форма перерисовывается при каждом сдвиге точки: сначала забираем то, что уже введено.
    if (draft && formOf === draft && document.getElementById('ed-name')) readForm();
    formOf = null;
    if (!active) { panel.innerHTML = ''; return; }
    var h = '<h2>Редактор карты</h2>';
    if (restoreOffer) {
      h += '<div class="notice">Есть несохранённые в файл правки от ' + esc(new Date(restoreOffer.savedAt).toLocaleString('ru-RU')) +
        '.<div class="row"><button class="btn" data-act="restore">Вернуть их</button><button class="btn secondary" data-act="drop">Удалить</button></div></div>';
    }
    if (!draft) {
      h += '<div class="row"><button class="btn" data-act="new-region">+ Регион</button><button class="btn" data-act="new-place">+ Место</button></div>';
      h += '<p class="hint">Или нажми на существующий регион или место, чтобы изменить текст, контур или положение.</p>';
    } else if (draft.labelMode) {
      var ll = draft.obj.label;
      h += '<p class="hint"><b>Надпись.</b> Кликни там, где название должно начинаться, потом там, где закончиться. Если нужна дуга, ставь точки вдоль неё по порядку.</p>';
      h += '<label>Высота надписи, пикселей</label><input type="number" id="ed-lsize" min="10" max="300" value="' + esc(ll.size) + '">';
      h += '<div class="row"><button class="btn" data-act="label-done"' + (ll.line.length > 1 ? '' : ' disabled') + '>Готово</button>' +
        '<button class="btn secondary" data-act="label-undo"' + (ll.line.length ? '' : ' disabled') + '>Отменить точку</button>' +
        '<button class="btn secondary" data-act="label-cancel">Отмена</button></div>';
    } else if (draft.kind === 'region' && !draft.closed) {
      h += '<p class="hint"><b>Новый регион.</b> Кликай по карте вдоль границы региона. Точку можно перетащить, правый клик удаляет её. Чтобы замкнуть контур, нажми на первую (зелёную) точку или кнопку ниже.</p>';
      h += '<p class="hint">Точек: ' + draft.points.length + '</p>';
      h += '<div class="row"><button class="btn secondary" data-act="undo"' + (draft.points.length ? '' : ' disabled') + '>Отменить точку</button>' +
        '<button class="btn" data-act="finish"' + (draft.points.length >= 3 ? '' : ' disabled') + '>Замкнуть контур</button>' +
        '<button class="btn secondary" data-act="cancel">Отмена</button></div>';
    } else if (draft.kind === 'place' && !draft.placed) {
      h += '<p class="hint"><b>Новое место.</b> Кликни по карте там, где стоит город или ориентир.</p>';
      h += '<div class="row"><button class="btn secondary" data-act="cancel">Отмена</button></div>';
    } else {
      h += formHtml();
      formOf = draft;
    }
    h += '<hr><p class="hint">' + (sameAsOriginal() ? 'Правок нет.' : 'Есть правки, которых ещё нет в файле. Скачай places.js и замени им файл в папке data.') + '</p>';
    h += '<div class="row"><button class="btn" data-act="download">Скачать places.js</button>' +
      (sameAsOriginal() ? '' : '<button class="btn secondary" data-act="reset">Сбросить правки</button>') + '</div>';
    if (Notes.ready()) {
      h += '<p class="hint">' + (Notes.dirty() ? 'Есть заметки или секреты, которых ещё нет в файле. Скачай notes.js и замени им файл в папке private.' : 'Все заметки и секреты есть в файле.') + '</p>';
      h += '<div class="row"><button class="btn" data-act="download-notes">Скачать notes.js</button>' +
        (Notes.dirty() ? '<button class="btn secondary" data-act="reset-notes">Сбросить заметки</button>' : '') + '</div>';
    }
    panel.innerHTML = h;
    if (draft && (draft.closed || draft.placed)) updateJsonBox();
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
    function noteOf(pid) { return draft.notes ? draft.notes[pid] : draft.isNew ? '' : Notes.get(pid, o.id); }
    if (Notes.ready()) h += '<label>Секрет мастера (на сайте виден только по коду мастера)</label><textarea id="ed-secret">' + esc(noteOf(Notes.SECRET)) + '</textarea>';
    Notes.players().forEach(function (p) {
      h += '<label>Заметки для ' + esc(p.name) + '</label><textarea id="ed-note-' + esc(p.id) + '">' + esc(noteOf(p.id)) + '</textarea>';
    });
    h += '<label class="check"><input type="checkbox" id="ed-draft"' + (o.draft ? ' checked' : '') + '> Черновое описание</label>';
    h += '<label class="check"><input type="checkbox" id="ed-hidden"' + (o.hidden ? ' checked' : '') + '> Убрать с карты у игроков (но текст останется в файлах сайта)</label>';
    h += '<div class="row"><button class="btn" data-act="save">Сохранить на карте</button>' +
      (draft.isNew ? '' : '<button class="btn danger" data-act="delete">Удалить</button>') +
      '<button class="btn secondary" data-act="cancel">Отмена</button></div>';
    h += '<label>JSON этого объекта</label><textarea class="json" id="ed-json" readonly></textarea>';
    h += '<div class="row"><button class="btn secondary" data-act="copy">Копировать JSON</button></div>';
    return h;
  }
  function updateJsonBox() {
    var box = document.getElementById('ed-json');
    if (box) box.value = currentJson();
  }

  panel.addEventListener('input', function (e) {
    if (!draft) return;
    if (e.target.id === 'ed-lsize') { draft.obj.label.size = Math.max(10, +e.target.value || 40); redrawDraft(); return; }
    if (e.target.id === 'ed-radius' && draft.kind === 'place') { draft.obj.radius = +e.target.value || 40; redrawDraft(); }
    if (e.target.id === 'ed-color' && draft.kind === 'region') { draft.obj.color = e.target.value; redrawDraft(); }
    updateJsonBox();
  });
  panel.addEventListener('change', function () { if (draft) updateJsonBox(); });

  panel.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'new-region') startNew('region');
    else if (act === 'new-place') startNew('place');
    else if (act === 'undo') { draft.points.pop(); redrawDraft(); renderPanel(); }
    else if (act === 'label') startLabel();
    else if (act === 'label-done') endLabel(true);
    else if (act === 'label-undo') { draft.obj.label.line.pop(); redrawDraft(); renderPanel(); }
    else if (act === 'label-cancel') endLabel(false);
    else if (act === 'finish') finishContour();
    else if (act === 'cancel') { cancelDraft(); renderPanel(); }
    else if (act === 'save') saveDraft();
    else if (act === 'delete') deleteCurrent();
    else if (act === 'copy') copyText(currentJson());
    else if (act === 'download') download('places.js', serializeAll(), 'data/places.js');
    else if (act === 'download-notes') download('notes.js', Notes.serialize(), 'private/notes.js');
    else if (act === 'reset-notes') {
      if (!confirm('Вернуть заметки и секреты из файла? Несохранённые пропадут.')) return;
      cancelDraft(); Notes.reset(); updateBadge(); renderPanel();
    }
    else if (act === 'reset') {
      if (!confirm('Отменить все правки и вернуть данные из файла?')) return;
      cancelDraft();
      DATA.regions.length = 0; DATA.places.length = 0;
      ORIGINAL.regions.forEach(function (r) { DATA.regions.push(JSON.parse(JSON.stringify(r))); });
      ORIGINAL.places.forEach(function (p) { DATA.places.push(JSON.parse(JSON.stringify(p))); });
      App.render(); saveWorkingCopy(); renderPanel();
    } else if (act === 'restore') {
      var old = restoreOffer.data.regions.concat(restoreOffer.data.places).filter(function (o) { return o.secret; });
      if (old.length && !Notes.ready()) { App.toast('Не найден файл private/notes.js, секреты некуда перенести'); return; }
      old.forEach(function (o) { var t = {}; t[Notes.SECRET] = o.secret; Notes.set(o.id, t); delete o.secret; });
      cancelDraft();
      DATA.regions.length = 0; DATA.places.length = 0;
      restoreOffer.data.regions.forEach(function (r) { DATA.regions.push(r); });
      restoreOffer.data.places.forEach(function (p) { DATA.places.push(p); });
      restoreOffer = null;
      App.render(); saveWorkingCopy(); renderPanel();
    } else if (act === 'drop') {
      if (!confirm('Удалить сохранённые в браузере правки?')) return;
      restoreOffer = null;
      try { localStorage.removeItem(WORK_KEY); } catch (err) {}
      updateBadge(); renderPanel();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (!active || !draft) return;
    var typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (typing) return;
    if (draft.labelMode) {
      if (e.key === 'Escape') endLabel(false);
      else if (e.key === 'Enter') endLabel(true);
      return;
    }
    if (e.key === 'Escape') { cancelDraft(); renderPanel(); }
    else if (e.key === 'Enter' && draft.kind === 'region' && !draft.closed) finishContour();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && draft.kind === 'region' && draft.points.length) {
      e.preventDefault(); draft.points.pop(); redrawDraft(); renderPanel();
    }
  });

  Notes.onready = function () { updateBadge(); renderPanel(); };
  updateBadge();
})();
