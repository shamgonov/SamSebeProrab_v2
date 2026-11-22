const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');
function sub(s, a, b, label) { if (s.indexOf(a) === -1) { ck(false, 'якорь: ' + label); return s; } return s.split(a).join(b); }

/* ---------- containers.js ---------- */
let c = rd('js/systems/containers.js');
c = sub(c, 'function neckWorld(o, ud) {',
`function isLying(o) { var up = new THREE.Vector3(0, 1, 0).applyQuaternion(o.quaternion); return Math.abs(up.y) < 0.6; }
function neckWorld(o, ud) {`, 'isLying');
c = sub(c,
`        var open = isCan ? !!ud.open : true;
        var lying = ud.upright === false;
        if (!open || !lying) continue;`,
`        var open = isCan ? !!ud.open : true;
        var lying = isLying(o);
        if (!open || !lying) continue;`, 'определение положения');
c = sub(c,
`    for (var j = 0; j < list.length; j++) {
        var u2 = list[j].userData;
        if (!u2) continue;
        var v2 = u2.type === "glue_can" || u2.type === "primer_can" ? (u2.volume || 0) : (u2.volumeUsed || 0);
        var lying2 = u2.upright === false;
        if (v2 <= 0.001 || !lying2 || (u2.type !== "bucket" && !u2.open)) u2._pouring = false;
    }`,
`    for (var j = 0; j < list.length; j++) {
        var o2 = list[j], u2 = o2.userData;
        if (!u2) continue;
        var v2 = u2.type === "glue_can" || u2.type === "primer_can" ? (u2.volume || 0) : (u2.volumeUsed || 0);
        if (v2 <= 0.001 || !isLying(o2) || (u2.type !== "bucket" && !u2.open)) u2._pouring = false;
    }`, 'сброс флага');
c = sub(c,
`    if (isCan && !ud.cut) {
        if (src && src.mesh !== o) out.push(pour(src.mesh.userData, o, 0.7, "Налить в канистру из " + (src.mesh.userData.type === "bucket" ? "ведра" : "ванночки")));`,
`    if (isCan && !ud.cut) {
        if (src && src.mesh !== o) out.push(pour(src.mesh.userData, o, 0.7, "Налить в канистру из " + (src.mesh.userData.type === "bucket" ? "ведра" : "ванночки")));
        if ((ud.volume || 0) > 0.01) {
            var kk = ud.content || (ud.type === "glue_can" ? "glue" : "primer");
            var kn = { water: "воду", glue: "клей", primer: "грунтовку" }[kk] || "жидкость";
            out.push({ id: "dumpcan", label: "Вылить " + kn + " на пол", icon: "💧",
                disabled: !ud.open, reason: "Канистра закрыта — открой крышку",
                duration: Math.max(0.8, (ud.volume || 0) / 0.9), progress: "Слив на пол",
                onTick: function (dt) {
                    var mv = Math.min(0.9 * dt, ud.volume || 0);
                    ud.volume -= mv;
                    R.growSpill(o.position.x, o.position.z, kk, mv);
                    if (ud.volume <= 0.001) { ud.volume = 0; ud.content = null; }
                    GL.renderHeldItems();
                },
                onDone: function () { GL.showHintText("Канистра пуста — теперь её можно разрезать ножом"); } });
            var tr = held("tray");
            if (tr) out.push({ id: "can2tray", label: "Перелить " + kn + " в ванночку", icon: "🫗",
                disabled: !ud.open, reason: "Канистра закрыта",
                duration: 2.0, progress: "Перелив в ванночку",
                onTick: function (dt) {
                    var tu = tr.mesh.userData, room = (tu.capacity || 2) - (tu.fill || 0);
                    var mv = Math.min(0.8 * dt, ud.volume || 0, room);
                    if (mv <= 0) return;
                    ud.volume -= mv; tu.fill = (tu.fill || 0) + mv; tu.liquidType = kk;
                    if (ud.volume <= 0.001) { ud.volume = 0; ud.content = null; }
                    R.updateTrayVisual(tr.mesh); GL.renderHeldItems();
                },
                onDone: function () { GL.showHintText("Перелито в ванночку"); } });
        }`, 'слив канистры');
wr('js/systems/containers.js', c);

