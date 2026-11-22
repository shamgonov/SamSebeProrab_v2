const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

let c = rd('js/systems/containers.js');

// Упрощаем: опция слива появляется ВСЕГДА, когда есть жидкость, без проверки open
c = c.replace(
`        if ((ud.volume || 0) > 0.01) {
            var kk = ud.content || (ud.type === "glue_can" ? "glue" : "primer");
            var kn = { water: "воду", glue: "клей", primer: "грунтовку" }[kk] || "жидкость";
            out.push({ id: "dumpcan", label: "Вылить " + kn + " на пол", icon: "💧",
                disabled: !ud.open, reason: "Канистра закрыта — открой крышку",`,
`        if ((ud.volume || 0) > 0.01) {
            var kk = ud.content || (ud.type === "glue_can" ? "glue" : "primer");
            var kn = { water: "воду", glue: "клей", primer: "грунтовку" }[kk] || "жидкость";
            out.push({ id: "dumpcan", label: "Вылить " + kn + " на пол (" + (ud.volume || 0).toFixed(1) + " л)", icon: "💧",
                disabled: false, reason: "",`
);

// Добавляем отладку: выводим в консоль, что видит хук
c = c.replace(
`window.Hooks.onAction(function (o, ud) {
    if (!ud) return [];`,
`window.Hooks.onAction(function (o, ud) {
    if (!ud) return [];
    if (ud.type === "glue_can" || ud.type === "primer_can") {
        console.log('[containers] канистра:', ud.type, 'volume:', ud.volume, 'content:', ud.content, 'open:', ud.open, 'cut:', ud.cut);
    }`
);

wr('js/systems/containers.js', c);

try { execSync('"' + process.execPath + '" --check js/systems/containers.js"'); ck(true, 'node --check'); } catch (e) { ck(false, 'синтаксис'); }
console.log(FAIL ? '\n❌ ОТКАЗ' : '\n🎉 Готово. Ctrl+Shift+R. Открой консоль (F12), наведись на канистру — увидишь лог.');