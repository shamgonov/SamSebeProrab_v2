const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- game.js: действия для предметов в руке ---------- */
let g = rd('js/game.js');

// Находим getContextActions и добавляем цикл по предметам в руке
g = g.replace(
`GL.getContextActions = function (obj, ud) {
    var acts = O.getContextActions.call(this, obj, ud);
    return acts.concat(H.actions(obj, ud));
};`,
`GL.getContextActions = function (obj, ud) {
    var acts = O.getContextActions.call(this, obj, ud);
    acts = acts.concat(H.actions(obj, ud));
    // Действия для предметов в руке
    var heldItems = [R.heldToolMeshes.right, R.heldToolMeshes.left].filter(function(m) { return m && m.userData; });
    for (var h = 0; h < heldItems.length; h++) {
        var hm = heldItems[h];
        var heldActs = H.actions(hm, hm.userData);
        for (var i = 0; i < heldActs.length; i++) acts.push(heldActs[i]);
    }
    return acts;
};`
);

wr('js/game.js', g);

/* ---------- containers.js: убираем дублирование логики для held items ---------- */
let c = rd('js/systems/containers.js');

// Убираем старый код проверки held items из onAction (он дублируется)
c = c.replace(
`    // Проверяем предметы в руке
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
    }`,
`    if (ud.type === "glue_can" || ud.type === "primer_can") {
        console.log('[containers] канистра:', ud.type, 'volume:', ud.volume, 'content:', ud.content, 'open:', ud.open, 'cut:', ud.cut);
    }`
);

// Возвращаем только out, без конкатенации
c = c.replace(
`    // Возвращаем действия для предметов в руке + действия для наведённого объекта
    return out.concat(baseActions);
});`,
`    return out;
});`
);

wr('js/systems/containers.js', c);

try { execSync('"' + process.execPath + '" --check js/game.js"'); ck(true, 'node --check game.js'); } catch (e) { ck(false, 'game.js'); }
try { execSync('"' + process.execPath + '" --check js/systems/containers.js"'); ck(true, 'node --check containers.js'); } catch (e) { ck(false, 'containers.js'); }

const g2 = rd('js/game.js');
ck(g2.includes('heldItems = [R.heldToolMeshes.right'), 'game.js: цикл по предметам в руке');
ck(g2.includes('H.actions(hm, hm.userData)'), 'game.js: вызов хуков для held items');

console.log(FAIL ? '\n❌ ОТКАЗ' : '\n🎉 Готово. Ctrl+Shift+R. Возьми канистру в руку, удерживай E — появится "Вылить на пол".');