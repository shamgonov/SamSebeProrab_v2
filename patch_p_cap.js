const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

let c = rd('js/systems/containers.js');

// 1. Для канистры на полу: вылить только если открыта
c = c.replace(
`            out.push({ id: "dumpcan", label: "Вылить " + kn + " на пол (" + (ud.volume || 0).toFixed(1) + " л)", icon: "💧",
                disabled: false, reason: "",`,
`            out.push({ id: "dumpcan", label: "Вылить " + kn + " на пол (" + (ud.volume || 0).toFixed(1) + " л)", icon: "💧",
                disabled: !ud.open, reason: ud.open ? "" : "Крышка закрыта — сначала открой (E по канистре)",`
);

// 2. Для канистры в руке: вылить только если открыта
c = c.replace(
`            out.push({ id: "dumpcanheld", label: "Вылить " + kn + " на пол (" + (hud.volume || 0).toFixed(1) + " л)", icon: "💧",
                disabled: false, reason: "",`,
`            out.push({ id: "dumpcanheld", label: "Вылить " + kn + " на пол (" + (hud.volume || 0).toFixed(1) + " л)", icon: "💧",
                disabled: !hud.open, reason: hud.open ? "" : "Крышка закрыта — сначала открой (F или E по канистре)",`
);

// 3. Перелив в ванночку тоже только если открыта
c = c.replace(
`            out.push({ id: "can2tray", label: "Перелить " + kn + " в ванночку", icon: "🫗",
                disabled: !ud.open, reason: "Канистра закрыта",`,
`            out.push({ id: "can2tray", label: "Перелить " + kn + " в ванночку", icon: "🫗",
                disabled: !ud.open, reason: ud.open ? "" : "Крышка закрыта — сначала открой",`
);

wr('js/systems/containers.js', c);

try { execSync('"' + process.execPath + '" --check js/systems/containers.js"'); ck(true, 'node --check'); } catch (e) { ck(false, 'синтаксис'); }
const c2 = rd('js/systems/containers.js');
ck(c2.includes('!ud.open, reason: ud.open ? "" : "Крышка закрыта'), 'канистра на полу: проверка крышки');
ck(c2.includes('!hud.open, reason: hud.open ? "" : "Крышка закрыта'), 'канистра в руке: проверка крышки');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: канистра в руке, крышка закрыта → удерживай E → "Вылить на пол" серое, подсказка "Крышка закрыта — сначала открой". Нажми F (или E по канистре на полу → "Открыть крышку") → теперь "Вылить" активно.');