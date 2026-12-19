/* Собирает private/supabase-setup.sql: таблицы + всё, что уже есть на карте, + игроки.
   Сами коды в файл не попадают, только их отпечатки. Запуск: node tools/make-setup-sql.js */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const file = p => path.join(__dirname, '..', p);
const load = p => { const w = {}; new Function('window', fs.readFileSync(file(p), 'utf8'))(w); return w; };
const map = load('data/places.js').MAP_DATA, priv = load('private/notes.js').MAP_PRIVATE;

const rows = [];
const add = kind => o => { const { id, hidden, ...data } = o; rows.push({ id, kind, sort: rows.length + 1, hidden: !!hidden, data }); };
map.regions.forEach(add('region')); map.places.forEach(add('place'));
const players = priv.players.map((p, i) => ({
  id: p.id, name: p.name, sort: i + 1,
  code_hash: crypto.createHash('sha256').update(p.code.replace(/[^A-Z0-9]/g, '')).digest('hex')
}));
const secrets = Object.entries(priv.secrets || {}).filter(x => x[1]).map(([object_id, body]) => ({ object_id, body }));
const notes = Object.entries(priv.notes || {}).flatMap(([player_id, n]) => Object.entries(n).filter(x => x[1]).map(([object_id, body]) => ({ player_id, object_id, body })));
const json = v => { const s = JSON.stringify(v, null, 1); if (s.includes('$seed$')) throw new Error('seed'); return '$seed$' + s + '$seed$::jsonb'; };
const insert = (table, cols, types, list) => list.length ? `insert into public.${table} (${cols.join(', ')})
select ${cols.join(', ')} from jsonb_to_recordset(${json(list)}) as x(${cols.map((c, i) => c + ' ' + types[i]).join(', ')})
on conflict do nothing;\n` : '';

fs.writeFileSync(file('private/supabase-setup.sql'), 'begin;\n\n' + fs.readFileSync(file('db/schema.sql'), 'utf8') + '\n-- Данные\n' +
  insert('objects', ['id', 'kind', 'sort', 'hidden', 'data'], ['text', 'text', 'integer', 'boolean', 'jsonb'], rows) +
  insert('players', ['id', 'name', 'sort', 'code_hash'], ['text', 'text', 'integer', 'text'], players) +
  insert('secrets', ['object_id', 'body'], ['text', 'text'], secrets) +
  insert('notes', ['player_id', 'object_id', 'body'], ['text', 'text', 'text'], notes) +
  `\ncommit;\nnotify pgrst, 'reload schema';\n\nselect (select string_agg(u.email, ', ') from public.masters m join auth.users u on u.id = m.user_id) as "мастер",
  (select count(*) from public.objects) as "объектов", (select count(*) from public.players) as "игроков";\n`);
console.log('объектов', rows.length, 'игроков', players.length, 'секретов', secrets.length, 'заметок', notes.length);
