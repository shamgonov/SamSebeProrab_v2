const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- renderer.js ---------- */
let r = rd('js/render/renderer.js');

// 1. Крышка: создаём в addCanister, а не в initFluidFixtures
r = r.replace(
`        if (!o.userData._cap) {
            var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10),
                new THREE.MeshLambertMaterial({ color: t === "glue_can" ? 0xd4a017 : 0x2c5aa0 }));
            cap.position.set(0.08, 0.43, 0);
            o.add(cap);
            o.userData._cap = cap;
            o.userData._capHome = cap.position.clone();
        }`,
`        if (!o.userData._cap) {
            var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10),
                new THREE.MeshLambertMaterial({ color: t === "glue_can" ? 0xd4a017 : 0x2c5aa0 }));
            // Крышка как отдельный объект в сцене
            cap.position.copy(o.position);
            cap.position.y += 0.43;
            cap.position.x += 0.08;
            cap.userData = { interactive: true, type: "cap", name: "Крышка канистры", isCap: true, parentCan: o, velocity: new THREE.Vector3(0, 0, 0), restY: 0.03 };
            this.scene.add(cap);
            this.interactableObjects.push(cap);
            o.userData._cap = cap;
            o.userData._capHome = cap.position.clone();
        }`
);

// 2. Жёсткий кламп для всех объектов (не только физических)
r = r.replace(
`            /* floor-clamp */ if (tool.position.y < restY) { tool.position.y = restY; if (vel.y < 0) vel.y = 0; }`,
`            /* floor-clamp */ if (tool.position.y < restY) { tool.position.y = restY; if (vel.y < 0) vel.y = 0; }
            /* hard-clamp */ if (tool.position.y < 0.01) { tool.position.y = 0.01; if (vel && vel.y < 0) vel.y = 0; }`
);

// 3. Мягкое размещение по удержанию Q
if (!r.includes('softPlace')) {
  r = r.replace(
    'onWindowResize: function () {',
    `softPlace: function (side) {
        var mesh = this.heldToolMeshes[side];
        if (!mesh) return null;
        var cam = this.camera;
        var forward = new THREE.Vector3();
        cam.getWorldDirection(forward);
        // Ставим перед игроком на расстоянии 1.2м
        var pos = cam.position.clone().addScaledVector(forward, 1.2);
        pos.y = 0;
        // Находим опору
        var support = this.findSupport(pos.x, pos.z, cam.position.y + 0.5, mesh, 2.0);
        var restY = mesh.userData.restY || 0;
        pos.y = support.y + restY;
        // Кламп в комнату
        var halfW = window.GameData.world.roomWidth / 2 - 0.3;
        var halfD = window.GameData.world.roomDepth / 2 - 0.3;
        pos.x = Math.max(-halfW, Math.min(halfW, pos.x));
        pos.z = Math.max(-halfD, Math.min(halfD, pos.z));
        mesh.position.copy(pos);
        mesh.userData.isHeld = false;
        if (mesh.userData.isFlat) mesh.rotation.set(Math.PI / 2, 0, 0);
        else mesh.rotation.set(0, 0, 0);
        if (mesh.userData.velocity) mesh.userData.velocity.set(0, 0, 0);
        this.scene.add(mesh);
        if (this.interactableObjects.indexOf(mesh) === -1) this.interactableObjects.push(mesh);
        this.heldToolMeshes[side] = null;
        return mesh;
    },
    onWindowResize: function () {`
  );
}

wr('js/render/renderer.js', r);

/* ---------- game.js: удержание Q = мягкое размещение ---------- */
let g = rd('js/game.js');

// Добавляем отслеживание удержания Q
g = g.replace(
  'case "KeyQ": if (self.process) self.cancelProcess(); else self.dropFromHands(); break;',
  'case "KeyQ": self.keys.q = true; self.qHeldAt = performance.now(); if (self.process) self.cancelProcess(); break;'
);

