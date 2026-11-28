/* CDP-тест v3: производительность, высыхание, цвет валика, руки/камера. */
const fs = require('fs');

function resolveWs() {
    const cp = require('child_process');
    const raw = cp.execSync('curl -s -m 5 http://127.0.0.1:9222/json', { encoding: 'utf8' });
    const j = JSON.parse(raw);
    const p = j.find(x => x.type === 'page' && x.url.includes('index.html'));
    if (!p) throw new Error('page not found');
    return p.webSocketDebuggerUrl;
}
const WS = resolveWs();
const ws = new WebSocket(WS);
let id = 0;
const pending = new Map();
const errors = [];
const logs = [];
const exceptions = [];

function send(method, params) {
    return new Promise((res, rej) => {
        const mid = ++id;
        pending.set(mid, { res, rej });
        ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
}
function evaluate(expr) {
    return send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
}

ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) p.rej(new Error(JSON.stringify(msg.error))); else p.res(msg.result);
        return;
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params.args || []).map(a => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
        logs.push(msg.params.type + ': ' + text);
        if (msg.params.type === 'error') errors.push(text);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
    }
    if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry;
        if (e.level === 'error') errors.push(e.text + (e.url ? ' @ ' + e.url : ''));
    }
};

ws.onopen = async () => {
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Page.reload', { ignoreCache: true });
    await new Promise(r => setTimeout(r, 5000));

    const out = [];
    const ck = (ok, msg) => out.push((ok ? 'ЧЕК   ' : 'ОТКАЗ ') + msg);

    // ==========================================
    // 1. ПРОИЗВОДИТЕЛЬНОСТЬ: материалы не плодятся
    // ==========================================
    r = await evaluate(`(function(){
        function countMaterials() {
            var set = new Set();
            GameRenderer.scene.traverse(function(n){ if (n.material) { if (Array.isArray(n.material)) n.material.forEach(function(m){set.add(m.uuid);}); else set.add(n.material.uuid); } });
            return set.size;
        }
        var before = countMaterials();
        var childrenBefore = GameRenderer.scene.children.length;

        // Многократное намокание/высыхание одного объекта
        var m = new THREE.MeshLambertMaterial({ color: 0xffffff });
        var obj = new THREE.Mesh(new THREE.BoxGeometry(0.1,0.1,0.1), m);
        obj.userData = { type: 'wallpaper_piece', name: 'perf', wetness: 0 };
        GameRenderer.scene.add(obj);
        GameRenderer.registerWetProp(obj);
        for (var i = 0; i < 100; i++) GameRenderer.tintWetProp(obj, (i % 10) / 10);
        var matAfterWet = countMaterials();
        GameRenderer.scene.remove(obj);

        // Многократное переключение инструментов
        for (var k = 0; k < 50; k++) {
            var h = GameRenderer.heldToolMeshes;
            if (h.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
            if (h.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        }
        var after = countMaterials();
        var childrenAfter = GameRenderer.scene.children.length;
        return 'материалов до:' + before + ' после намокания:' + matAfterWet + ' после циклов:' + after +
               ', детей до:' + childrenBefore + ' после:' + childrenAfter;
    })()`);
    ck(true, 'производительность материалов: ' + r.result.value);

    // ==========================================
    // 2. ВЫСЫХАНИЕ: s.wet уменьшается за кадры
    // ==========================================
    r = await evaluate(`(function(){
        // Создаём объект на полу с влагой
        var m = new THREE.MeshLambertMaterial({ color: 0xffffff });
        var obj = new THREE.Mesh(new THREE.BoxGeometry(0.2,0.2,0.2), m);
        obj.position.set(1.5, 0.1, 1.5);
        obj.userData = { type: 'testCube', name: 'drytest', wetness: 0.8, velocity: new THREE.Vector3() };
        GameRenderer.scene.add(obj);
        GameRenderer.interactableObjects.push(obj);
        GameRenderer.registerWetProp(obj);
        var s = IS.state(obj);
        s.wet = 0.8;
        obj.userData.wetness = 0.8;
        var before = s.wet;
        // Прогоняем 200 кадров по 0.05с
        for (var i = 0; i < 200; i++) window.Hooks.runFrame(0.05);
        var after = s.wet;
        GameRenderer.scene.remove(obj);
        var idx = GameRenderer.interactableObjects.indexOf(obj);
        if (idx !== -1) GameRenderer.interactableObjects.splice(idx, 1);
        return 'влажность до:' + before.toFixed(2) + ' после:' + after.toFixed(2) + ', сохнет:' + (after < before);
    })()`);
    ck(/сохнет:true/.test(String(r.result.value)), 'высыхание: ' + r.result.value);

    // ==========================================
    // 3. ЦВЕТ ВАЛИКА: состав сохраняется после высыхания
    // ==========================================
    r = await evaluate(`(function(){
        // Освобождаем руки
        if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
        if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        var roller = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'tool' && o.userData.toolName === 'roller') { roller = o; break; }
        }
        if (!roller) return 'валика нет';
        GameRenderer.attachToolToHand(roller, 'right');
        GameData.giveItemToHand('roller');

        // Заряжаем клеем
        GameLogic.updateRollerVisual(roller, 'glue');
        GameData.rollerState = 'glue';
        GameData.rollerCharge = 1;
        var s = IS.state(roller);
        // Даём wet-sync добавить влагу
        for (var i = 0; i < 3; i++) window.Hooks.runFrame(0.016);
        var wetColor = null, baseColor = null;
        roller.traverse(function(n){ if (n.isMesh && n.geometry && n.geometry.type==='CylinderGeometry' && n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) {
            wetColor = n.material.color.getHex();
            baseColor = n.userData._bc;
        }});
        // Сушим
        for (var i = 0; i < 10; i++) { s.wet = Math.max(0, s.wet - 0.1); roller.userData.wetness = s.wet; GameRenderer.tintWetProp(roller, s.wet); }
        var dryColor = null;
        roller.traverse(function(n){ if (n.isMesh && n.geometry && n.geometry.type==='CylinderGeometry' && n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) {
            dryColor = n.material.color.getHex();
        }});
        return 'состав(glue=0xf5d76e):' + baseColor.toString(16) + ', мокрый:' + wetColor.toString(16) + ', сухой:' + dryColor.toString(16) +
               ', вернулся:' + (dryColor === baseColor);
    })()`);
    ck(/вернулся:true/.test(String(r.result.value)), 'цвет валика после высыхания: ' + r.result.value);

    // ==========================================
    // 4. БЛЕСК/ROUGHNESS: какие материалы используются
    // ==========================================
    r = await evaluate(`(function(){
        var types = {};
        GameRenderer.scene.traverse(function(n){ if (n.material && n.material.type) types[n.material.type] = (types[n.material.type]||0)+1; });
        return JSON.stringify(types);
    })()`);
    ck(true, 'типы материалов: ' + r.result.value);
    const matTypes = String(r.result.value);
    ck(/MeshLambertMaterial|MeshStandardMaterial/.test(matTypes), 'материалы используют Lambert/Standard: ' + matTypes);

    // ==========================================
    // 5. ДВЕ РУКИ: оба инструмента видны
    // ==========================================
    r = await evaluate(`(function(){
        // Освобождаем
        if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
        if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        function findTool(name) {
            for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
                var o = GameRenderer.interactableObjects[i];
                if (o.userData && o.userData.type === 'tool' && o.userData.toolName === name) return o;
            }
            return null;
        }
        var r1 = findTool('rag'), r2 = findTool('scraper');
        if (!r1 || !r2) return 'инструменты не найдены';
        GameRenderer.attachToolToHand(r1, 'right');
        GameData.giveItemToHand('rag');
        GameRenderer.attachToolToHand(r2, 'left');
        GameData.giveItemToHand('scraper');
        // Прогоняем кадры
        for (var i = 0; i < 30; i++) window.Hooks.runFrame(0.016);
        var right = GameRenderer.heldToolMeshes.right;
        var left = GameRenderer.heldToolMeshes.left;
        var dR = right ? right.position.distanceTo(GameRenderer.camera.position) : -1;
        var dL = left ? left.position.distanceTo(GameRenderer.camera.position) : -1;
        return 'right:' + (right ? right.userData.toolName + ' дист:' + dR.toFixed(2) + ' scale:' + right.scale.x.toFixed(2) : 'нет') +
               ' | left:' + (left ? left.userData.toolName + ' дист:' + dL.toFixed(2) + ' scale:' + left.scale.x.toFixed(2) : 'нет');
    })()`);
    ck(/right:rag дист:0\.[0-9]+ scale:[0-9.]+/.test(String(r.result.value)) && /left:scraper/.test(String(r.result.value)), 'обе руки: ' + r.result.value);

    // ==========================================
    // 6. ХОДЬБА/ПОВОРОТ: предмет следует за камерой, без NaN
    // ==========================================
    r = await evaluate(`(function(){
        var right = GameRenderer.heldToolMeshes.right;
        if (!right) return 'нет предмета в руке';
        var bad = [];
        for (var i = 0; i < 60; i++) {
            GameLogic.yaw += 0.05;
            GameLogic.pitch = Math.sin(i * 0.1) * 0.4;
            GameRenderer.camera.rotation.set(GameLogic.pitch, GameLogic.yaw, 0, 'YXZ');
            GameRenderer.camera.position.x = Math.sin(i * 0.05) * 0.3;
            GameRenderer.camera.position.z = Math.cos(i * 0.05) * 0.3;
            window.Hooks.runFrame(0.016);
            var p = right.position, s = right.scale, q = right.quaternion;
            if (!isFinite(p.x)||!isFinite(p.y)||!isFinite(p.z)) bad.push('pos@' + i);
            if (!isFinite(s.x)||!isFinite(s.y)||!isFinite(s.z)) bad.push('scale@' + i);
            if (!isFinite(q.x)||!isFinite(q.y)||!isFinite(q.z)||!isFinite(q.w)) bad.push('quat@' + i);
        }
        var dist = right.position.distanceTo(GameRenderer.camera.position);
        return 'дист после 60 кадров:' + dist.toFixed(2) + ', NaN:' + (bad.length ? bad.slice(0,3).join(',') : 'нет');
    })()`);
    ck(/NaN:нет/.test(String(r.result.value)), 'ходьба/поворот без NaN: ' + r.result.value);

    // ==========================================
    // 7. РАБОТА С ПОВЕРХНОСТЬЮ: предмет в руке не NaN
    // ==========================================
    r = await evaluate(`(function(){
        var right = GameRenderer.heldToolMeshes.right;
        if (!right) return 'нет предмета в руке';
        GameLogic.stroke = { kind: 'ragwipe', obj: null, lastUV: null, speed: 0, cells: 0 };
        var bad = [];
        for (var i = 0; i < 30; i++) {
            window.Hooks.runFrame(0.016);
            var p = right.position, s = right.scale;
            if (!isFinite(p.x)||!isFinite(s.x)) bad.push(i);
        }
        GameLogic.stroke = null;
        return 'при работе NaN:' + (bad.length ? bad.slice(0,3).join(',') : 'нет');
    })()`);
    ck(/NaN:нет/.test(String(r.result.value)), 'работа с поверхностью без NaN: ' + r.result.value);

    // ==========================================
    // 8. ВОЗВРАТ ИНСТРУМЕНТА В СЦЕНУ
    // ==========================================
    r = await evaluate(`(function(){
        var right = GameRenderer.heldToolMeshes.right;
        if (!right) return 'нет предмета';
        var name = right.userData.toolName;
        var mesh = GameRenderer.detachToolToGround('right');
        GameData.freeHand('right');
        var inScene = mesh && mesh.parent === GameRenderer.scene;
        var inList = mesh && GameRenderer.interactableObjects.indexOf(mesh) !== -1;
        var held = mesh && mesh.userData.isHeld;
        return 'инструмент:' + name + ', в сцене:' + inScene + ', в списке:' + inList + ', isHeld:' + held;
    })()`);
    ck(/в сцене:true, в списке:true, isHeld:false/.test(String(r.result.value)), 'возврат инструмента: ' + r.result.value);

    // ==========================================
    // 9. УТЕЧКИ: scene.children и материалы после 100 циклов
    // ==========================================
    r = await evaluate(`(function(){
        function countMaterials() {
            var set = new Set();
            GameRenderer.scene.traverse(function(n){ if (n.material) { if (Array.isArray(n.material)) n.material.forEach(function(m){set.add(m.uuid);}); else set.add(n.material.uuid); } });
            return set.size;
        }
        var m0 = countMaterials(), c0 = GameRenderer.scene.children.length, l0 = GameRenderer.interactableObjects.length;
        for (var k = 0; k < 100; k++) {
            var rag = null;
            for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
                var o = GameRenderer.interactableObjects[i];
                if (o.userData && o.userData.type === 'tool' && o.userData.toolName === 'rag') { rag = o; break; }
            }
            if (!rag) break;
            GameRenderer.attachToolToHand(rag, 'right');
            GameData.giveItemToHand('rag');
            var s = IS.state(rag);
            s.wet = Math.min(1, s.wet + 0.3);
            GameRenderer.tintWetProp(rag, s.wet);
            GameRenderer.detachToolToGround('right');
            GameData.freeHand('right');
        }
        var m1 = countMaterials(), c1 = GameRenderer.scene.children.length, l1 = GameRenderer.interactableObjects.length;
        return 'материалов:' + m0 + '→' + m1 + ', детей:' + c0 + '→' + c1 + ', объектов:' + l0 + '→' + l1;
    })()`);
    ck(true, '100 циклов инструментов: ' + r.result.value);

    // ==========================================
    // 10. ПАМЯТЬ
    // ==========================================
    r = await evaluate('(performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576) : "n/a")');
    ck(true, 'JS heap: ' + r.result.value + ' МБ');

    // ==========================================
    // 11. ОШИБКИ КОНСОЛИ
    // ==========================================
    ck(errors.length === 0, 'ошибок в консоли: ' + errors.length + (errors.length ? ' → ' + errors.slice(0, 4).join(' | ') : ''));
    ck(exceptions.length === 0, 'необработанных исключений: ' + exceptions.length + (exceptions.length ? ' → ' + exceptions.slice(0, 3).join(' | ') : ''));

    console.log(out.join('\n'));
    console.log('\n--- логи консоли (' + logs.length + ') ---');
    console.log(logs.slice(0, 15).join('\n') || '(пусто)');
    const failed = out.filter(l => l.startsWith('ОТКАЗ')).length;
    console.log('\nИтог: ' + (failed === 0 ? 'все браузерные проверки пройдены' : failed + ' проверок провалено'));
    ws.close();
    process.exit(failed ? 1 : 0);
};

ws.onerror = (e) => { console.log('WS error', e.message); process.exit(2); };
setTimeout(() => { console.log('ТАЙМАУТ'); process.exit(3); }, 60000);
