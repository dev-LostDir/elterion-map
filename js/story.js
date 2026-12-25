/* Загадки на столе: что доступно игроку, что он уже сделал и пульт мастера.
   Ответы и подсказки хранятся в базе и приходят только тому, кому положены. */
(function () {
  'use strict';
  var App = window.ElterionApp, DB = window.ElterionDB;
  if (!App || !DB || !window.ElterionForge || !window.ElterionGate || !window.ElterionHall || !window.ElterionSong) return;
  var esc = App.esc, SEEN = 'elterion-map-hints';
  var code = null, mine = null;  // код игрока и его часть загадки: { stage, item, state, hints, heat, word }
  var admin = null, trial = null; // данные мастера; чьими глазами мастер сейчас смотрит
  var rev = 0, sending = 0, owed = null, retry = null; // owed — шаг, о котором база ещё не знает
  var btn = document.getElementById('story-btn'), dlg = document.getElementById('story-dialog');
  var note = document.getElementById('story-note'), bar = document.getElementById('story-bar');

  var forge = window.ElterionForge(App, {
    compass: function () { step(1).catch(function () {}); },
    awake: function () {
      if (trial) return Promise.resolve(trial);
      return step(2).then(function (t) {
        if (!t || !t.word) throw new Error('no word');
        return t;
      }).catch(function (e) { App.toast('Нет связи. Попробуй ещё раз чуть позже'); throw e; });
    },
    done: function () { step(3).catch(function () {}); }
  });

  var gate = window.ElterionGate(App, {
    open: function () {
      if (trial) return Promise.resolve({ sheet: trial.sheet });
      return step(1, 2).then(function (t) {
        if (!t || !t.sheet) throw new Error('no sheet');
        return { sheet: t.sheet };
      }).catch(function (e) { App.toast('Нет связи. Попробуй ещё раз чуть позже'); throw e; });
    },
    found: function () { step(2, 2).catch(function () {}); },
    done: function () { step(3, 2).catch(function () {}); }
  });

  var hall = window.ElterionHall(App, {
    open: function () {
      if (trial) return Promise.resolve();
      return step(1, 3).then(function (t) {
        if (!t || !t.state) throw new Error('closed');
      }).catch(function (e) { App.toast('Нет связи. Попробуй ещё раз чуть позже'); throw e; });
    }
  });

  var song = window.ElterionSong(App, hall, {
    sing: function (seq) { // восемь ударов проверяет база
      if (trial) return Promise.resolve({ ok: seq === trial.order, wait: 6 });
      var c = code;
      rev++; sending++;
      return DB.storySing(c, seq).then(function (r) {
        if (c === code && r.view) accept(r.view);
        var p = part(4);
        return { ok: r.ok, wait: r.wait, word: p && p.word };
      }).catch(function (e) { App.toast('Нет связи. Попробуй ещё раз чуть позже'); throw e; }).finally(function () { sending--; rev++; });
    },
    done: function () { return trial ? Promise.resolve(null) : step(2, 4); }
  });

  // ---------- Шаги игрока ----------
  // Часть игрока на этапе: первый лежит в mine, второй появляется в mine.next, когда все открыли свои слова,
  // третий — в mine.third, когда все собрали листы, четвёртый — в mine.fourth, когда все вошли в зал
  var KEY = { 2: 'next', 3: 'third', 4: 'fourth' };
  function part(stage) { return mine && (KEY[stage] ? mine[KEY[stage]] : mine) || null; }
  function accept(t) { // из базы мог прийти ответ старше того, что уже на экране
    var was = mine;
    mine = !was || t.state >= was.state ? t : Object.assign({}, was, { next: t.next, third: t.third, fourth: t.fourth });
    ['next', 'third', 'fourth'].forEach(function (k) { if (was && was[k] && mine[k] && mine[k].state < was[k].state) mine[k] = was[k]; });
  }
  function step(n, stage) {
    stage = stage || 1;
    var p = part(stage);
    if (trial || !code || !p) return Promise.resolve(null);
    if (p.state >= n) return Promise.resolve(p);
    var c = code;
    rev++; sending++;
    return DB.storyStep(c, stage, n).then(function (t) {
      if (c !== code || !t) return null;
      if (owed && owed.stage === stage && owed.n <= n) owed = null;
      accept(t);
      if (mine.next && !gate.S) gate.set(mine.next); // этот игрок открыл последнее слово
      if (mine.third && !hall.S) hall.set(mine.third); // или собрал последний лист
      if (mine.fourth && !song.S) song.set(mine.fourth); // или последним открыл зал
      return part(stage);
    }, function (e) {
      // Дело на столе уже сделано, а база о нём не знает: повторим сами, пока не получится
      if ((n === 3 || stage === 2 && n === 2 || stage === 4) && c === code && e.code !== 'P0002') {
        if (!owed || owed.stage < stage || owed.n < n) owed = { n: n, stage: stage };
        clearTimeout(retry);
        retry = setTimeout(function () { if (owed && c === code) step(owed.n, owed.stage).catch(function () {}); }, 15000);
      }
      throw e;
    }).finally(function () { sending--; rev++; });
  }

  // ---------- Свежие данные из базы ----------
  // r — номер из begin(): если за время загрузки игрок успел сделать шаг, ответ уже устарел
  function load(c, view, all, r) {
    admin = all || null;
    btn.hidden = !admin;
    if (trial && !admin) endTrial();
    if (c !== code) { code = c; mine = null; owed = null; clearTimeout(retry); }
    if (view !== undefined && r === rev && !sending && !owed) mine = view;
    show();
    if (dlg.open) draw();
  }
  function show() {
    forge.set(trial ? (trial.stage === 1 ? trial : null) : admin ? null : mine);
    gate.set(trial ? (trial.stage === 2 ? trial : null) : admin ? null : part(2));
    hall.set(trial ? (trial.stage === 3 ? trial : trial.stage === 4 ? trial.hall : null) : admin ? null : part(3));
    song.set(trial ? (trial.stage === 4 ? trial : null) : admin ? null : part(4));
    hint();
  }

  // ---------- Подсказка от мастера ----------
  function seen() { try { return localStorage.getItem(SEEN) || ''; } catch (e) { return ''; } }
  function hints() { var p = part(4) || part(3) || part(2); return !mine ? [] : p ? p.hints : mine.hints; }
  function mark() { return (part(4) ? 'song' : part(3) ? 'hall' : part(2) ? 'gate' : mine.item) + hints().length; }
  function hint() {
    var list = admin ? [] : hints();
    note.hidden = !list.length || seen() === mark();
    if (!note.hidden) note.querySelector('p').textContent = list[list.length - 1];
  }
  note.querySelector('button').addEventListener('click', function () {
    try { localStorage.setItem(SEEN, mark()); } catch (e) {}
    note.hidden = true;
  });

  // ---------- Пульт мастера ----------
  var STATE = ['ещё не трогает знак луны', 'носит знак луны по столу', 'предмет проснулся', 'слово открыто'];
  var STATE2 = ['надпись ещё не разгадана', 'ворота открыты, ищет обрывки', 'все обрывки найдены', 'лист собран'];
  var STATE3 = ['город ещё не назван', 'зал открыт'];
  var STATE4 = ['порядок ударов ещё не найден', 'удары верны, осталось молчание', 'горн проснулся'];
  var STAGE = { 1: 'Слова', 2: 'Ворота и обрывки', 3: 'Зал с горном', 4: 'Восемь ударов' }, FULL = { 1: 3, 2: 3, 3: 1, 4: 2 };
  var ITEM = { hammer: 'молот', lens: 'закопчённое стекло', brand: 'клеймо во льду', ring: 'перстень-печатка', lantern: 'болотный фонарь' };
  function draw() {
    if (!admin) { dlg.close(); return; }
    var at = dlg.scrollTop, list = admin.players;
    dlg.innerHTML = '<h2>Песнь Горна</h2><label class="switch"><input type="checkbox"' + (admin.on ? ' checked' : '') + '> Загадка доступна игрокам</label>' +
      '<p>' + (admin.on ? 'Каждый проходит свою часть в любое время, успехи сохраняются.' : 'Сейчас предметы просто лежат на столе и ни на что не откликаются.') + '</p>' +
      '<ul>' + list.map(function (p, i) {
        var two = p.stage === 2, three = p.stage === 3, four = p.stage === 4, d = p.data || {}, full = FULL[p.stage];
        var ready = p.stage === 1 || p.state || list.every(function (q) { return q.stage !== p.stage - 1 || q.state >= FULL[q.stage]; });
        var about = two ? 'Надпись появится у игроков в описании Перевала Эка, когда все пятеро откроют свои слова.'
          : three ? 'Когда все пятеро соберут листы, в воротах на карте затлеет свет, а в описании Перевала Эка появится надпись: «' + esc(p.word) + '». Прочитав её, нужно открыть на карте город ' + esc((App.findById(d.key) || {}).name || d.key) + '.'
          : four ? 'Когда зал откроют все пятеро, каждый увидит в горне своё правило. Верный порядок: ' + esc(String(d.order).split(',').map(function (id) { return (d.cast.find(function (c) { return c.id === id; }) || {}).name; }).join(', ')) + '. После ударов загорится слово «' + esc(p.word) + '»: нужно около 12 секунд ничего не нажимать. Когда закончит последний, у всех пятерых загорится Венец Пламени с текстом.' : '';
        var left = p.all.length - p.hints;
        return (!i || list[i - 1].stage !== p.stage ? '<li class="stage"><h3>Этап ' + p.stage + '. ' + STAGE[p.stage] + '</h3>' + about + '</li>' : '') +
          '<li data-i="' + i + '"><b>' + esc(p.who) + '</b>' + (three ? '' : four ? '. ' + esc((d.rule || []).join(' ')) : two ? '. На воротах: «' + esc(p.word) + '»<br>На листе: ' + esc((d.lines || []).join(', ')) : ', ' + esc(ITEM[p.item] || p.item) + '. Слово: «' + esc(p.word) + '»') + '<br><span class="st' + (p.state >= full ? ' ok' : '') + '">' + (four ? p.wait ? ['ошибка в порядке, горн под пеплом 10 минут'] : ready ? STATE4 : ['ждёт, пока все откроют зал'] : three ? ready ? STATE3 : ['ждёт, пока все соберут листы'] : two ? ready ? STATE2 : ['ждёт, пока все откроют слова'] : STATE)[p.state] + '</span>' +
          (p.hints ? '<ol>' + p.all.slice(0, p.hints).map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ol>' : '') +
          '<div class="row">' + (left && (three || four ? p.state < full : two || p.state < 3) ? '<button class="btn secondary" data-do="hint">Дать подсказку, ещё ' + left + '</button>' : '') +
          (p.state < full ? '<button class="btn secondary" data-do="pass">' + (four ? 'Разбудить горн' : three ? 'Открыть зал' : two ? p.state ? 'Собрать лист' : 'Открыть ворота' : p.state < 2 ? 'Разбудить предмет' : 'Открыть слово') + '</button>' : '') +
          (p.state || p.hints || p.wait ? '<button class="btn secondary" data-do="reset">Начать заново</button>' : '') +
          '<button class="btn secondary" data-do="try">Посмотреть самому</button></div></li>';
      }).join('') + '</ul><p class="error" role="alert"></p><div class="row"><button class="btn" data-do="close">Закрыть</button></div>';
    dlg.scrollTop = at;
  }
  btn.addEventListener('click', function () { draw(); dlg.showModal(); });
  async function send(job) {
    dlg.querySelectorAll('button, input').forEach(function (b) { b.disabled = true; });
    var bad = false;
    try { await job(); admin = await DB.storyAdmin(); } catch (e) { bad = true; }
    if (dlg.open) {
      draw();
      if (bad) dlg.querySelector('.error').textContent = 'Не получилось сохранить. Проверь интернет и попробуй ещё раз.';
    }
  }
  dlg.addEventListener('change', function (e) { var on = e.target.checked; send(function () { return DB.storySwitch(on); }); });
  dlg.addEventListener('click', function (e) {
    var b = e.target.closest('[data-do]'), act = b && b.dataset.do, li = b && b.closest('[data-i]');
    if (e.target === dlg || act === 'close') { dlg.close(); return; }
    if (!li) return;
    var p = admin.players[li.dataset.i];
    if (act === 'hint') send(function () { return DB.storyMove(p.id, p.stage, p.state, p.hints + 1); });
    else if (act === 'pass') send(function () { return DB.storyMove(p.id, p.stage, p.stage > 2 ? FULL[p.stage] : p.stage === 2 ? (p.state ? 3 : 1) : p.state < 2 ? 2 : 3, p.hints); });
    else if (act === 'reset') { if (confirm(p.who + ': начать эту часть заново? ' + (p.stage === 4 ? 'Горн уснёт, Венец Пламени погаснет у всех, подсказки' : p.stage === 3 ? 'Зал закроется, подсказки' : p.stage === 2 ? 'Лист и подсказки' : 'Слово и подсказки') + ' пропадут.')) send(function () { return DB.storyMove(p.id, p.stage, 0, 0); }); }
    else if (act === 'try') {
      dlg.close();
      forge.set(null); gate.set(null); hall.set(null); song.set(null);
      trial = p.stage === 4 ? { stage: 4, trial: true, state: 0, rule: p.data.rule, cast: p.data.cast, order: p.data.order, word: p.word, finale: { place: p.data.place, lines: p.data.lines },
          hall: { trial: true, state: 1, text: '', lines: [], place: p.data.hall } }
        : p.stage === 3 ? { stage: 3, trial: true, state: 0, text: p.word, lines: p.data.lines, place: p.data.place, key: p.data.key }
        : p.stage === 2 ? { stage: 2, trial: true, state: 0, text: p.word, heat: p.heat, line: p.data.line, place: p.data.place, sheet: { title: p.data.title, lines: p.data.lines } }
        : { stage: 1, item: p.item, heat: p.heat, word: p.word, state: 0 };
      bar.querySelector('span').textContent = 'Просмотр: ' + p.who + '. Игроки этого не видят';
      bar.hidden = false;
      show();
      if (trial.stage === 4) hall.enter(true);
    }
  });
  function endTrial() { trial = null; bar.hidden = true; show(); }
  bar.querySelector('button').addEventListener('click', endTrial);

  window.ElterionStory = {
    begin: function () { return rev; }, load: load, forge: forge, gate: gate, hall: hall, song: song,
    // Подсказки остаются в окне личного кода
    hintsHtml: function () {
      var list = mine ? mine.hints.concat(part(2) ? part(2).hints : [], part(3) ? part(3).hints : [], part(4) ? part(4).hints : []) : [];
      return list.length ? '<h3>Подсказки мастера</h3><ol>' + list.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ol>' : '';
    }
  };
})();