g = g.replace(
  'case "KeyE":\n                     var held = performance.now() - (self.eHeldAt || 0);\n                     self.keys.e = false;',
  'case "KeyQ":\n                     var qHeld = performance.now() - (self.qHeldAt || 0);\n                     self.keys.q = false;\n                     if (qHeld > 400) {\n                         // Мягкое размещение\n                         var side = window.GameData.rightHand ? "right" : (window.GameData.leftHand ? "left" : null);\n                         if (side && window.GameRenderer.softPlace) {\n                             window.GameRenderer.softPlace(side);\n                             window.GameData.freeHand(side);\n                             self.showHintText("Предмет аккуратно поставлен");\n                             self.renderHeldItems();\n                         }\n                     } else {\n                         self.dropFromHands();\n                     }\n                     break;\n                 case "KeyE":\n                     var held = performance.now() - (self.eHeldAt || 0);\n                     self.keys.e = false;'
);

wr('js/game.js', g);

/* ---------- containers.js: закрытие крышки ---------- */
let c = rd('js/systems/containers.js');

c = c.replace(
`            add({ id: "cap", label: ud.open ? "Закрыть крышку" : "Открыть крышку", icon: ud.open ? "🔒" : "🔓",
                run: function () {
                    if (ud.open) {
                        // Ищем крышку рядом
                        var cap = ud._cap;
                        if (cap && Math.hypot(cap.position.x - obj.position.x, cap.position.z - obj.position.z) < 1.5) {
                            R.setCanisterOpen(obj, false);
                            self.showHintText("Крышка найдена и закрыта");
                        } else {
                            self.showHintText("Крышка потеряна — канистра останется открытой");
                        }
                    } else {
                        R.setCanisterOpen(obj, true);
                        self.showHintText("Крышка открыта — она отлетела");
                    }
                    self.renderHeldItems();
                } });`,
`            add({ id: "cap", label: ud.open ? "Закрыть крышку" : "Открыть крышку", icon: ud.open ? "🔒" : "🔓",
                disabled: ud.open && (!ud._cap || Math.hypot(ud._cap.position.x - obj.position.x, ud._cap.position.z - obj.position.z) > 1.5),
                reason: ud.open && (!ud._cap || Math.hypot(ud._cap.position.x - obj.position.x, ud._cap.position.z - obj.position.z) > 1.5) ? "Крышка потеряна — найди её" : "",
                run: function () {
                    if (ud.open) {
                        R.setCanisterOpen(obj, false);
                        self.showHintText("Крышка закрыта");
                    } else {
                        R.setCanisterOpen(obj, true);
                        self.showHintText("Крышка открыта — она отлетела");
                    }
                    self.renderHeldItems();
                } });`
);

wr('js/systems/containers.js', c);

try { execSync('"' + process.execPath + '" --check js/render/renderer.js"'); ck(true, 'node --check renderer.js'); } catch (e) { ck(false, 'renderer.js'); }
try { execSync('"' + process.execPath + '" --check js/game.js"'); ck(true, 'node --check game.js'); } catch (e) { ck(false, 'game.js'); }
try { execSync('"' + process.execPath + '" --check js/systems/containers.js"'); ck(true, 'node --check containers.js'); } catch (e) { ck(false, 'containers.js'); }

const r2 = rd('js/render/renderer.js'), g2 = rd('js/game.js');
ck(r2.includes('isCap: true'), 'крышка: отдельный объект');
ck(r2.includes('/* hard-clamp */'), 'жёсткий кламп пола');
ck(r2.includes('softPlace: function'), 'мягкое размещение');
ck(g2.includes('self.keys.q = true'), 'отслеживание Q');
ck(g2.includes('qHeld > 400'), 'удержание Q = размещение');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: канистра на полу → удерживай E → "Открыть крышку" → крышка отлетает, видна отдельно. Пни её. Короткое Q = бросить, удержание Q (400мс+) = аккуратно поставить перед собой. Канистра больше не проваливается.');
