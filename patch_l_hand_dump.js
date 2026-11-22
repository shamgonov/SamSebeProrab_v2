const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

let c = rd('js/systems/containers.js');

// Добавляем проверку предметов в руке
c = c.replace(
`window.Hooks.onAction(function (o, ud) {
    if (!ud) return [];
    if (ud.type === "glue_can" || ud.type === "primer_can") {
        console.log('[containers] канистра:', ud.type, 'volume:', ud.volume, 'content:', ud.content, 'open:', ud.open, 'cut:', ud.cut);
    }`,
`window.Hooks.onAction(function (o, ud) {
    if (!ud) return [];
    
    // Проверяем предметы в руке
    var heldRight = window.GameRenderer.heldToolMeshes.right;
    var heldLeft = window.GameRenderer.heldToolMeshes.left;
    var heldItems = [heldRight, heldLeft].filter(function(m) { return m && m.userData; });
    
    var out = [];
    
    // Для каждого предмета в руке
    for (var h = 0; h < heldItems.length; h++) {
        var hm = heldItems[h], hud = hm.userData;
        if (hud.type === "glue_can" || hud.type === "primer_can" && (hud.volume || 0) > 0.01) {
            var kk = hud.content || (hud.type === "glue_can" ? "glue" : "primer");
            var kn = { water: "воду", glue: "клей", primer: "грунтовку" }[kk] || "жидкость";
            out.push({ id: "dumpcanheld", label: "Вылить " + kn + " на пол (" + (hud.volume || 0).toFixed(1) + " л)", icon: "💧",
                disabled: false, reason: "",
                duration: Math.max(0.8, (hud.volume || 0) / 0.9), progress: "Слив на пол",
                onTick: function (dt) {
                    var mv = Math.min(0.9 * dt, hud.volume || 0);
                    hud.volume -= mv;
                    var pos = hm.position || window.GameRenderer.camera.position;
                    window.GameRenderer.growSpill(pos.x, pos.z, kk, mv);
                    if (hud.volume <= 0.001) { hud.volume = 0; hud.content = null; }
                    window.GameLogic.renderHeldItems();
                },
                onDone: function () { window.GameLogic.showHintText("Канистра пуста — теперь её можно разрезать ножом"); } });
        }
    }
    
    if (ud.type === "glue_can" || ud.type === "primer_can") {
        console.log('[containers] канистра:', ud.type, 'volume:', ud.volume, 'content:', ud.content, 'open:', ud.open, 'cut:', ud.cut);
    }`
);

// В конце функции onAction добавляем return out
c = c.replace(
`    return out;
});`,
`    // Возвращаем действия для предметов в руке + действия для наведённого объекта
    return out.concat(baseActions);
});`
);

// Но нужно сохранить baseActions
c = c.replace(
`window.Hooks.onAction(function (o, ud) {
    if (!ud) return [];`,
`window.Hooks.onAction(function (o, ud) {
    if (!ud) return [];
    var baseActions = [];`
);

// И в конце оригинальной функции добавляем baseActions = out
c = c.replace(
`    if (isCont(ud)) {
        if (src && src.mesh !== o) out.push(pour(src.mesh.userData, o, 0.8, "Налить в ёмкость из " + (src.mesh.userData.type === "bucket" ? "ведра" : "ванночки")));`,
`    if (isCont(ud)) {
        baseActions = out.slice();
        if (src && src.mesh !== o) out.push(pour(src.mesh.userData, o, 0.8, "Налить в ёмкость из " + (src.mesh.userData.type === "bucket" ? "ведра" : "ванночки")));`
);

wr('js/systems/containers.js', c);

try { execSync('"' + process.execPath + '" --check js/systems/containers.js"'); ck(true, 'node --check'); } catch (e) { ck(false, 'синтаксис'); }
console.log(FAIL ? '\n❌ ОТКАЗ' : '\n🎉 Готово. Ctrl+Shift+R. Возьми канистру в руку — появится "Вылить на пол".');