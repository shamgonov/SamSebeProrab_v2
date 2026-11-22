const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- game.js: правильная логика Q ---------- */
let g = rd('js/game.js');

// Находим блок обработки Q и переписываем
g = g.replace(
`                case "KeyQ": self.keys.q = true; self.qHeldAt = performance.now(); if (self.process) self.cancelProcess(); break;`,
`                case "KeyQ":
                    if (e.repeat) break;
                    self.keys.q = true;
                    self.qHeldAt = performance.now();
                    // Если меню открыто — закрываем
                    if (self.menu && self.menu.open) { self.closeMenu(); return; }
                    // Если есть процесс — отменяем
                    if (self.process) { self.cancelProcess(); return; }
                    break;`
);

g = g.replace(
`                case "KeyQ":
                    var qHeld = performance.now() - (self.qHeldAt || 0);
                    self.keys.q = false;
                    if (qHeld > 400) {
                        // Мягкое размещение
                        var side = window.GameData.rightHand ? "right" : (window.GameData.leftHand ? "left" : null);
                        if (side && window.GameRenderer.softPlace) {
                            window.GameRenderer.softPlace(side);
                            window.GameData.freeHand(side);
                            self.showHintText("Предмет аккуратно поставлен");
                            self.renderHeldItems();
                        }
                    } else {
                        self.dropFromHands();
                    }
                    break;`,
`                case "KeyQ":
                    var qHeld = performance.now() - (self.qHeldAt || 0);
                    self.keys.q = false;
                    // Если меню или процесс — уже обработали в keydown
                    if (self.menu && self.menu.open) return;
                    if (self.process) return;
                    // Иначе: короткое Q = бросить, долгое = поставить
                    if (qHeld < 400) {
                        self.dropFromHands();
                    } else {
                        var side = window.GameData.rightHand ? "right" : (window.GameData.leftHand ? "left" : null);
                        if (side && window.GameRenderer.softPlace) {
                            window.GameRenderer.softPlace(side);
                            window.GameData.freeHand(side);
                            self.showHintText("Предмет аккуратно поставлен");
                            self.renderHeldItems();
                        }
                    }
                    break;`
);

wr('js/game.js', g);

/* ---------- renderer.js: убеждаемся, что softPlace есть ---------- */
let r = rd('js/render/renderer.js');

if (!r.includes('softPlace: function')) {
  r = r.replace(
    'onWindowResize: function () {',
    `softPlace: function (side) {
        var mesh = this.heldToolMeshes[side];
        if (!mesh) return null;
        var cam = this.camera;
        var forward = new THREE.Vector3();
        cam.getWorldDirection(forward);
        var pos = cam.position.clone().addScaledVector(forward, 1.2);
        pos.y = 0;
        var support = this.findSupport(pos.x, pos.z, cam.position.y + 0.5, mesh, 2.0);
        var restY = mesh.userData.restY || 0;
        pos.y = support.y + restY;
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
  wr('js/render/renderer.js', r);
}

try { execSync('"' + process.execPath + '" --check js/game.js"'); ck(true, 'node --check game.js'); } catch (e) { ck(false, 'game.js'); }
try { execSync('"' + process.execPath + '" --check js/render/renderer.js"'); ck(true, 'node --check renderer.js'); } catch (e) { ck(false, 'renderer.js'); }

const g2 = rd('js/game.js');
ck(g2.includes('self.menu && self.menu.open'), 'Q: закрытие меню');
ck(g2.includes('self.process'), 'Q: отмена процесса');
ck(g2.includes('qHeld < 400'), 'Q: короткое = бросок');
ck(rd('js/render/renderer.js').includes('softPlace: function'), 'renderer: softPlace');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: возьми предмет → удерживай E (меню) → Q закрывает меню. Короткое Q = бросить. Удержание Q (400мс+) = поставить перед собой. Меню не горит после взятия.');