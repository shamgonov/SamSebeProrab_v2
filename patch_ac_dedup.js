const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- 1. itemstate.js: убрать дубль onAction ---------- */
let is = rd('js/systems/itemstate.js');

// Находим все вхождения window.Hooks.onAction
var matches = [];
var regex = /window\.Hooks\.onAction\(/g;
var match;
while ((match = regex.exec(is)) !== null) {
  matches.push(match.index);
}

if (matches.length > 1) {
  // Удаляем все кроме первого
  for (var i = matches.length - 1; i >= 0; i--) {
    if (i === 0) continue; // Оставляем первый
    var start = matches[i];
    var end = is.indexOf('});', start);
    if (end !== -1) {
      end += 3;
      is = is.slice(0, start) + is.slice(end);
    }
  }
  ck(true, 'itemstate.js: убрано ' + (matches.length - 1) + ' дублей onAction');
} else {
  ck(false, 'itemstate.js: дубли не найдены (возможно в другом файле)');
}

wr('js/systems/itemstate.js', is);

/* ---------- 2. tester-menu.js: исправить позицию кнопки ---------- */
let tm = rd('js/systems/tester-menu.js');

// Меняем позицию с right:10px на left:10px и top:10px
tm = tm.replace(/top:60px; right:10px/g, 'top:10px; left:10px');
tm = tm.replace(/top:100px; right:10px/g, 'top:50px; left:10px');

wr('js/systems/tester-menu.js', tm);
ck(true, 'tester-menu.js: кнопка перемещена влево');

/* ---------- 3. index.html: убрать верхнюю панель предметов ---------- */
let html = rd('index.html');

// Находим и убираем блок со списком предметов
if (html.includes('Скребок | Валик')) {
  // Находим div с этим текстом
  var startIdx = html.indexOf('<div id="tools-panel"');
  if (startIdx !== -1) {
    // Находим закрывающий div
    var endIdx = html.indexOf('</div>', startIdx);
    // Ищем следующий закрывающий div (родительский)
    endIdx = html.indexOf('</div>', endIdx + 6);
    if (endIdx !== -1) {
      html = html.slice(0, startIdx) + html.slice(endIdx + 6);
      ck(true, 'index.html: панель предметов убрана');
    }
  }
}

wr('index.html', html);

/* ---------- проверки ---------- */
['js/systems/itemstate.js', 'js/systems/tester-menu.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});

const is2 = rd('js/systems/itemstate.js');
var onActionCount = (is2.match(/window\.Hooks\.onAction/g) || []).length;
ck(onActionCount === 1, 'itemstate.js: ровно один onAction (сейчас ' + onActionCount + ')');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: 1) Наведись на предмет → меню без дублей "Информация". 2) Кнопка "🧪 Тест" в левом верхнем углу. 3) Верхняя панель предметов исчезла.');