/* Личные заметки игроков. На сайте лежит только зашифрованный data/notes.enc.js,
   код игрока превращает его обратно в текст. У мастера на компьютере рядом есть
   private/notes.js с исходными текстами, его правит редактор. */
(function () {
  'use strict';

  var App = window.ElterionApp;
  if (!App) return;
  var esc = App.esc;
  var CODE_KEY = 'elterion-map-player-code', EDIT_KEY = 'elterion-map-notes-edits';
  var SECRET = '*secret'; // секреты мастера; на сайте открываются только кодом мастера

  var priv = null;   // исходные заметки, только у мастера
  var edits = {};    // правки мастера, которых ещё нет в файле: { игрок: { место: текст } }
  var me = null;     // кто открыт: { name, notes }, { name, id } при наличии priv или { master: true, … } по коду мастера

  // ---------- Хранилище браузера ----------
  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function write(key, v) { try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch (e) {} }

  // ---------- Код ----------
  // Прощаем строчные буквы, пробелы и русскую раскладку у букв-двойников.
  var TWINS = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', Р: 'P', С: 'C', Т: 'T', Х: 'X', У: 'Y' };
  function cleanCode(s) {
    return String(s || '').toUpperCase().replace(/[А-Я]/g, function (c) { return TWINS[c] || c; }).replace(/[^A-Z0-9]/g, '');
  }
  function bytes(b64) { return Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); }); }

  async function openBox(code) {
    if (priv) {
      if (priv.master && code && cleanCode(priv.master.code) === code) return { master: true };
      var p = priv.players.filter(function (x) { return cleanCode(x.code) === code && code; })[0];
      return p ? { name: p.name, id: p.id } : null;
    }
    var enc = window.MAP_NOTES_ENC;
    if (!enc || !window.crypto || !crypto.subtle) throw new Error('no crypto');
    var raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
    var key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(enc.salt), iterations: enc.iterations },
      raw, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    for (var i = 0; i < enc.boxes.length; i++) {
      try {
        var out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(enc.boxes[i].iv) }, key, bytes(enc.boxes[i].data));
        return JSON.parse(new TextDecoder().decode(out));
      } catch (e) { /* чужой сундучок, пробуем следующий */ }
    }
    return null;
  }

  async function unlock(text) {
    var code = cleanCode(text);
    var found = code ? await openBox(code) : null;
    if (!found) return false;
    me = found;
    write(CODE_KEY, code);
    refresh();
    return true;
  }
  function forget() { me = null; write(CODE_KEY, null); refresh(); }

  // ---------- Тексты ----------
  function privNote(pid, oid) {
    if (edits[pid] && edits[pid][oid] !== undefined) return edits[pid][oid];
    return fileNote(pid, oid);
  }
  function section(name, text) {
    if (!text) return '';
    return '<h3>Заметки для ' + esc(name) + '</h3><div class="p-notes">' +
      String(text).split(/\n+/).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') + '</div>';
  }
  App.notesHtml = function (o, master) {
    var all = me && me.master;
    if (priv ? master || all : all) {
      var secret = priv ? privNote(SECRET, o.id) : me.secrets[o.id];
      return (priv || me).players.map(function (p) { return section(p.name, priv ? privNote(p.id, o.id) : p.notes[o.id]); }).join('') +
        (secret ? '<h3>Секрет мастера</h3><div class="p-secret">' + esc(secret).replace(/\n+/g, '<br>') + '</div>' : '');
    }
    if (!me) return '';
    return section(me.name, me.id ? privNote(me.id, o.id) : me.notes[o.id]);
  };

  // ---------- Окно с кодом ----------
  var btn = document.getElementById('code-btn');
  var dlg = document.getElementById('code-dialog');
  function title() { return me.master ? 'Заметки мастера' : 'Заметки для ' + me.name; }
  function refresh() {
    btn.querySelector('.name').textContent = me ? title() : 'Ввести код';
    btn.classList.toggle('active', !!me);
    var master = !!(me && me.master);
    if (App.masterKey !== master) { App.masterKey = master; App.render(); } // скрытые места
    if (App.selected) { if (App.isVisible(App.selected)) App.openPanel(App.selected); else App.closePanel(); }
  }
  function drawDialog() {
    dlg.innerHTML = me
      ? '<h2>' + esc(title()) + '</h2><p>' + (me.master
        ? 'Внизу описаний видны секреты и заметки всех игроков. Браузер запомнил код: на чужом устройстве не забудь нажать «Выйти».'
        : 'Нажимай на названия на карте: твои заметки видны внизу описания. Браузер запомнил код, вводить его снова не нужно.') + '</p>' +
        '<div class="row"><button type="button" class="btn" data-do="close">Понятно</button><button type="button" class="btn secondary" data-do="forget">Выйти</button></div>'
      : '<form><h2>Личный код</h2><p>Введи код от мастера, чтобы увидеть заметки своего персонажа.</p>' +
        '<input id="code-input" type="text" aria-label="Личный код" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false">' +
        '<p class="error" role="alert"></p>' +
        '<div class="row"><button class="btn">Открыть заметки</button><button type="button" class="btn secondary" data-do="close">Отмена</button></div></form>';
  }
  btn.addEventListener('click', function () { drawDialog(); dlg.showModal(); });
  dlg.addEventListener('click', function (e) {
    var b = e.target.closest('[data-do]');
    if (b && b.dataset.do === 'forget') forget();
    if (b || e.target === dlg) dlg.close();
  });
  dlg.addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = dlg.querySelector('.error'), go = dlg.querySelector('form .btn');
    go.disabled = true; err.textContent = '';
    try {
      if (await unlock(document.getElementById('code-input').value)) drawDialog();
      else err.textContent = 'Код не подошёл. Проверь, что он введён целиком.';
    } catch (x) { err.textContent = 'Этот браузер не смог открыть заметки. Обнови его или попробуй другой.'; }
    go.disabled = false;
  });

  // Личная ссылка вида …/#code=XXXX. Код сразу убираем из адреса, чтобы он не попал на скриншот.
  function codeFromLink() {
    var m = /^#code=(.+)$/.exec(location.hash);
    if (!m) return '';
    history.replaceState(null, '', location.pathname + location.search);
    return m[1];
  }
  async function enter(fromLink) {
    try {
      if (fromLink) {
        App.toast(await unlock(fromLink) ? 'Открыто: ' + title() : 'Код из ссылки не подошёл');
        if (me) return;
      }
      if (read(CODE_KEY)) await unlock(read(CODE_KEY));
    } catch (e) { if (fromLink) App.toast('Этот браузер не смог открыть заметки'); }
  }
  window.addEventListener('hashchange', function () { var c = codeFromLink(); if (c) enter(c); });

  // ---------- Для редактора (только у мастера) ----------
  function fileNote(pid, oid) { return ((pid === SECRET ? priv.secrets : priv.notes[pid]) || {})[oid] || ''; }
  function saveEdits() {
    Object.keys(edits).forEach(function (p) {
      Object.keys(edits[p]).forEach(function (o) { if (edits[p][o] === fileNote(p, o)) delete edits[p][o]; });
      if (!Object.keys(edits[p]).length) delete edits[p];
    });
    write(EDIT_KEY, Object.keys(edits).length ? JSON.stringify(edits) : null);
  }
  var Notes = window.ElterionNotes = {
    SECRET: SECRET,
    onready: null,
    ready: function () { return !!priv; },
    players: function () { return priv ? priv.players : []; },
    get: privNote,
    set: function (oid, texts) {
      if (!priv) return;
      Object.keys(texts).forEach(function (pid) { (edits[pid] = edits[pid] || {})[oid] = texts[pid]; });
      saveEdits();
    },
    dirty: function () { return Object.keys(edits).length > 0; },
    reset: function () { edits = {}; saveEdits(); refresh(); },
    serialize: function () {
      var out = JSON.parse(JSON.stringify(priv));
      Object.keys(edits).forEach(function (p) {
        var to = p === SECRET ? (out.secrets = out.secrets || {}) : (out.notes[p] = out.notes[p] || {});
        Object.keys(edits[p]).forEach(function (o) { if (edits[p][o]) to[o] = edits[p][o]; else delete to[o]; });
      });
      return 'window.MAP_PRIVATE = ' + JSON.stringify(out, null, 2) + ';\n';
    }
  };

  // ---------- Запуск ----------
  var linkCode = codeFromLink();
  if (!App.local) { enter(linkCode); return; }
  var s = document.createElement('script');
  s.src = 'private/notes.js';
  s.onerror = function () { enter(linkCode); };
  s.onload = function () {
    priv = window.MAP_PRIVATE || null;
    if (priv) {
      try { edits = JSON.parse(read(EDIT_KEY) || '{}'); } catch (e) { edits = {}; }
      saveEdits();
      if (Notes.onready) Notes.onready();
      if (App.selected) App.openPanel(App.selected);
    }
    enter(linkCode);
  };
  document.head.appendChild(s);
})();
