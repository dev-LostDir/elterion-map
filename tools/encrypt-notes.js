/* Шифрует заметки игроков перед выкладкой на сайт.
   Запуск из папки карты: node tools/encrypt-notes.js
   Читает private/notes.js, пишет data/notes.enc.js (его можно выкладывать)
   и private/codes.txt (список кодов и личных ссылок, выкладывать нельзя). */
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
for (const p of priv.players) {
  if (p.code) continue;
  p.code = Array.from({ length: 16 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('').replace(/(.{4})(?=.)/g, '$1-');
  added++;
}
if (added) fs.writeFileSync(file('private/notes.js'), 'window.MAP_PRIVATE = ' + JSON.stringify(priv, null, 2) + ';\n');

const salt = crypto.randomBytes(16);
const boxes = priv.players.map(p => {
  const notes = {};
  for (const [id, text] of Object.entries(priv.notes[p.id] || {})) {
    if (!String(text).trim()) continue;
    if (!names.has(id)) console.warn('! Заметка для ' + p.name + ': места с кодом «' + id + '» на карте нет');
    notes[id] = text;
  }
  // Секреты мастера (priv.secrets) сюда намеренно не входят.
  // Дополняем пробелами до ровного размера, чтобы снаружи не был виден точный объём текста.
  let body = Buffer.from(JSON.stringify({ name: p.name, notes }), 'utf8');
  body = Buffer.concat([body, Buffer.alloc(BLOCK - body.length % BLOCK, ' ')]);
  const key = crypto.pbkdf2Sync(p.code.replace(/-/g, ''), salt, ITERATIONS, 32, 'sha256');
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(body), c.final(), c.getAuthTag()]);
  console.log('Заметки для ' + p.name + ': ' + Object.keys(notes).length);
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
