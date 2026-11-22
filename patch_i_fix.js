const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---- renderer.js: ведро-ёмкость, кламп пола, фильтр частиц ---- */
let r = rd('js/render/renderer.js');

// 1. Ведро: сплошной цилиндр → открытая ёмкость (стенки + дно), чтобы воду было видно
if (!r.includes('openEnded: true')) {
  r = r.replace(
    'var bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 12), new THREE.MeshLambertMaterial({ color: 0x9a9a9a }));',
    'var bucket = new THREE.Group();\n         var bWall = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 20, 1, true), new THREE.MeshLambertMaterial({ color: 0x9a9a9a, side: THREE.DoubleSide }));\n         bucket.add(bWall);\n         var bBot = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), new THREE.MeshLambertMaterial({ color: 0x808080, side: THREE.DoubleSide }));\n         bBot.rotation.x = -Math.PI / 2; bBot.position.y = -0.145; bucket.add(bBot);'
  );
}

// 2. Жёсткий кламп пола для всех физических предметов (ванночка не проваливается)
if (!r.includes('/* floor-clamp */')) {
  r = r.replace(
    'if (tool.position.y <= support.y + restY) {\n                tool.position.y = support.y + restY;\n                if (vel.y < 0) vel.y = 0;\n            }',
    'if (tool.position.y <= support.y + restY) {\n                tool.position.y = support.y + restY;\n                if (vel.y < 0) vel.y = 0;\n            }\n            /* floor-clamp */ if (tool.position.y < restY) { tool.position.y = restY; if (vel.y < 0) vel.y = 0; }'
  );
}

// 3. Фильтр частиц: не спавнить в центре/вне комнаты, чистить улетевшие
if (!r.includes('/* fx-bounds */')) {
  r = r.replace(
    'spawnStrokeFX: function (point, normal, kind, amount) {\n        this.initStrokeFX();',
    'spawnStrokeFX: function (point, normal, kind, amount) {\n        /* fx-bounds */ if (!point || !isFinite(point.x) || Math.abs(point.x) > 2.6 || Math.abs(point.z) > 2.1 || point.y < 0.02 || point.y > 2.9) return;\n        this.initStrokeFX();'
  );
  r = r.replace(
    'if (pos[i * 3 + 1] < 0.012) { pos[i * 3 + 1] = 0.012; p.vy = 0; p.vx *= 0.7; p.vz *= 0.7; }',
    'if (pos[i * 3 + 1] < 0.012) { pos[i * 3 + 1] = 0.012; p.vy = 0; p.vx *= 0.7; p.vz *= 0.7; }\n            if (Math.abs(pos[i * 3]) > 2.7 || Math.abs(pos[i * 3 + 2]) > 2.2 || pos[i * 3 + 1] > 3.1) { p.life = 0; pos[i * 3 + 1] = -100; }'
  );
}
wr('js/render/renderer.js', r);

/* ---- visuals.js: уровень воды в ведре (виден сверху в открытой ёмкости) ---- */
let v = rd('js/systems/visuals.js');
v = v.replace(
  'var m = new THREE.Mesh(new THREE.CylinderGeometry(0.139, 0.121, 1, 16),\n            new THREE.MeshLambertMaterial({ color: 0x3d7ea6, transparent: true, opacity: 0.92 }));',
  'var m = new THREE.Mesh(new THREE.CylinderGeometry(0.139, 0.121, 1, 20),\n            new THREE.MeshLambertMaterial({ color: 0x4a90c2, transparent: true, opacity: 0.95 }));'
);
v = v.replace('var h = f * 0.272;', 'var h = Math.max(0.008, f * 0.272);');
wr('js/systems/visuals.js', v);

