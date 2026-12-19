/* Сохраняет открытые объекты из базы в data/places.js. Эту копию карта показывает, пока грузится база
   или если она недоступна. Запускается по расписанию на GitHub и заодно не даёт базе уснуть. */
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, '..', 'data', 'places.js');
const cfg = fs.readFileSync(path.join(__dirname, '..', 'js', 'db.js'), 'utf8');
const URL_ = /var URL_ = '([^']+)'/.exec(cfg)[1], KEY = /var KEY = '([^']+)'/.exec(cfg)[1];
const w = {}; new Function('window', fs.readFileSync(out, 'utf8'))(w);
const pts = v => '[' + v.map(p => `[${p[0]}, ${p[1]}]`).join(', ') + ']';
const ORDER = ['id', 'name', 'type', 'kind', 'x', 'y', 'radius', 'color', 'label', 'region', 'summary', 'description', 'details', 'hooks', 'draft', 'points'];
function fmt(o) {
  const keys = Object.keys(o).sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99 || (a < b ? -1 : 1));
  return '    {\n' + keys.map(k => '      ' + JSON.stringify(k) + ': ' + (k === 'points' ? pts(o[k]) : JSON.stringify(o[k]))).join(',\n') + '\n    }';
}
(async () => {
  const r = await fetch(URL_ + '/rest/v1/objects?select=id,kind,data&hidden=is.false&kind=in.(region,place)&order=sort,id', { headers: { apikey: KEY } });
  if (!r.ok) throw new Error('база ответила ' + r.status + ': ' + await r.text());
  const rows = await r.json(), of = k => rows.filter(x => x.kind === k).map(x => fmt({ id: x.id, ...x.data }));
  if (!of('region').length || !of('place').length) throw new Error('в базе нет регионов или мест, копию не трогаю');
  fs.writeFileSync(out, '// Копия открытых данных карты. Создаётся сама из базы (tools/snapshot.js), руками не править.\n' +
    'window.MAP_DATA = {\n  "image": ' + JSON.stringify(w.MAP_DATA.image) + ',\n  "regions": [\n' + of('region').join(',\n') +
    '\n  ],\n  "places": [\n' + of('place').join(',\n') + '\n  ]\n};\n');
  console.log('объектов:', rows.length);
})().catch(e => { console.error(e.message); process.exit(1); });
