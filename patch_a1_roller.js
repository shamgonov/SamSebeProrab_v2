const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const G = path.join(__dirname, 'js', 'game.js');
const P = path.join(__dirname, 'PROJECT_CONTEXT.md');
let fail = false;

function read(f) { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); }
function write(f, s) { fs.writeFileSync(f, '\uFEFF' + s, 'utf8'); }
function check(ok, msg) { console.log((ok ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + msg); if (!ok) fail = true; }

let g = read(G);

if (g.includes('chargeRollerFromBucket')) {
    console.log('ℹ️ A.1 уже применён — пропускаю правки, только проверка.');
} else {
    // 1. R в setupInput
    g = g.replace(
        "case 'KeyQ': self.dropFromHands(); break;",
        "case 'KeyQ': self.dropFromHands(); break;\n                case 'KeyR': self.quickChargeRoller(); break;"
    );

    // 2. E по ведру на полу с валиком в правой руке — ДО ветки взятия предмета
    g = g.replace(
        'if (!userData.isHeld && userData.toolName) {',
        "if (userData.type === 'bucket' && !userData.isHeld && data.handWith('roller') === 'right') {\n             this.chargeRollerFromBucket(obj);\n             return;\n         }\n         if (!userData.isHeld && userData.toolName) {"
    );

    // 3. Подсказка для ведра в buildHint
    g = g.replace(
        'if (userData.name) return "E: " + userData.name;',
        "if (userData.type === 'bucket' && !userData.isHeld) {\n             if (data.handWith('roller') === 'right') {\n                 if (!userData.content || !(userData.volumeUsed > 0)) return \"Ведро пусто — наполни у умывальника\";\n                 var bn = { water: 'водой', primer: 'грунтовкой', glue: 'клеем' };\n                 return \"E — зарядить валик \" + (bn[userData.content] || userData.content);\n             }\n             return \"E — взять ведро\";\n         }\n         if (userData.name) return \"E: \" + userData.name;"
    );

    // 4. Методы зарядки — внутрь объекта, перед showHintText
    const methods = [
        "     // === A.1: ЗАРЯДКА ВАЛИКА ИЗ ВЕДРА ===",
        "     chargeRollerFromBucket: function (bucketMesh) {",
        "         var data = window.GameData;",
        "         if (data.handWith('roller') !== 'right') { this.showHintText(\"Валик должен быть в правой руке\"); return; }",
        "         var bud = bucketMesh.userData;",
        "         if (!bud.content || !(bud.volumeUsed > 0)) { this.showHintText(\"Ведро пусто — наполни у умывальника или залей канистру\"); return; }",
        "         var roller = window.GameRenderer.heldToolMeshes.right;",
        "         if (!roller) { this.showHintText(\"Валик не найден в руке\"); return; }",
        "         var kind = bud.content;",
        "         bud.volumeUsed = Math.max(0, bud.volumeUsed - 1);",
        "         if (bud.volumeUsed <= 0) bud.content = null;",
        "         data.rollerState = kind;",
        "         this.updateRollerVisual(roller, kind);",
        "         var names = { water: 'водой', primer: 'грунтовкой', glue: 'клеем' };",
        "         this.showHintText(\"Валик заряжен \" + (names[kind] || kind));",
        "         data.addHistory(\"Валик заряжен: \" + kind + \". В ведре осталось \" + bud.volumeUsed + \" л\");",
        "         this.renderHeldItems();",
        "     },",
        "     updateRollerVisual: function (roller, state) {",
        "         var colors = { water: 0x3498db, primer: 0xcccccc, glue: 0xf5d76e };",
        "         var color = colors[state] || 0x8d8d8d;",
        "         roller.traverse(function (n) {",
        "             if (n.isMesh && n.geometry && n.geometry.type === 'CylinderGeometry' &&",
        "                 n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) {",
        "                 n.material.color.setHex(color);",
        "             }",
        "         });",
        "     },",
        "     quickChargeRoller: function () {",
        "         var data = window.GameData;",
        "         if (data.handWith('roller') !== 'right') { this.showHintText(\"R: валик должен быть в правой руке\"); return; }",
        "         var bucketSide = data.handWith('bucket');",
        "         if (!bucketSide) { this.showHintText(\"R: ведро в левой руке, или наведись на ведро на полу и нажми E\"); return; }",
        "         var bucket = window.GameRenderer.heldToolMeshes[bucketSide];",
        "         if (!bucket) { this.showHintText(\"R: ведро не найдено в руке\"); return; }",
        "         this.chargeRollerFromBucket(bucket);",
        "     },",
        "     "
    ].join('\n');
    g = g.replace('showHintText: function (text) {', methods + 'showHintText: function (text) {');

    // 5. HUD: состояние валика в label()
    g = g.replace(
        "return (icon ? icon + ' ' : '') + titles;",
        "if (name === 'roller' && data.rollerState) {\n                 var rs = { water: 'вода', primer: 'грунтовка', glue: 'клей' }[data.rollerState] || data.rollerState;\n                 titles += ' [' + rs + ']';\n             }\n             return (icon ? icon + ' ' : '') + titles;"
    );

    // 6. HUD: литры и содержимое ведра в руке
    g = g.replace(
        'window.GameRenderer.showHeldItem(text);',
        "var bucketSide = data.handWith('bucket');\n         if (bucketSide) {\n             var bm = window.GameRenderer.heldToolMeshes[bucketSide];\n             if (bm && bm.userData) {\n                 var cn = { water: 'вода', primer: 'грунтовка', glue: 'клей' }[bm.userData.content] || 'пусто';\n                 text += '\\n🪣 Ведро: ' + (bm.userData.volumeUsed || 0) + '/' + (bm.userData.volume || 10) + ' л (' + cn + ')';\n             }\n         }\n         window.GameRenderer.showHeldItem(text);"
    );

    write(G, g);
}

// === САМОПРОВЕРКА ===
const g2 = read(G);
check((g2.match(/chargeRollerFromBucket: function/g) || []).length === 1, 'game.js: метод зарядки ровно один');
check((g2.match(/quickChargeRoller: function/g) || []).length === 1, 'game.js: метод R ровно один');
check(g2.includes("case 'KeyR': self.quickChargeRoller(); break;"), 'game.js: клавиша R подключена');
check(g2.includes("userData.type === 'bucket' && !userData.isHeld && data.handWith('roller') === 'right'"), 'game.js: E по ведру заряжает валик');
check(g2.includes('E — зарядить валик'), 'game.js: подсказка зарядки');
check(g2.includes("titles += ' [' + rs + ']'"), 'game.js: HUD показывает заряд валика');
check(g2.includes('🪣 Ведро:'), 'game.js: HUD показывает литры ведра');
try {
    execSync('"' + process.execPath + '" --check "' + G + '"');
    check(true, 'node --check js/game.js');
} catch (e) {
    check(false, 'node --check js/game.js — СИНТАКСИС СЛОМАН, пришли вывод');
}

// === PROJECT_CONTEXT.md (защита от рассинхрона версий) ===
if (fs.existsSync(P)) {
    let p = read(P);
    let changed = false;
    const a = '- [ ] Зарядка валика из ведра (вода/грунт/клей) — rollerState никем не выставляется';
    const b = '- [ ] R — быстрая зарядка из ведра в левой руке';
    if (p.includes(a)) { p = p.replace(a, '- [x] Зарядка валика из ведра (вода/грунт/клей) — E по ведру на полу, 1 л на заряд'); changed = true; }
    if (p.includes(b)) { p = p.replace(b, '- [x] R — быстрая зарядка из ведра в левой руке'); changed = true; }
    if (!p.includes('A.1: зарядка валика')) {
        p = p.replace('## История изменений\n', '## История изменений\n### 2026-11-22 (A.1)\n- ✅ A.1: зарядка валика из ведра (E по ведру / R из левой руки), расход 1 л, цвет валика и HUD-индикатор заряда, литры ведра в HUD\n');
        changed = true;
    }
    if (changed) write(P, p);
    check(read(P).includes('A.1: зарядка валика'), 'PROJECT_CONTEXT.md обновлён');
} else {
    console.log('⚠️ PROJECT_CONTEXT.md не найден — пропустил (не критично).');
}

console.log(fail ? '\n❌ ЕСТЬ ОТКАЗЫ — пришли мне вывод целиком.' : '\n🎉 A.1 готово. Ctrl+Shift+R в браузере.');
console.log('Тест: валик в правую (E) → ведро в левую (E) → набери воду у умывальника (E по крану) → R → валик посинел, в HUD [вода] → E по обоям = размачивание.');
console.log('Клей: канистра → E по ведру (перелив) → R → валик пожелтел → кусок на полу, F-переворот пока нет, клей по стене работает.');