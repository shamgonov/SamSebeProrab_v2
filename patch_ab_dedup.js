const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- 1. Проверяем index.html на дубли ---------- */
let html = rd('index.html');
var itemstateCount = (html.match(/js\/systems\/itemstate\.js/g) || []).length;
ck(itemstateCount === 1, 'index.html: itemstate.js подключён ' + itemstateCount + ' раз(а)');

if (itemstateCount > 1) {
  // Убираем дубли, оставляем первое вхождение
  var first = html.indexOf('js/systems/itemstate.js');
  var second = html.indexOf('js/systems/itemstate.js', first + 1);
  if (second !== -1) {
    var lineStart = html.lastIndexOf('\n', second);
    var lineEnd = html.indexOf('\n', second);
    html = html.slice(0, lineStart) + html.slice(lineEnd);
    wr('index.html', html);
    ck(true, 'index.html: дубль itemstate.js удалён');
  }
}

/* ---------- 2. Проверяем hooks.js — возможно дубль регистрации ---------- */
let hooks = rd('js/core/hooks.js');
var onActionCount = (hooks.match(/onAction/g) || []).length;
console.log('ℹ️ hooks.js: onAction упоминается ' + onActionCount + ' раз');

/* ---------- 3. Убираем хардкод "2.7 м" из базового меню рулона ---------- */
let g = rd('js/game.js');

// Находим базовое меню для wallpaper_roll и убираем хардкод
g = g.replace(
  /add\(\{\s*id:\s*"cut",\s*label:\s*"Отрезать полотно 2\.7 м"/,
  'add({ id: "cut", label: "Отрезать полотно (нужен замер)"'
);

wr('js/game.js', g);

/* ---------- 4. Проверяем unroll.js — возможно он тоже добавляет действие ---------- */
let u = rd('js/systems/unroll.js');
if (u.includes('Размотать рулон')) {
  ck(true, 'unroll.js: размотка есть');
} else {
  ck(false, 'unroll.js: размотка не найдена');
}

/* ---------- 5. Добавляем отладку в hooks.js для поиска дубля ---------- */
let h = rd('js/core/hooks.js');
h = h.replace(
  'for (var i = 0; i < this._act.length; i++) { try { var a = this._act[i](o, u); if (a && a.length) r = r.concat(a); } catch (e) { console.error(\'[hook act #\' + i + \']\', e.message, this._act[i].name || \'anon\'); } }',
  'if (this._act.length > 3) console.log(\'[hooks] всего хуков действий:\', this._act.length);\n    for (var i = 0; i < this._act.length; i++) { try { var a = this._act[i](o, u); if (a && a.length) { for (var j = 0; j < a.length; j++) { if (a[j].label && a[j].label.includes("Информация")) console.log(\'[hooks] хук #\' + i + \' добавил: "\' + a[j].label + \'"\'); } r = r.concat(a); } } catch (e) { console.error(\'[hook act #\' + i + \']\', e.message); } }'
);
wr('js/core/hooks.js', h);

/* ---------- проверки ---------- */
['js/game.js', 'js/core/hooks.js', 'js/systems/unroll.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});

const g2 = rd('js/game.js');
ck(!g2.includes('Отрезать полотно 2.7 м'), 'game.js: хардкод 2.7 м убран');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: 1) Наведись на рулон → удерживай E → меню должно быть без дублей. 2) "Отрезать полотно" без "2.7 м". 3) Открой консоль — там будет лог [hooks] если есть дубли.');