/* Живые данные карты: загрузка из базы, личные коды игроков и вход мастера. */
(function () {
  'use strict';

  var App = window.ElterionApp, DB = window.ElterionDB, Path = window.ElterionPath, Story = window.ElterionStory;
  if (!App || !DB) return;
  var esc = App.esc;
  var CODE_KEY = 'elterion-map-player-code', CACHE_KEY = 'elterion-map-cache';
  var POLL_MS = 30000;

  var me = null;      // игрок, чей код введён: { id, name, notes }
  var master = null;  // данные мастера: { players, secrets, notes }
  var version = null; // номер последнего изменения в базе, которое уже на экране

  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function write(key, v) { try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch (e) {} }

  // ---------- Код ----------
  // Прощаем строчные буквы, пробелы и русскую раскладку у букв-двойников.
  var TWINS = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', Р: 'P', С: 'C', Т: 'T', Х: 'X', У: 'Y' };
  function cleanCode(s) {
    return String(s || '').toUpperCase().replace(/[А-Я]/g, function (c) { return TWINS[c] || c; }).replace(/[^A-Z0-9]/g, '');
  }
  async function unlock(text) {
    var code = cleanCode(text);
    var found = code ? await DB.openCode(code) : null;
    if (!found) return false;
    me = found;
    write(CODE_KEY, code);
    refresh();
    if (Story) load().catch(function () {}); // своя часть загадки
    return true;
  }
  function forget() { me = null; write(CODE_KEY, null); refresh(); if (Story) Story.load(null, null, null, 0); }

  // ---------- Загрузка ----------
  function unpack(rows) {
    var out = { regions: [], places: [], layers: [] };
    rows.forEach(function (r) {
      var o = Object.assign({ id: r.id }, r.data);
      if (r.hidden) o.hidden = true;
      if (r.kind === 'region') { if (o.points && o.points.length > 2) out.regions.push(o); }
      else if (r.kind === 'place') out.places.push(o);
      else if (r.kind === 'faction' || r.kind === 'danger') { if (o.points && o.points.length > 2) { o.layer = r.kind; out.layers.push(o); } }
      else if (r.kind === 'rumor' || r.kind === 'quest' || r.kind === 'pin') { o.layer = r.kind; out.layers.push(o); }
    });
    return out;
  }
  function busy() { return !!(App.busy && App.busy()) || !!(Path && Path.busy()); }
  function show(rows) {
    var d = unpack(rows);
    if (d.regions.length + d.places.length) App.replaceData(d.regions, d.places, d.layers); // пустой ответ карту не стирает
    if (Path) Path.load(rows.filter(function (r) { return r.id === 'party'; })[0], master && master.secrets.party);
  }

  var loading = null, again = false;
  // Несколько просьб обновиться подряд сливаются в одну, но последняя всегда получает свежие данные.
  function load() {
    if (loading) { again = true; return loading; }
    loading = (async function () {
      try { do { again = false; await loadOnce(); } while (again); } finally { loading = null; }
    })();
    return loading;
  }
  async function loadOnce() {
    var code = read(CODE_KEY), rev = Story && Story.begin();
    try {
      var v = await DB.version();
      var got = await Promise.all([DB.objects(), DB.signedIn() ? DB.masterData() : null, code ? DB.openCode(code) : null,
        Story && code ? DB.story(code) : null, Story && DB.signedIn() ? DB.storyAdmin() : null]);
      if (busy()) return; // идёт правка: обновимся, когда её закончат
      master = DB.signedIn() ? got[1] : null;
      if (code === read(CODE_KEY)) {
        me = got[2];
        if (code && !me) write(CODE_KEY, null); // код заменили или он от старой версии
      }
      if (!master) write(CACHE_KEY, JSON.stringify(got[0]));
      App.master = !!master;
      show(got[0]);
      if (Story && code === read(CODE_KEY)) Story.load(me ? code : null, me ? got[3] : null, got[4], rev);
      version = v;
      refresh();
      App.openHash();
    } catch (e) {
      if (e.signedOut) { master = null; refresh(); if (Story) Story.load(null, null, null, 0); App.toast('Вход мастера закончился, войди заново'); again = true; return; }
      throw e;
    }
  }
  async function poll() {
    if (document.hidden || loading || busy()) return;
    try { if (version === null || await DB.version() !== version) await load(); } catch (e) { /* нет связи: попробуем позже */ }
  }

  // Сигнал о правке. Частые сигналы сливаются, чтобы не дёргать базу чаще двух раз в секунду.
  var lastSignal = 0, signalTimer = null;
  function signal() {
    clearTimeout(signalTimer);
    var wait = lastSignal + 500 - Date.now();
    if (wait > 0) { signalTimer = setTimeout(signal, wait); return; }
    lastSignal = Date.now();
    if (loading) again = true; else poll();
  }

  // ---------- Тексты в описании ----------
  function section(name, text) {
    if (!text) return '';
    return '<h3>Заметки для ' + esc(name) + '</h3><div class="p-notes">' +
      String(text).split(/\n+/).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') + '</div>';
  }
  App.notesHtml = function (o, masterMode) {
    if (master && masterMode) {
      var secret = master.secrets[o.id];
      return master.players.map(function (p) { return section(p.name, (master.notes[p.id] || {})[o.id]); }).join('') +
        (secret ? '<h3>Секрет мастера</h3><div class="p-secret">' + esc(secret).replace(/\n+/g, '<br>') + '</div>' : '');
    }
    return me ? section(me.name, me.notes[o.id]) : '';
  };

  // ---------- Окно входа ----------
  var btn = document.getElementById('code-btn');
  var dlg = document.getElementById('code-dialog');
  function title() { return master ? 'Мастер' : 'Заметки для ' + me.name; }
  function refresh() {
    var on = !!(master || me);
    btn.querySelector('.name').textContent = on ? title() : 'Ввести код';
    btn.classList.toggle('active', on);
    App.setMaster(!!master);
    if (window.ElterionEditor) ElterionEditor.refresh();
    if (window.ElterionPins) ElterionPins.refresh();
    if (Path && !master) Path.close();
  }
  var ROW = '<div class="row">', CLOSE = '<button type="button" class="btn secondary" data-do="close">Отмена</button>';
  function drawDialog(kind) {
    if (kind === 'master') {
      dlg.innerHTML = '<form data-form="master"><h2>Вход мастера</h2>' +
        '<label for="m-email">Почта</label><input id="m-email" type="email" autocomplete="username" required>' +
        '<label for="m-pass">Пароль</label><input id="m-pass" type="password" autocomplete="current-password" required>' +
        '<p class="error" role="alert"></p>' + ROW + '<button class="btn">Войти</button>' + CLOSE + '</div></form>';
    } else if (master || me) {
      dlg.innerHTML = '<h2>' + esc(title()) + '</h2><p>' + (master
        ? 'В меню есть «Режим мастера», «Путь» и «Редактор». Всё, что сохранишь, сразу появится у игроков. На чужом устройстве не забудь нажать «Выйти».'
        : 'Нажми на город, регион или опасную зону на карте. Если твой персонаж знает о нём что-то особенное, это будет написано под общим описанием. Код вводить снова не нужно, браузер его запомнил.') + '</p>' + (Story && !master ? Story.hintsHtml() : '') +
        ROW + '<button type="button" class="btn" data-do="close">Понятно</button><button type="button" class="btn secondary" data-do="' + (master ? 'logout' : 'forget') + '">Выйти</button></div>' +
        (master ? '' : '<p class="alt"><button type="button" class="link" data-do="master">Я мастер</button></p>');
    } else {
      dlg.innerHTML = '<form data-form="code"><h2>Личный код</h2><p>Введи код от мастера, чтобы увидеть заметки своего персонажа.</p>' +
        '<input id="code-input" type="text" aria-label="Личный код" placeholder="Код от мастера" autocomplete="off" autocapitalize="characters" spellcheck="false">' +
        '<p class="error" role="alert"></p>' + ROW + '<button class="btn">Войти</button>' + CLOSE + '</div></form>' +
        '<p class="alt"><button type="button" class="link" data-do="master">Я мастер</button></p>';
    }
  }
  btn.addEventListener('click', function () { drawDialog(master && !DB.signedIn() ? 'master' : ''); dlg.showModal(); });
  dlg.addEventListener('close', function () { if (!dlg.open) dlg.innerHTML = ''; }); // не оставляем пароль на странице
  dlg.addEventListener('click', async function (e) {
    var b = e.target.closest('[data-do]'), act = b && b.dataset.do;
    if (act === 'master') { drawDialog('master'); document.getElementById('m-email').focus(); return; }
    if (act === 'logout' && busy() && !confirm('Есть несохранённые правки, они пропадут. Выйти?')) return;
    if (act || e.target === dlg) dlg.close();
    if (act === 'forget') forget();
    if (act === 'logout') {
      if (window.ElterionEditor) ElterionEditor.close();
      if (Path) Path.drop();
      var out = DB.logout();
      master = null; refresh();
      if (Story) Story.load(null, null, null, 0);
      await out;
      load().catch(function () {});
    }
  });
  dlg.addEventListener('submit', async function (e) {
    e.preventDefault();
    var form = e.target, err = form.querySelector('.error'), go = form.querySelector('.btn');
    go.disabled = true; err.textContent = '';
    try {
      if (form.dataset.form === 'master') {
        await DB.login(document.getElementById('m-email').value.trim(), document.getElementById('m-pass').value);
        App.showMaster();
        await load();
        dlg.close();
        App.toast('Режим мастера включён');
      } else if (await unlock(document.getElementById('code-input').value)) drawDialog();
      else err.textContent = 'Код не подошёл. Проверь, что он введён целиком.';
    } catch (x) {
      err.textContent = x.code === 'not_master' ? 'Этот вход не принадлежит мастеру карты.'
        : x.status === 400 ? (x.code === 'email_not_confirmed' ? 'Почта ещё не подтверждена в Supabase.' : 'Почта или пароль не подошли.')
        : x.status === 429 ? 'Слишком много попыток. Подожди пару минут.'
        : 'Нет связи с базой. Проверь интернет и попробуй ещё раз.';
    }
    go.disabled = false;
  });

  // Личная ссылка вида …/#code=XXXX. Код сразу убираем из адреса, чтобы он не попал на скриншот.
  function codeFromLink() {
    var m = /^#code=(.+)$/.exec(location.hash);
    if (!m) return '';
    history.replaceState(null, '', location.pathname + location.search);
    return m[1];
  }
  async function enter(code) {
    try { App.toast(await unlock(code) ? 'Открыто: Заметки для ' + me.name : 'Код из ссылки не подошёл'); }
    catch (e) { App.toast('Нет связи с базой, заметки не открылись'); }
  }
  window.addEventListener('hashchange', function () { var c = codeFromLink(); if (c) enter(c); });

  // ---------- Для редактора ----------
  window.ElterionNotes = {
    ready: function () { return !!master; },
    players: function () { return master ? master.players : []; },
    secret: function (oid) { return (master && master.secrets[oid]) || ''; },
    get: function (pid, oid) { return (master && (master.notes[pid] || {})[oid]) || ''; },
    playerId: function () { return (me && me.id) || ''; }, code: function () { return read(CODE_KEY); },
    cleanCode: cleanCode, reload: load, poll: poll, site: 'https://dev-lostdir.github.io/elterion-map/'
  };

  // ---------- Запуск ----------
  var linkCode = codeFromLink();
  try { var cached = JSON.parse(read(CACHE_KEY) || 'null'); if (cached) show(cached); } catch (e) { write(CACHE_KEY, null); }
  (async function () {
    if (linkCode) await enter(linkCode);
    try { await load(); } catch (e) { if (DB.signedIn() || read(CODE_KEY)) App.toast('Нет связи с базой, показана сохранённая карта'); }
  })();
  DB.listen(signal);
  setInterval(poll, POLL_MS); // запасной путь, если живой связи нет
  document.addEventListener('visibilitychange', poll);
  window.addEventListener('online', poll);
})();
