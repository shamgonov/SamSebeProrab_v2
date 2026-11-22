const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- 1. dedup: найти ВСЕ файлы, добавляющие "Информация о предмете" ---------- */
function findHookBlock(src, needle) {
  var re = /window\.Hooks\.onAction\(/g, m;
  while ((m = re.exec(src)) !== null) {
    var start = m.index;
    var i = src.indexOf('(', start), depth = 0, j = i, inS = null, inLC = false, inBC = false;
    for (; j < src.length; j++) {
      var c = src[j], n = src[j + 1];
      if (inLC) { if (c === '\n') inLC = false; continue; }
      if (inBC) { if (c === '*' && n === '/') { inBC = false; j++; } continue; }
      if (inS) { if (c === '\\') { j++; continue; } if (c === inS) inS = null; continue; }
      if (c === '/' && n === '/') { inLC = true; j++; continue; }
      if (c === '/' && n === '*') { inBC = true; j++; continue; }
      if (c === "'" || c === '"' || c === '`') { inS = c; continue; }
      if (c === '(') depth++;
      else if (c === ')') { depth--; if (depth === 0) { j++; break; } }
    }
    var end = j;
    var k = end; while (k < src.length && /\s/.test(src[k])) k++;
    if (src[k] === ',') end = k + 1; else if (src[k] === ';') end = k + 1;
    var block = src.slice(start, end);
    if (block.indexOf(needle) !== -1) return { start, end, block };
  }
  return null;
}

var sysDir = path.join('js', 'systems');
var files = fs.readdirSync(sysDir).filter(function (x) { return x.endsWith('.js'); });
var holders = [];
files.forEach(function (fn) {
  var s = rd(path.join(sysDir, fn));
  if (s.includes('Информация о предмете')) holders.push(fn);
});
console.log('ℹ️ Файлы с "Информация о предмете": ' + holders.join(', '));

var removed = 0;
holders.forEach(function (fn) {
  if (fn === 'itemstate.js') return; // этот оставляем
  var p = path.join(sysDir, fn);
  var s = rd(p);
  var b = findHookBlock(s, 'Информация о предмете');
  if (b) { s = s.slice(0, b.start) + s.slice(b.end); wr(p, s); removed++; console.log('✅ убран дубль из ' + fn); }
});
ck(removed > 0 || holders.length <= 1, 'dedup: дубли убраны (' + removed + ')');

/* ---------- 2. tester-menu.js: открытие по T, без видимой кнопки ---------- */
wr('js/systems/tester-menu.js', `
/* js/systems/tester-menu.js — панель тестировщика по клавише T. */
(function () {
"use strict";
var content = document.createElement('div');
content.id = 'tester-content';
content.style.cssText = 'display:none;position:fixed;top:50px;left:10px;width:340px;max-height:75vh;overflow-y:auto;background:rgba(20,27,38,.97);color:#e8edf4;padding:15px;border-radius:10px;z-index:200;font-size:13px;line-height:1.55;border:1px solid rgba(255,176,32,.4);box-shadow:0 16px 44px rgba(0,0,0,.6);';
content.innerHTML =
  '<h3 style="margin:0 0 10px;color:#ffb020;font-size:15px;">🧪 Тестовая панель (T — закрыть)</h3>' +
  '<p style="margin:0 0 10px;">Ты мастер по ремонту. Сделай ремонт в комнате: сними старые обои, подготовь стену, наклей новые.</p>' +
  '<h4 style="margin:14px 0 6px;color:#4fc3f7;">Что попробовать:</h4>' +
  '<ol style="margin:0;padding-left:20px;font-size:12px;">' +
  '<li>Подойди к инструменту → нажми E — взять</li>' +
  '<li>Скребок в правую руку → зажми ЛКМ и води по фиолетовым обоям — они сдираются</li>' +
  '<li>Валик в руку → R (обмакнуть в ведро) → зажми ЛКМ и води по обоям — они мокнут и темнеют</li>' +
  '<li>Веник → зажми ЛКМ и води по полу — мусор сметается в кучу</li>' +
  '<li>Совок → зажми ЛКМ по куче → E по мешку — вытряхнуть</li>' +
  '<li>Мешок в руку → иди к зелёному кубу у двери → E — вынести мусор</li>' +
  '<li>Рулетка в руку → ЛКМ точка А, ЛКМ точка Б на рулоне — замер</li>' +
  '<li>Нож в руку → E по размотанному рулону → отрезать по замеру</li>' +
  '</ol>' +
  '<h4 style="margin:14px 0 6px;color:#4fc3f7;">Прогресс:</h4>' +
  '<div id="tester-progress" style="font-size:11px;color:#93a1b1;">—</div>';
document.body.appendChild(content);

document.addEventListener('keydown', function (e) {
  if (e.code === 'KeyT' && !e.repeat) {
    content.style.display = content.style.display === 'none' ? 'block' : 'none';
  }
});

var kl = document.querySelector('.lock-keys');
if (kl && !kl.querySelector('[data-t]')) {
  var d = document.createElement('div'); d.setAttribute('data-t', '1');
  d.innerHTML = '<kbd>T</kbd><span>тестовая панель (для проверки)</span>'; kl.appendChild(d);
}

setInterval(function () {
  var data = window.GameData; if (!data) return;
  var pr = document.getElementById('tester-progress'); if (!pr) return;
  var t = [];
  if (data.rightHand || data.leftHand) t.push('✓ Инструмент в руке');
  if (data.trashCount > 0) t.push('✓ Мусор собран: ' + data.trashCount);
  if (data.stamina < 100) t.push('✓ Работаешь (стамина ' + Math.round(data.stamina) + ')');
  pr.innerHTML = t.length ? t.join('<br>') : 'Начни: подойди к инструменту и нажми E';
}, 1500);
})();
`);
ck(true, 'tester-menu.js: переписан, открытие по T');

/* ---------- 3. index.html: убрать хад предметов ---------- */
let html = rd('index.html');
if (html.includes('id="tools-panel"')) {
  var st = html.indexOf('<div id="tools-panel"');
  var en = html.indexOf('</div>', st);
  if (st !== -1 && en !== -1) { html = html.slice(0, st) + html.slice(en + 6); ck(true, 'index.html: tools-panel удалён'); }
  else ck(false, 'index.html: tools-panel не вырезан');
} else {
  ck(true, 'index.html: tools-panel уже отсутствует');
}
wr('index.html', html);

/* ---------- проверки ---------- */
['js/systems/tester-menu.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});
const html2 = rd('index.html');
ck(!html2.includes('tools-panel'), 'index.html: хада больше нет');
ck(rd('js/systems/tester-menu.js').includes('KeyT'), 'tester: клавиша T');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: 1) Верхний список предметов исчез. 2) Нажми T — открывается/закрывается тестовая панель. 3) Наведись на валик/рулетку → удерживай E → "Информация о предмете" одна строка.');