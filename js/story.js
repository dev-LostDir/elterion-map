/* Загадки на столе: что доступно игроку, что он уже сделал и пульт мастера.
   Ответы и подсказки хранятся в базе и приходят только тому, кому положены. */
(function () {
  'use strict';
  var App = window.ElterionApp, DB = window.ElterionDB;
  if (!App || !DB || !window.ElterionForge || !window.ElterionGate) return;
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

  // ---------- Шаги игрока ----------
  // Часть игрока на этапе: первый лежит в mine, второй появляется в mine.next, когда все открыли свои слова
  function part(stage) { return mine && (stage === 2 ? mine.next : mine) || null; }
  function accept(t) { // из базы мог прийти ответ старше того, что уже на экране
    var next = mine && mine.next;
    if (!mine || t.state >= mine.state) mine = t; else mine.next = t.next;
    if (next && mine.next && mine.next.state < next.state) mine.next = next;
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
      return part(stage);
    }, function (e) {
      // Дело на столе уже сделано, а база о нём не знает: повторим сами, пока не получится
      if ((n === 3 || stage === 2 && n === 2) && c === code && e.code !== 'P0002') {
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
    hint();
  }

  // ---------- Подсказка от мастера ----------
  function seen() { try { return localStorage.getItem(SEEN) || ''; } catch (e) { return ''; } }
  function hints() { var p = part(2); return !mine ? [] : p ? p.hints : mine.hints; }
  function mark() { return (part(2) ? 'gate' : mine.item) + hints().length; }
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
  var ITEM = { hammer: 'молот', lens: 'закопчённое стекло', brand: 'клеймо во льду', ring: 'перстень-печатка', lantern: 'болотный фонарь' };
  function draw() {
    if (!admin) { dlg.close(); return; }
    var at = dlg.scrollTop, list = admin.players;
    dlg.innerHTML = '<h2>Песнь Горна</h2><label class="switch"><input type="checkbox"' + (admin.on ? ' checked' : '') + '> Загадка доступна игрокам</label>' +
      '<p>' + (admin.on ? 'Каждый проходит свою часть в любое время, успехи сохраняются.' : 'Сейчас предметы просто лежат на столе и ни на что не откликаются.') + '</p>' +
      '<ul>' + list.map(function (p, i) {
        var two = p.stage === 2, d = p.data || {}, ready = !two || p.state || list.every(function (q) { return q.stage !== 1 || q.state === 3; });
        var left = p.all.length - p.hints;
        return (!i || list[i - 1].stage !== p.stage ? '<li class="stage"><h3>Этап ' + p.stage + (two ? '. Ворота и обрывки' : '. Слова') + '</h3>' + (two ? 'Надпись появится у игроков в описании Перевала Эка, когда все пятеро откроют свои слова.' : '') + '</li>' : '') +
          '<li data-i="' + i + '"><b>' + esc(p.who) + '</b>' + (two ? '. На воротах: «' + esc(p.word) + '»<br>На листе: ' + esc((d.lines || []).join(', ')) : ', ' + esc(ITEM[p.item] || p.item) + '. Слово: «' + esc(p.word) + '»') + '<br><span class="st' + (p.state === 3 ? ' ok' : '') + '">' + (two ? ready ? STATE2 : ['ждёт, пока все откроют слова'] : STATE)[p.state] + '</span>' +
          (p.hints ? '<ol>' + p.all.slice(0, p.hints).map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ol>' : '') +
          '<div class="row">' + (left && (two || p.state < 3) ? '<button class="btn secondary" data-do="hint">Дать подсказку, ещё ' + left + '</button>' : '') +
          (p.state < 3 ? '<button class="btn secondary" data-do="pass">' + (two ? p.state ? 'Собрать лист' : 'Открыть ворота' : p.state < 2 ? 'Разбудить предмет' : 'Открыть слово') + '</button>' : '') +
          (p.state || p.hints ? '<button class="btn secondary" data-do="reset">Начать заново</button>' : '') +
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
    else if (act === 'pass') send(function () { return DB.storyMove(p.id, p.stage, p.stage === 2 ? (p.state ? 3 : 1) : p.state < 2 ? 2 : 3, p.hints); });
    else if (act === 'reset') { if (confirm(p.who + ': начать эту часть заново? ' + (p.stage === 2 ? 'Лист' : 'Слово') + ' и подсказки пропадут.')) send(function () { return DB.storyMove(p.id, p.stage, 0, 0); }); }
    else if (act === 'try') {
      dlg.close();
      forge.set(null); gate.set(null);
      trial = p.stage === 2 ? { stage: 2, trial: true, state: 0, text: p.word, heat: p.heat, line: p.data.line, place: p.data.place, sheet: { title: p.data.title, lines: p.data.lines } }
        : { stage: 1, item: p.item, heat: p.heat, word: p.word, state: 0 };
      bar.querySelector('span').textContent = 'Просмотр: ' + p.who + '. Игроки этого не видят';
      bar.hidden = false;
      show();
    }
  });
  function endTrial() { trial = null; bar.hidden = true; show(); }
  bar.querySelector('button').addEventListener('click', endTrial);

  window.ElterionStory = {
    begin: function () { return rev; }, load: load, forge: forge, gate: gate,
    // Подсказки остаются в окне личного кода
    hintsHtml: function () {
      var list = mine ? mine.hints.concat(part(2) ? part(2).hints : []) : [];
      return list.length ? '<h3>Подсказки мастера</h3><ol>' + list.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ol>' : '';
    }
  };
})();
