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

  window.ElterionDB = {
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
    objects: function () { return rows('objects?select=id,kind,hidden,data&kind=in.(region,place,party,faction,danger,rumor,quest)&order=sort,id'); },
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
      return rpc('save_object', { p_id: o.id, p_kind: kind, p_hidden: !!o.hidden, p_data: data, p_secret: secret || '', p_notes: notes || {}, p_new: !!isNew });
    },
    remove: async function (id) {
      var gone = await api('/rest/v1/objects?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=representation' } });
      if (!gone || !gone.length) throw new Error('not deleted');
    },
    addPlayer: function (p) { return api('/rest/v1/players', { method: 'POST', body: p }); },
    setCode: async function (id, hash) {
      var r = await api('/rest/v1/players?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: { code_hash: hash }, headers: { Prefer: 'return=representation' } });
      if (!r || !r.length) throw new Error('not changed');
    },
    backup: async function () {
      var t = ['objects', 'players', 'secrets', 'notes'];
      var r = await Promise.all(t.map(function (n) { return rows(n + '?select=*'); }));
      return t.reduce(function (o, n, i) { o[n] = r[i]; return o; }, { savedAt: new Date().toISOString() });
    }
  };
})();
