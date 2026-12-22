/* Заметки игроков: до трёх записок на карте у каждого персонажа. Видят все, меняет только автор, снять может и мастер.
   Лимит и права проверяет сама база (функции save_pin и delete_pin). */
(function () {
  'use strict';
  var App = window.ElterionApp, DB = window.ElterionDB, Notes = window.ElterionNotes;
  if (!App || !DB || !Notes) return;
  var map = App.map, esc = App.esc, MAX = 3, NAME = 60, BODY = 600;
  var W = App.data.image.width, H = App.data.image.height;
  var btn = document.getElementById('pin-btn'), dlg = document.getElementById('pin-dialog'), bar = document.getElementById('pin-bar');
  var draft = null;   // { id, name, body, x, y }: заметка, которую сейчас ставят или пишут
  var ghost = null;   // её записка на карте, пока форма открыта
  var placing = false, sending = false;

  function mine() { var id = Notes.playerId(); return id ? App.data.layers.filter(function (o) { return o.layer === 'pin' && o.owner === id; }) : []; }
  function refresh() {
    btn.hidden = App.master || !Notes.playerId();
    if (btn.hidden && draft && !sending) stop();
  }

  // ---------- Место на карте ----------
  function place(d) {
    draft = d;
    placing = true;
    App.closePanel();
    var menu = document.getElementById('controls');
    if (window.innerWidth <= 700 && !menu.classList.contains('collapsed')) document.getElementById('controls-toggle').click();
    App.onObjectClick = onObject;
    App.setInteractive(false);
    map.getContainer().classList.add('drawing');
    bar.hidden = false;
  }
  function placed() {
    placing = false;
    bar.hidden = true;
    map.getContainer().classList.remove('drawing');
    if (App.onObjectClick === onObject) App.onObjectClick = null;
    App.setInteractive(true);
  }
  function stop() {
    if (placing) placed();
    draft = null;
    if (ghost) { ghost.remove(); ghost = null; }
    if (dlg.open) dlg.close();
  }
  function put(e) {
    if (!placing) return;
    var p = App.fromLL(e.latlng);
    if (p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H) { App.toast('Заметку можно приколоть только на карту'); return; }
    draft.x = p[0]; draft.y = p[1];
    placed();
    if (draft.move) save(); else write();
  }
  map.on('click', put);
  function onObject(o, e) { put(e); return true; } // названия и значки не мешают приколоть заметку поверх них
  bar.querySelector('button').addEventListener('click', stop);
  document.addEventListener('keydown', function (e) { if (placing && e.key === 'Escape') stop(); });

  btn.addEventListener('click', function () {
    if (placing) { stop(); return; }
    if (mine().length >= MAX) {
      App.showLayer('pin');
      App.toast('У тебя уже ' + MAX + ' заметки. Сними одну, чтобы добавить новую');
      return;
    }
    place({ id: null, name: '', body: '' });
  });

  // ---------- Текст ----------
  function write() {
    if (!draft.id) ghost = L.marker(App.toLL(draft.x, draft.y), { pane: 'marks', interactive: false, keyboard: false, icon: App.layerIcon({ layer: 'pin' }) }).addTo(map);
    var left = MAX - mine().length;
    dlg.innerHTML = '<form><h2>' + (draft.id ? 'Изменить заметку' : 'Новая заметка') + '</h2>' +
      '<label for="pin-name">О чём</label><input id="pin-name" type="text" maxlength="' + NAME + '" autocomplete="off" required>' +
      '<label for="pin-body">Текст, если нужен</label><textarea id="pin-body" rows="5" maxlength="' + BODY + '"></textarea>' +
      '<p class="hint">Заметку увидят все игроки и мастер.' + (draft.id ? '' : ' Свободно: ' + left + ' из ' + MAX + '.') + '</p><p class="error" role="alert"></p>' +
      '<div class="row"><button class="btn">' + (draft.id ? 'Сохранить' : 'Приколоть') + '</button><button type="button" class="btn secondary">Отмена</button></div></form>';
    document.getElementById('pin-name').value = draft.name;
    document.getElementById('pin-body').value = draft.body;
    dlg.showModal();
  }
  dlg.addEventListener('submit', function (e) {
    e.preventDefault();
    draft.name = document.getElementById('pin-name').value.trim();
    draft.body = document.getElementById('pin-body').value.trim();
    if (!draft.name) { fail('Напиши, о чём заметка'); return; }
    save();
  });
  dlg.addEventListener('click', function (e) { if (e.target.closest('.secondary') && !sending) stop(); });
  dlg.addEventListener('cancel', function (e) { if (sending) e.preventDefault(); });
  dlg.addEventListener('close', function () { if (!sending) stop(); });
  function fail(text) {
    var p = dlg.open && dlg.querySelector('.error');
    if (p) p.textContent = text; else App.toast(text);
  }
  function reason(e) {
    return e.code === 'PN001' ? 'Код больше не действует. Введи его заново'
      : e.code === 'PN002' ? 'У тебя уже ' + MAX + ' заметки. Сначала сними одну'
      : e.code === 'PN003' ? 'Заметка слишком длинная или стоит за краем карты'
      : e.code === 'P0002' ? 'Этой заметки уже нет'
      : 'Не получилось сохранить. Проверь интернет и попробуй ещё раз';
  }
  function lock(v) { sending = v; dlg.querySelectorAll('button').forEach(function (b) { b.disabled = v; }); }

  async function save() {
    if (sending) return;
    lock(true);
    var fresh = !draft.id;
    try {
      await DB.savePin(Notes.code(), draft);
      try { await Notes.reload(); } catch (e) { /* сохранено, карта обновится позже */ }
      lock(false);
      stop();
      App.showLayer('pin');
      App.toast(fresh ? 'Заметка приколота' : 'Заметка изменена');
    } catch (e) {
      lock(false);
      fail(reason(e));
      if (!dlg.open) stop();
    }
  }

  // ---------- Кнопки в описании ----------
  App.pinHtml = function (o) {
    if (o.layer !== 'pin') return '';
    var own = !App.master && o.owner === Notes.playerId();
    if (!own && !App.master) return '';
    return '<div class="p-pin">' + (own ? '<button class="btn" data-pin="edit">Изменить</button><button class="btn secondary" data-pin="move">Переставить</button>' : '') +
      '<button class="btn danger" data-pin="drop">Снять</button></div>';
  };
  document.getElementById('panel-content').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-pin]'), o = App.selected, act = b && b.dataset.pin;
    if (!b || !o || o.layer !== 'pin' || sending) return;
    var d = { id: o.id, name: o.name, body: o.description || '', x: o.x, y: o.y };
    if (act === 'edit') { draft = d; write(); }
    else if (act === 'move') { d.move = true; place(d); }
    else if (confirm('Снять заметку «' + o.name + '»?')) {
      sending = true;
      try {
        if (App.master) await DB.remove(o.id); else await DB.dropPin(Notes.code(), o.id);
        App.closePanel();
        App.toast('Заметка снята');
        try { await Notes.reload(); } catch (x) { /* обновится позже */ }
      } catch (x) { App.toast(reason(x)); }
      sending = false;
    }
  });

  window.ElterionPins = { refresh: refresh };
  refresh();
})();
