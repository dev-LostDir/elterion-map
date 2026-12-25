/* Связь с базой (Supabase). Ключ ниже публичный: что кому можно, решают правила в самой базе (db/schema.sql). */
(function () {
  'use strict';
  var URL_ = 'https://eayijenqxtocvouwuevk.supabase.co';
  var KEY = 'sb_publishable_-0HDvmr0p-fxRL8xU7YI-Q_lb2w-pOp';
  var STORE = 'elterion-map-session';

  function stored() { try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { return null; } }
  var session = stored(), refreshing = null;
  function keep(s) {
    session = s;
    try { if (s) localStorage.setItem(STORE, JSON.stringify(s)); else localStorage.removeItem(STORE); } catch (e) {}
  }

  async function call(path, opts, token) {
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 20000);
    try {
      var headers = Object.assign({ apikey: KEY, 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}, opts.headers);
      var r = await fetch(URL_ + path, { method: opts.method || 'GET', headers: headers, signal: stop.signal, cache: 'no-store',
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
      var text = await r.text(), data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) {}
      if (r.ok) return data;
      var err = new Error((data && (data.message || data.msg || data.error_description)) || 'HTTP ' + r.status);
      err.status = r.status; err.code = data && (data.code || data.error_code);
      throw err;
    } finally { clearTimeout(timer); }
  }

  function accept(d) {
    keep({ access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000, email: d.user && d.user.email });
  }
  async function renew() {
    var other = stored(); // другая вкладка могла уже обновить вход
    if (other && session && other.refresh !== session.refresh) { session = other; if (other.until - Date.now() > 60000) return; }
    var used = session.refresh;
    try { accept(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: used } })); }
    catch (e) {
      if (e.status >= 400 && e.status < 500 && e.status !== 429) {
        other = stored();
        if (other && other.refresh !== used) { session = other; return; }
        keep(null);
        e.signedOut = true;
      }
      throw e;
    }
  }
  function token() {
    if (!session) return Promise.resolve(null);
    if (session.until - Date.now() > 60000) return Promise.resolve(session.access);
    refreshing = refreshing || renew().finally(function () { refreshing = null; });
    return refreshing.then(function () { return session && session.access; });
  }
  async function api(path, opts) {
    var t = await token();
    try { return await call(path, opts || {}, t); }
    catch (e) {
      if (e.status !== 401 || !t || !session) throw e;
      session.until = 0;
      return call(path, opts || {}, await token());
    }
  }
  function rpc(name, body) { return api('/rest/v1/rpc/' + name, { method: 'POST', body: body || {} }); }
  function rows(path) { return api('/rest/v1/' + path); }

  function maybe(promise) { return promise.catch(function (e) { if (e.status === 404) return null; throw e; }); }

  // ---------- Живая связь ----------
  // После сохранения карта мастера подаёт сигнал, и открытые карты сразу проверяют базу.
  // В сигнале нет данных: что кому видно, по-прежнему решает база. Канал открытый, поэтому верить в нём нечему.
  var ROOM = 'map', me = Math.random().toString(36).slice(2);
  function announce() {
    fetch(URL_ + '/realtime/v1/api/broadcast', { method: 'POST', keepalive: true, headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ topic: ROOM, event: 'changed', payload: { from: me }, private: false }] }) }).catch(function () {});
  }
  function told(promise) { return promise.then(function (r) { announce(); return r; }); }
  function listen(onSignal) {
    var ws = null, tries = 0, beat = null, waiting = false, retry = null;
    function open() {
      clearTimeout(retry);
      var s;
      try { s = ws = new WebSocket(URL_.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + KEY + '&vsn=1.0.0'); } catch (e) { return; }
      function send(topic, event, payload, ref) { s.send(JSON.stringify({ topic: topic, event: event, payload: payload, ref: ref, join_ref: '1' })); }
      s.onopen = function () {
        send('realtime:' + ROOM, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false } }, '1');
        waiting = false;
        beat = setInterval(function () {
          if (waiting) { lost(); return; } // на прошлый стук не ответили: связь оборвалась молча
          waiting = true;
          send('phoenix', 'heartbeat', {}, 'beat');
        }, 25000);
      };
      s.onmessage = function (e) {
        var m;
        try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.event === 'phx_reply' && m.ref === 'beat') waiting = false;
        else if (m.event === 'phx_reply' && m.ref === '1') {
          if (m.payload && m.payload.status === 'ok') { tries = 0; onSignal(); } else lost(); // пока связи не было, могли что-то поменять
        } else if (m.event === 'phx_error' || m.event === 'phx_close') lost();
        else if (m.event === 'broadcast' && !(m.payload && m.payload.payload && m.payload.payload.from === me)) onSignal();
      };
      s.onclose = lost;
      function lost() {
        if (ws !== s) return;
        ws = null;
        clearInterval(beat);
        s.close();
        retry = setTimeout(open, Math.min(60000, 1000 * Math.pow(2, tries++)) * (0.7 + Math.random() * 0.6));
      }
    }
    open();
    window.addEventListener('online', function () { if (!ws) { tries = 0; open(); } });
  }

  window.ElterionDB = {
    listen: listen,
    signedIn: function () { return !!session; },
    login: async function (email, password) {
      accept(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: password } }));
      var ok = false;
      try { ok = await rpc('is_master'); } finally { if (!ok) keep(null); }
      if (!ok) throw Object.assign(new Error('not master'), { code: 'not_master' });
    },
    logout: async function () {
      var t = session && session.access;
      keep(null);
      if (t) try { await call('/auth/v1/logout?scope=local', { method: 'POST' }, t); } catch (e) {}
    },
    version: function () { return rpc('map_version'); },
    isMaster: function () { return rpc('is_master'); },
    openCode: function (code) { return call('/rest/v1/rpc/open_code', { method: 'POST', body: { p_code: code } }); },
    objects: function () { return rows('objects?select=id,kind,hidden,data&kind=in.(region,place,party,faction,danger,rumor,quest,pin)&order=sort,id'); },
    masterData: async function () {
      var r = await Promise.all([rows('players?select=id,name&order=sort,id'), rows('secrets?select=object_id,body'), rows('notes?select=player_id,object_id,body')]);
      var out = { players: r[0], secrets: {}, notes: {} };
      r[1].forEach(function (s) { out.secrets[s.object_id] = s.body; });
      r[2].forEach(function (n) { (out.notes[n.player_id] = out.notes[n.player_id] || {})[n.object_id] = n.body; });
      return out;
    },
    save: function (kind, o, secret, notes, isNew) {
      var data = Object.assign({}, o);
      delete data.id; delete data.hidden;
      return told(rpc('save_object', { p_id: o.id, p_kind: kind, p_hidden: !!o.hidden, p_data: data, p_secret: secret || '', p_notes: notes || {}, p_new: !!isNew }));
    },
    remove: async function (id) {
      var gone = await api('/rest/v1/objects?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=representation' } });
      if (!gone || !gone.length) throw new Error('not deleted');
      announce();
    },
    // Заметки игроков на карте: база сама проверяет код, лимит и автора.
    savePin: function (code, p) {
      return told(call('/rest/v1/rpc/save_pin', { method: 'POST', body: { p_code: code, p_id: p.id || null, p_x: p.x, p_y: p.y, p_name: p.name, p_body: p.body } }));
    },
    dropPin: function (code, id) { return told(call('/rest/v1/rpc/delete_pin', { method: 'POST', body: { p_code: code, p_id: id } })); },
    // Загадки на столе. Пока в базе нет этих функций, загадок просто нет.
    story: function (code) { return maybe(call('/rest/v1/rpc/story_view', { method: 'POST', body: { p_code: code } })); },
    storyStep: function (code, stage, state) { return told(call('/rest/v1/rpc/story_step', { method: 'POST', body: { p_code: code, p_stage: stage, p_state: state } })); },
    storySing: function (code, seq) { return told(call('/rest/v1/rpc/story_sing', { method: 'POST', body: { p_code: code, p_seq: seq } })); },
    storyAdmin: function () { return maybe(rpc('story_admin')); },
    storySwitch: function (on) { return told(rpc('story_switch', { p_on: on })); },
    storyMove: function (id, stage, state, hints) { return told(rpc('story_move', { p_player: id, p_stage: stage, p_state: state, p_hints: hints })); },
    addPlayer: function (p) { return api('/rest/v1/players', { method: 'POST', body: p }); },
    setCode: async function (id, hash) {
      var r = await api('/rest/v1/players?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: { code_hash: hash }, headers: { Prefer: 'return=representation' } });
      if (!r || !r.length) throw new Error('not changed');
      announce();
    },
    backup: async function () {
      var t = ['objects', 'players', 'secrets', 'notes'];
      var r = await Promise.all(t.map(function (n) { return rows(n + '?select=*'); }));
      return t.reduce(function (o, n, i) { o[n] = r[i]; return o; }, { savedAt: new Date().toISOString() });
    }
  };
})();
