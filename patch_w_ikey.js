const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

let is = rd('js/systems/itemstate.js');

// Находим и заменяем блок обработки KeyI — ищем по характерной сигнатуре
var oldBlock = /document\.addEventListener\("keydown",[\s\S]*?KeyI[\s\S]*?IS\.card\([\s\S]*?\}\);/;
if (oldBlock.test(is)) {
  is = is.replace(oldBlock, `document.addEventListener("keydown", function (e) {
    if (e.code !== "KeyI" || e.repeat) return;
    var t = window.GameLogic.currentTarget();
    if (!t || !t.obj) { window.GameLogic.showHintText("Наведись на предмет"); return; }
    if (window.IS) window.IS.card(t.obj);
});`);
  ck(true, 'itemstate.js: I заменён на currentTarget');
} else {
  // Запасной вариант: ищем просто упоминание KeyI и добавляем свою обработку в конец
  if (is.includes('KeyI')) {
    is = is.replace(/KeyI/g, 'KeyI_disabled');
    is = is.replace(/\}\)\(\);\s*$/, `
document.addEventListener("keydown", function (e) {
    if (e.code !== "KeyI" || e.repeat) return;
    var t = window.GameLogic.currentTarget();
    if (!t || !t.obj) { window.GameLogic.showHintText("Наведись на предмет"); return; }
    if (window.IS) window.IS.card(t.obj);
});
})();
`);
    ck(true, 'itemstate.js: I заменён (запасной путь)');
  } else {
    ck(false, 'itemstate.js: KeyI не найден');
  }
}

wr('js/systems/itemstate.js', is);

try { execSync('"' + process.execPath + '" --check js/systems/itemstate.js"'); ck(true, 'node --check itemstate.js'); } catch (e) { ck(false, 'itemstate.js'); }

const is2 = rd('js/systems/itemstate.js');
ck(is2.includes('GameLogic.currentTarget()'), 'I использует currentTarget');
ck(!is2.includes('heldToolMeshes.right || R.heldToolMeshes.left'), 'I больше не берёт из руки');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: наведись на предмет → I → карточка. Наведись в пустоту → I → "Наведись на предмет".');