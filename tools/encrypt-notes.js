/* Шифрует заметки игроков перед выкладкой на сайт.
   Запуск из папки карты: node tools/encrypt-notes.js
   Читает private/notes.js, пишет data/notes.enc.js (его можно выкладывать)
   private/codes.txt (коды и ссылки игроков) и private/master-code.txt (код мастера).
   Папку private выкладывать нельзя. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');

const SITE = 'https://dev-lostdir.github.io/elterion-map/';
const ROOT = path.join(__dirname, '..');
const file = p => path.join(ROOT, p);
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // без похожих друг на друга знаков
const ITERATIONS = 100000, BLOCK = 4096;

function load(p) {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(file(p), 'utf8'), box);
  return box.window;
}
const priv = JSON.parse(JSON.stringify(load('private/notes.js').MAP_PRIVATE));
const map = load('data/places.js').MAP_DATA;
const open = map.regions.concat(map.places).filter(o => o.secret);
if (open.length) {
  console.error('Стоп: в data/places.js есть поле secret (' + open.map(o => o.name).join(', ') + '). Этот файл видят все, перенеси секреты в private/notes.js.');
  process.exit(1);
}
const names = new Map(map.regions.concat(map.places).map(o => [o.id, o.name]));

// Новым игрокам выдаём случайный код. Существующие коды не меняются.
let added = 0;
function newCode(length) {
  added++;
  return Array.from({ length }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('').replace(/(.{4})(?=.)/g, '$1-');
}
priv.master = priv.master || {};
if (!priv.master.code) priv.master.code = newCode(20);
for (const p of priv.players) {
  if (!p.code) p.code = newCode(16);
}
if (added) fs.writeFileSync(file('private/notes.js'), 'window.MAP_PRIVATE = ' + JSON.stringify(priv, null, 2) + ';\n');

const salt = crypto.randomBytes(16);
function filled(texts, whose) {
  const notes = {};
  for (const [id, text] of Object.entries(texts || {})) {
    if (!String(text).trim()) continue;
    if (!names.has(id)) console.warn('! ' + whose + ': места с кодом «' + id + '» на карте нет');
    notes[id] = text;
  }
  console.log(whose + ': ' + Object.keys(notes).length);
  return notes;
}
const players = priv.players.map(p => ({ name: p.name, notes: filled(priv.notes[p.id], 'Заметки для ' + p.name) }));
const contents = players.map((p, i) => ({ code: priv.players[i].code, body: p }));
// В сундучке мастера лежит всё сразу: секреты и заметки каждого игрока.
contents.push({ code: priv.master.code, body: { master: true, players, secrets: filled(priv.secrets, 'Секреты мастера') } });

// Все сундучки дополняем пробелами до одного размера: снаружи не видно, где чей и сколько в нём текста.
const bodies = contents.map(x => Buffer.from(JSON.stringify(x.body), 'utf8'));
const size = Math.ceil((Math.max(...bodies.map(b => b.length)) + 1) / BLOCK) * BLOCK;
const boxes = contents.map((x, i) => {
  const body = Buffer.concat([bodies[i], Buffer.alloc(size - bodies[i].length, ' ')]);
  const key = crypto.pbkdf2Sync(x.code.replace(/-/g, ''), salt, ITERATIONS, 32, 'sha256');
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(body), c.final(), c.getAuthTag()]);
  return { iv: iv.toString('base64'), data: data.toString('base64') };
});
for (let i = boxes.length - 1; i > 0; i--) { // порядок не должен выдавать, где чьи заметки
  const j = crypto.randomInt(i + 1);
  [boxes[i], boxes[j]] = [boxes[j], boxes[i]];
}
fs.writeFileSync(file('data/notes.enc.js'),
  '// Зашифрованные заметки игроков. Создаётся программой tools/encrypt-notes.js, руками не править.\n' +
  'window.MAP_NOTES_ENC = ' + JSON.stringify({ salt: salt.toString('base64'), iterations: ITERATIONS, boxes }, null, 1) + ';\n');

fs.writeFileSync(file('private/codes.txt'), '\uFEFF' +
  'Коды игроков. Каждому отправь только его код или ссылку, лично.\r\n\r\n' +
  priv.players.map(p => 'Заметки для ' + p.name + '\r\n  Код:    ' + p.code + '\r\n  Ссылка: ' + SITE + '#code=' + p.code + '\r\n').join('\r\n'));
fs.writeFileSync(file('private/master-code.txt'), '\uFEFF' +
  'Код мастера. Открывает все секреты и заметки всех игроков. Никому не отправляй.\r\n\r\n' +
  '  Код:    ' + priv.master.code + '\r\n  Ссылка: ' + SITE + '#code=' + priv.master.code + '\r\n');