/* ---- containers.js: налив воды из крана в ванночку/ведро + не спавнить FX в центре ---- */
let c = rd('js/systems/containers.js');
if (!c.includes('filltray')) {
  c = c.replace(
    'if (ud.type === "sink" && (D.handWith("glue_can") || D.handWith("primer_can"))) {',
    `if (ud.type === "sink") {
        var ts = D.handWith("tray"), bs = D.handWith("bucket");
        var tapOn = !!(R.tapValve && R.tapValve.userData.open);
        if (ts) { var tm = R.heldToolMeshes[ts], tu = tm.userData;
            out.push({ id: "filltray", label: "Налить воду в ванночку", icon: "🚰",
                disabled: !tapOn || (tu.fill || 0) >= (tu.capacity || 2) - 0.01 || (tu.liquidType && tu.liquidType !== "water" && (tu.fill || 0) > 0.01),
                reason: !tapOn ? "Кран закрыт — открой кран" : "Ванночка полна или в ней другой состав",
                duration: 2.2, progress: "Наполнение ванночки",
                onTick: function (dt) { tu.fill = Math.min(tu.capacity || 2, (tu.fill || 0) + 0.9 * dt); tu.liquidType = "water"; R.updateTrayVisual(tm); GL.renderHeldItems(); },
                onDone: function () { GL.showHintText("Ванночка: " + (tu.fill || 0).toFixed(2) + " л воды"); } });
        }
        if (bs) { var bm = R.heldToolMeshes[bs], bu = bm.userData;
            out.push({ id: "fillbucket2", label: "Налить воду в ведро", icon: "🚰",
                disabled: !tapOn || (bu.volumeUsed || 0) >= (bu.volume || 10) - 0.01 || (bu.content && bu.content !== "water" && (bu.volumeUsed || 0) > 0.01),
                reason: !tapOn ? "Кран закрыт — открой кран" : "Ведро полно или в нём другой состав",
                duration: 4.0, progress: "Наполнение ведра",
                onTick: function (dt) { bu.volumeUsed = Math.min(bu.volume || 10, (bu.volumeUsed || 0) + 1.2 * dt); bu.content = "water"; GL.renderHeldItems(); },
                onDone: function () { GL.showHintText("Ведро: " + (bu.volumeUsed || 0).toFixed(1) + " л воды"); } });
        }
    }
    if (ud.type === "sink" && (D.handWith("glue_can") || D.handWith("primer_can"))) {`
  );
}
// FX вытекания: только если точка валидна (не в центре)
c = c.replace(
  'if (Math.random() < 0.5) R.spawnStrokeFX(nk, new THREE.Vector3(0, -1, 0), k === "water" ? "water" : "glue", 2);',
  'if (Math.random() < 0.5 && Math.abs(nk.x) < 2.5 && Math.abs(nk.z) < 2.0 && nk.y > 0.02) R.spawnStrokeFX(nk, new THREE.Vector3(0, -1, 0), k === "water" ? "water" : "glue", 2);'
);
wr('js/systems/containers.js', c);

/* ---- hands.js: не спавнить FX при стоянии на месте (только при движении) ---- */
let h = rd('js/systems/hands.js');
// (FX спавнится в game.js updateStroke; фильтр в renderer уже ловит центр — доп. страховка не нужна)
wr('js/systems/hands.js', h);

/* ---- проверки ---- */
['js/render/renderer.js', 'js/systems/visuals.js', 'js/systems/containers.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f + ' — СИНТАКСИС'); }
});
const r2 = rd('js/render/renderer.js'), c2 = rd('js/systems/containers.js');
ck(r2.includes('openEnded: true') || r2.includes('CylinderGeometry(0.16, 0.13, 0.3, 20, 1, true)'), 'ведро: открытая ёмкость');
ck(r2.includes('/* floor-clamp */'), 'ванночка: кламп пола');
ck(r2.includes('/* fx-bounds */'), 'частицы: фильтр центра');
ck(c2.includes('filltray'), 'кран: налив в ванночку');
console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: ванночку брось (Q) — лежит на полу, не проваливается. Ведро с водой — сверху видна синяя вода. Кран открой, ванночку в руку, наведись на кран — «Налить воду в ванночку». Пузыри в центре исчезли.');