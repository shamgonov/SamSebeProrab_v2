const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- renderer.js: крышка как отдельный объект ---------- */
let r = rd('js/render/renderer.js');

// 1. При создании канистры — крышка отдельным мешем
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
            cap.position.copy(o.position);
            cap.position.y += 0.43;
            cap.position.x += 0.08;
            cap.userData = { interactive: true, type: "cap", name: "Крышка канистры", isCap: true, parentCan: o, velocity: new THREE.Vector3(0, 0, 0), restY: 0.03 };
            R.scene.add(cap);
            R.interactableObjects.push(cap);
            o.userData._cap = cap;
            o.userData._capHome = cap.position.clone();
        }`
);

// 2. При открытии — крышка падает
r = r.replace(
`    setCanisterOpen: function (can, open) {
        if (!can || !can.userData) return;
        can.userData.open = !!open;
        var cap = can.userData._cap;
        if (cap) {
            if (open) { cap.position.set(0.22, 0.04, 0.18); cap.rotation.set(Math.PI / 2, 0, 0); }
            else { cap.position.copy(can.userData._capHome); cap.rotation.set(0, 0, 0); }
        }
        if (window.GameAudio) window.GameAudio.click();
    },`,
`    setCanisterOpen: function (can, open) {
        if (!can || !can.userData) return;
        can.userData.open = !!open;
        var cap = can.userData._cap;
        if (cap) {
            if (open) {
                // Крышка отлетает в сторону
                cap.position.copy(can.position);
                cap.position.x += (Math.random() - 0.5) * 0.6;
                cap.position.z += (Math.random() - 0.5) * 0.6;
                cap.position.y += 0.3;
                cap.userData.velocity = new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.5, (Math.random() - 0.5) * 0.8);
                cap.rotation.set(Math.random(), Math.random(), Math.random());
            } else {
                // Крышка возвращается на место
                cap.position.copy(can.userData._capHome);
                cap.rotation.set(0, 0, 0);
                cap.userData.velocity = new THREE.Vector3(0, 0, 0);
            }
        }
        if (window.GameAudio) window.GameAudio.click();
    },`
);

// 3. Физика для крышки (гравитация)
r = r.replace(
`    applyGravityToTools: function (delta) {
        var cam = this.camera;
        for (var i = 0; i < this.interactableObjects.length; i++) {
            var tool = this.interactableObjects[i];
            if (!tool.userData || !this.isPhysicalType(tool.userData.type)) continue;`,
`    applyGravityToTools: function (delta) {
        var cam = this.camera;
        for (var i = 0; i < this.interactableObjects.length; i++) {
            var tool = this.interactableObjects[i];
            if (!tool.userData) continue;
            // Крышка — отдельная физика
            if (tool.userData.isCap) {
                var vel = tool.userData.velocity;
                if (!vel) vel = tool.userData.velocity = new THREE.Vector3(0, 0, 0);
                vel.y -= 9.8 * delta;
                vel.multiplyScalar(0.95);
                tool.position.x += vel.x * delta;
                tool.position.y += vel.y * delta;
                tool.position.z += vel.z * delta;
                tool.rotation.x += vel.x * delta * 2;
                tool.rotation.z += vel.z * delta * 2;
                if (tool.position.y <= tool.userData.restY) {
                    tool.position.y = tool.userData.restY;
                    vel.y = 0; vel.x *= 0.7; vel.z *= 0.7;
                }
                continue;
            }
            if (!this.isPhysicalType(tool.userData.type)) continue;`
);

wr('js/render/renderer.js', r);

/* ---------- containers.js: закрытие канистры ищет крышку ---------- */
let c = rd('js/systems/containers.js');

c = c.replace(
`            add({ id: "cap", label: ud.open ? "Закрыть крышку" : "Открыть крышку", icon: ud.open ? "🔒" : "🔓",
                run: function () { R.setCanisterOpen(obj, !ud.open); self.showHintText(ud.open ? "Канистра открыта" : "Канистра закрыта"); self.renderHeldItems(); } });`,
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
                } });`
);

wr('js/systems/containers.js', c);

try { execSync('"' + process.execPath + '" --check js/render/renderer.js"'); ck(true, 'node --check renderer.js'); } catch (e) { ck(false, 'renderer.js'); }
try { execSync('"' + process.execPath + '" --check js/systems/containers.js"'); ck(true, 'node --check containers.js'); } catch (e) { ck(false, 'containers.js'); }

const r2 = rd('js/render/renderer.js');
ck(r2.includes('isCap: true'), 'крышка: отдельный объект');
ck(r2.includes('tool.userData.isCap'), 'физика крышки');
ck(rd('js/systems/containers.js').includes('Крышка потеряна'), 'проверка потери крышки');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: канистра на полу → удерживай E → "Открыть крышку" → крышка отлетает в сторону, падает на пол. Пни её (подойди близко). Наведись на канистру → "Закрыть крышку" — если крышка рядом (<1.5м), закроется. Если далеко — "Крышка потеряна".');