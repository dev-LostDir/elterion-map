/* Загадки на столе: что доступно игроку, что он уже сделал и пульт мастера.
   Ответы и подсказки хранятся в базе и приходят только тому, кому положены. */
(function () {
  'use strict';
  var App = window.ElterionApp, DB = window.ElterionDB;
  if (!App || !DB || !window.ElterionForge) return;
  var esc = App.esc, SEEN = 'elterion-map-hints';
  var code = null, mine = null;  // код игрока и его часть загадки: { stage, item, state, hints, heat, word }
  var admin = null, trial = null; // данные мастера; чьими глазами мастер сейчас смотрит
  var rev = 0, sending = 0, owed = 0, retry = null; // owed — шаг, о котором база ещё не знает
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

  // ---------- Шаги игрока ----------
  function step(n) {
    if (trial || !code || !mine) return Promise.resolve(null);
    if (mine.state >= n) return Promise.resolve(mine);
    var c = code, stage = mine.stage;
    rev++; sending++;
    return DB.storyStep(c, stage, n).then(function (t) {
      if (c !== code || !t) return null;
      if (owed <= n) owed = 0;
      if (!mine || t.state >= mine.state) mine = t;
      return t;
    }, function (e) {
      // Слово уже на столе, а база о нём не знает: повторим сами, пока не получится
      if (n === 3 && c === code && e.code !== 'P0002') {
        owed = 3; clearTimeout(retry);
        retry = setTimeout(function () { if (owed && c === code) step(3).catch(function () {}); }, 15000);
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
    if (c !== code) { code = c; mine = null; owed = 0; clearTimeout(retry); }
    if (view !== undefined && r === rev && !sending && !owed) mine = view;
    show();
    if (dlg.open) draw();
  }
  function show() {
    forge.set(trial || (admin ? null : mine));
    hint();
  }

  // ---------- Подсказка от мастера ----------
  function seen() { try { return localStorage.getItem(SEEN) || ''; } catch (e) { return ''; } }
  function mark() { return mine.item + mine.hints.length; }
  function hint() {
    var list = !admin && mine && mine.hints || [];
    note.hidden = !list.length || seen() === mark();
    if (!note.hidden) note.querySelector('p').textContent = list[list.length - 1];
  }
  note.querySelector('button').addEventListener('click', function () {
    try { localStorage.setItem(SEEN, mark()); } catch (e) {}
    note.hidden = true;
  });

  // ---------- Пульт мастера ----------
  var STATE = ['ещё не трогает знак луны', 'носит знак луны по столу', 'предмет проснулся', 'слово открыто'];
  var ITEM = { hammer: 'молот', lens: 'закопчённое стекло', brand: 'клеймо во льду', ring: 'перстень-печатка', lantern: 'болотный фонарь' };
  function draw() {
    if (!admin) { dlg.close(); return; }
    var at = dlg.scrollTop, list = admin.players;
    dlg.innerHTML = '<h2>Песнь Горна</h2><label class="switch"><input type="checkbox"' + (admin.on ? ' checked' : '') + '> Загадка доступна игрокам</label>' +
      '<p>' + (admin.on ? 'Каждый проходит свою часть в любое время, успехи сохраняются.' : 'Сейчас предметы просто лежат на столе и ни на что не откликаются.') + '</p>' +
      '<ul>' + list.map(function (p, i) {
        var left = p.all.length - p.hints;
        return '<li data-i="' + i + '"><b>' + esc(p.who) + '</b>, ' + esc(ITEM[p.item] || p.item) + '. Слово: «' + esc(p.word) + '»<br><span class="st' + (p.state === 3 ? ' ok' : '') + '">' + STATE[p.state] + '</span>' +
          (p.hints ? '<ol>' + p.all.slice(0, p.hints).map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ol>' : '') +
          '<div class="row">' + (left && p.state < 3 ? '<button class="btn secondary" data-do="hint">Дать подсказку, ещё ' + left + '</button>' : '') +
          (p.state < 3 ? '<button class="btn secondary" data-do="pass">' + (p.state < 2 ? 'Разбудить предмет' : 'Открыть слово') + '</button>' : '') +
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
    else if (act === 'pass') send(function () { return DB.storyMove(p.id, p.stage, p.state < 2 ? 2 : 3, p.hints); });
    else if (act === 'reset') { if (confirm(p.who + ': начать эту часть заново? Слово и подсказки пропадут.')) send(function () { return DB.storyMove(p.id, p.stage, 0, 0); }); }
    else if (act === 'try') {
      dlg.close();
      forge.set(null);
      trial = { item: p.item, heat: p.heat, word: p.word, state: 0 };
      bar.querySelector('span').textContent = 'Просмотр: ' + p.who + '. Игроки этого не видят';
      bar.hidden = false;
      show();
    }
  });
  function endTrial() { trial = null; bar.hidden = true; show(); }
  bar.querySelector('button').addEventListener('click', endTrial);

  window.ElterionStory = {
    begin: function () { return rev; }, load: load, forge: forge,
    // Подсказки остаются в окне личного кода
    hintsHtml: function () {
      return mine && mine.hints.length ? '<h3>Подсказки мастера</h3><ol>' + mine.hints.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ol>' : '';
    }
  };
})();
