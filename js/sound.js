/* Звуки карты: готовые записи из assets/sound. Браузер разрешает звук только после первого нажатия, тогда же записи и грузятся.
   App.sound(имя, { wait, g }) → { stop(секунды) }; нет звука, записи или разрешения — просто тишина. */
(function () {
  'use strict';
  var App = window.ElterionApp;
  if (!App) return;
  var KEY = 'elterion-map-mute', AC = window.AudioContext || window.webkitAudioContext, silent = { stop: function () {} };
  var ctx = null, out = null, bufs = {}, live = new Set(), rest = 0, on = true, song = false;
  try { on = localStorage.getItem(KEY) !== '1'; } catch (e) {}
  var FIRST = ['page1', 'page2', 'page3', 'open', 'close', 'coin1', 'coin2', 'coin3', 'coin4', 'coin5', 'gather', 'ray'];
  var SONG = ['word', 'knock', 'doors', 'paper', 'anvil-gerda', 'anvil-albin', 'anvil-filip', 'anvil-yohan', 'anvil-amanita', 'ash', 'hush', 'wake', 'crown'];

  function load(n) {
    if (!bufs[n]) {
      bufs[n] = fetch('assets/sound/' + n + '.mp3').then(function (r) { if (!r.ok) throw new Error(n); return r.arrayBuffer(); })
        .then(function (a) { return new Promise(function (ok, no) { ctx.decodeAudioData(a, ok, no); }); });
      bufs[n].catch(function () { delete bufs[n]; });
    }
    return bufs[n];
  }
  function fill(list) { list.forEach(function (n) { load(n).catch(function () {}); }); }
  function start() { // первое нажатие
    if (!AC || !on) return;
    if (!ctx) {
      try { ctx = new AC(); } catch (e) { AC = null; return; }
      var lim = ctx.createDynamicsCompressor(); lim.threshold.value = -6; lim.ratio.value = 12; lim.attack.value = 0.003; // частые удары не хрипят
      out = ctx.createGain(); out.gain.value = 0.6; out.connect(lim); lim.connect(ctx.destination);
      fill(FIRST); if (song) fill(SONG);
      tire();
    }
    if (ctx.state !== 'running') ctx.resume().catch(function () {});
  }
  ['pointerup', 'touchend', 'keydown', 'click'].forEach(function (n) { window.addEventListener(n, function () { if (!ctx || ctx.state !== 'running' && live.size) start(); }, { capture: true, passive: true }); });
  // Полминуты тишины — и звук засыпает, чтобы не тратить батарею
  function tire() { clearTimeout(rest); rest = setTimeout(function () { if (!live.size && ctx.state === 'running') ctx.suspend().catch(function () {}); else tire(); }, 30000); }

  App.sound = function (name, opt) {
    if (!on || !ctx) return silent;
    opt = opt || {};
    var due = performance.now() + (opt.wait || 0) * 1000, src = null, amp = null, dead = false;
    var h = { stop: function (sec) {
      if (dead) return; dead = true; live.delete(h);
      if (src) { var t = ctx.currentTime; sec = sec || 0.05; amp.gain.setValueAtTime(amp.gain.value, t); amp.gain.linearRampToValueAtTime(0, t + sec); src.stop(t + sec + 0.02); }
    } };
    live.add(h); tire();
    Promise.all([load(name), ctx.state === 'running' ? 0 : ctx.resume()]).then(function (r) {
      var late = performance.now() - due;
      if (dead) return;
      if (late > 700) { dead = true; live.delete(h); return; } // запись опоздала: лучше промолчать
      src = ctx.createBufferSource(); amp = ctx.createGain(); amp.gain.value = opt.g || 1; src.buffer = r[0]; src.connect(amp); amp.connect(out);
      src.onended = function () { dead = true; live.delete(h); };
      src.start(ctx.currentTime + Math.max(0, -late / 1000));
    }).catch(function () { dead = true; live.delete(h); });
    return h;
  };
  App.sound.song = function () { song = true; if (on && ctx) fill(SONG); }; // звуки «Песни» нужны не всем

  var box = document.getElementById('opt-sound');
  if (!AC) box.parentNode.hidden = true;
  box.checked = on;
  box.addEventListener('change', function () {
    on = box.checked;
    try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '1'); } catch (e) {}
    if (on) { start(); App.sound('page1'); } else live.forEach(function (h) { h.stop(); });
  });
})();
