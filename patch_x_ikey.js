const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

let is = rd('js/systems/itemstate.js');

// Находим последнюю закрывающую скобку IIFE и вставляем listener перед ней
var lastClose = is.lastIndexOf('})();');
if (lastClose === -1) {
  ck(false, 'itemstate.js: не найдена закрывающая IIFE');
} else {
  var newCode = `
document.addEventListener("keydown", function (e) {
    if (e.code !== "KeyI" || e.repeat) return;
    var t = window.GameLogic.currentTarget();
    if (!t || !t.obj) { window.GameLogic.showHintText("Наведись на предмет"); return; }
    if (window.IS) window.IS.card(t.obj);
});
`;
  is = is.slice(0, lastClose) + newCode + is.slice(lastClose);
  wr('js/systems/itemstate.js', is);
  ck(true, 'itemstate.js: I добавлен перед закрывающей скобкой');
}

try { execSync('"' + process.execPath + '" --check js/systems/itemstate.js"'); ck(true, 'node --check itemstate.js'); } catch (e) { ck(false, 'itemstate.js'); }

const is2 = rd('js/systems/itemstate.js');
ck(is2.includes('GameLogic.currentTarget()'), 'I использует currentTarget');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: наведись на предмет → I → карточка. Наведись в пустоту → I → "Наведись на предмет".');