/* ---------- visuals.js: палитра жидкостей ---------- */
let v = rd('js/systems/visuals.js');
v = sub(v,
'var LIQ = { water: 0x3d7ea6, glue: 0xd9a441, primer: 0xa9c6d6 };',
`var LIQ = { water: 0xd6ecf7, glue: 0xe3bb45, primer: 0xf3f5f7 };
var ALPHA = { water: 0.30, glue: 0.86, primer: 0.72 };
function alpha(k, dirty) { var a = ALPHA[k] === undefined ? 0.7 : ALPHA[k]; return dirty ? Math.min(0.92, a + 0.2) : a; }`, 'палитра');
v = sub(v, 'ud._liq.material.color.copy(col(ud.content, ud.dirty));',
'ud._liq.material.color.copy(col(ud.content, ud.dirty));\n    ud._liq.material.opacity = alpha(ud.content, ud.dirty);', 'прозрачность воды в ведре');
wr('js/systems/visuals.js', v);

/* ---------- renderer.js: цвет луж и капель ---------- */
let r = rd('js/render/renderer.js');
r = sub(r, 'var colors = { glue: "#d4a017", primer: "#9fc9e8", water: "#5f93b8" };',
'var colors = { glue: "#e0b93f", primer: "#f4f6f8", water: "#cfe6f2" };', 'цвет лужи');
r = sub(r, 'd.material.opacity = Math.max(0.12, Math.min(0.86, 0.3 + v * 0.7));',
`var lim = d.userData.spillLiquid === "water" ? 0.40 : (d.userData.spillLiquid === "primer" ? 0.78 : 0.86);
        d.material.opacity = Math.max(0.08, Math.min(lim, 0.14 + v * 0.8));`, 'прозрачность лужи');
r = sub(r, "var pal = { water: [0.36, 0.68, 0.95], primer: [0.85, 0.85, 0.86], glue: [0.96, 0.82, 0.35],",
"var pal = { water: [0.80, 0.91, 0.97], primer: [0.96, 0.97, 0.98], glue: [0.90, 0.74, 0.28],", 'цвет капель');
wr('js/render/renderer.js', r);

/* ---------- tracks.js: следы ---------- */
let t = rd('js/systems/tracks.js');
t = sub(t, 'var COL = { water: "#4a7fa5", glue: "#c3922f", primer: "#9db9c9" };',
'var COL = { water: "#c3dcec", glue: "#c99a2e", primer: "#eef1f4" };\nvar OPA = { water: 0.34, glue: 0.78, primer: 0.66 };', 'цвет следов');
t = sub(t, 't.material.opacity = Math.max(0, Math.min(0.75, t.userData._volume / 0.028 * 0.75));',
't.material.opacity = Math.max(0, Math.min(OPA[t.userData.spillLiquid] || 0.7, t.userData._volume / 0.028 * (OPA[t.userData.spillLiquid] || 0.7)));', 'прозрачность следов');
wr('js/systems/tracks.js', t);

/* ---------- контекст ---------- */
let cp = fs.existsSync('PROJECT_CONTEXT.md') ? 'PROJECT_CONTEXT.md' : (fs.existsSync('docs/PROJECT_CONTEXT.md') ? 'docs/PROJECT_CONTEXT.md' : null);
if (cp) {
  let p = rd(cp);
  if (!p.includes('J: слив и палитра')) {
    const e = `### 2026-11-22 (J: слив канистры и палитра жидкостей)
- ✅ Положение тары определяется по кватерниону, а не по флагу upright — канистра лёжа течёт сразу
- ✅ Меню канистры: «Вылить грунтовку/клей/воду на пол», «Перелить в ванночку»
- ✅ Палитра: вода почти прозрачная, грунтовка белая полупрозрачная, клей янтарный
- ✅ Прозрачность луж, следов и капель зависит от состава
`;
    p = /#+\s*История изменений/.test(p) ? p.replace(/(#+\s*История изменений\s*\n)/, '$1' + e) : p + '\n\n## История изменений\n' + e;
    wr(cp, p);
  }
}
['js/systems/containers.js', 'js/systems/visuals.js', 'js/render/renderer.js', 'js/systems/tracks.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});
const c2 = rd('js/systems/containers.js');
ck(c2.includes('function isLying'), 'положение по кватерниону');
ck(c2.includes('dumpcan'), 'слив на пол');
ck(c2.includes('can2tray'), 'перелив в ванночку');
ck(rd('js/systems/visuals.js').includes('ALPHA'), 'палитра жидкостей');
console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: канистра грунтовки лежит (как spawned) → удерживай E → «Открыть крышку» → белая лужа течёт сама, stops на половине. Или «Вылить грунтовку на пол» → пусто → с ножом «Разрезать канистру» → ванночка 2.5 л. Вода в ведре почти прозрачная, грунтовка белая.');