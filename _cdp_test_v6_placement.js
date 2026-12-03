/* CDP-тест v6: точная постановка через призрак (placement.js).
   0. bucket взят в правую руку
   A. наведение на свободную точку пола → start → active, призрак создан, visible, valid
   B. призрак зелёный (0x00ff88) при valid
   C. блок в зоне призрака → valid=false + красный, commit → отказ, предмет в руке, режим жив
   D. 4× rotate → angle += 4×ROT_STEP (π/12), AABB призрака nonzero
   E. commit → рука пуста, призрака нет, режим выключен, 60 кадров → спит
   F. стек primer_can(15) + glue_can(14): min.y = верх опоры ±0.005, стек уснул, нет проседания
   G. cancel → предмет в руке, призрака нет, режим выключен
   H. 0 Box3/Quaternion/Vector3 за кадр в режиме (перехват конструкторов, дельта baseline)
   I. v5 A–D после постановки (пересечения, ниже опоры, за границами, спящие сдвинулись) */

async function findPage() {
    const json = await fetch('http://127.0.0.1:9222/json').then(r => r.json());
    const page = json.find(p => p.type === 'page' && p.url.includes('index.html'));
    if (!page) throw new Error('page not found');
    return page.webSocketDebuggerUrl;
}

// Поиск свободной точки пола в мире игры (AABB предметов + furnitureColliders).
// Вставляется в evaluate() целиком, поэтому объявлена отдельной строкой.
const FREE_SPOT = `
                function freeSpot(pad, maxY) {
                    var FIXED = { wallpaper:1, exit:1, sink:1, tap_valve:1, spill:1, surface:1, glued_wallpaper:1 };
                    var boxes = [];
                    for (var i = 0; i < R.interactableObjects.length; i++) {
                        var o = R.interactableObjects[i], u = o.userData || {};
                        if (!u.type || FIXED[u.type] || u.isGhost || u.isCarried || u.isHeld) continue;
                        o.updateMatrixWorld();
                        boxes.push(new THREE.Box3().setFromObject(o));
                    }
                    var halfW = GD.world.roomWidth / 2, halfD = GD.world.roomDepth / 2;
                    for (var gz = halfD - 0.6; gz >= -halfD + 0.6; gz -= 0.4) {
                        for (var gx = -halfW + 0.6; gx <= halfW - 0.6; gx += 0.4) {
                            var ok = true;
                            for (var b = 0; b < boxes.length; b++) {
                                var bb = boxes[b];
                                if (bb.max.x > gx - pad && bb.min.x < gx + pad &&
                                    bb.max.z > gz - pad && bb.min.z < gz + pad &&
                                    bb.max.y > 0.02 && bb.min.y < maxY) { ok = false; break; }
                            }
                            if (!ok) continue;
                            var fcs = R.furnitureColliders || [];
                            for (var f = 0; f < fcs.length; f++) {
                                var fc = fcs[f];
                                if (fc && fc.r > 0 && gx > fc.x - fc.r - pad && gx < fc.x + fc.r + pad &&
                                    gz > fc.z - fc.r - pad && gz < fc.z + fc.r + pad) { ok = false; break; }
                            }
                            if (ok) return { x: +gx.toFixed(2), z: +gz.toFixed(2) };
                        }
                    }
                    return null;
                }`;

// Дамп причин невалидности: предметы и коллайдеры, пересекающиеся с AABB призрака.
const CLASH_DUMP = `
                function clashList(gb, skip) {
                    var out = [];
                    if (!gb) return out;
                    var FIX2 = { wallpaper:1, exit:1, sink:1, tap_valve:1, spill:1, surface:1, glued_wallpaper:1 };
                    for (var i = 0; i < R.interactableObjects.length; i++) {
                        var o = R.interactableObjects[i], u = o.userData || {};
                        if (!u.type || FIX2[u.type] || u.isGhost || u.isCarried || u.isHeld) continue;
                        if (o === skip) continue;
                        o.updateMatrixWorld();
                        var ob = new THREE.Box3().setFromObject(o);
                        if (gb.max.x > ob.min.x && gb.min.x < ob.max.x &&
                            gb.max.y > ob.min.y && gb.min.y < ob.max.y &&
                            gb.max.z > ob.min.z && gb.min.z < ob.max.z) out.push((u.type || '?') + '/' + (u.name || '?'));
                    }
                    var fcs = R.furnitureColliders || [];
                    for (var f = 0; f < fcs.length; f++) {
                        var fc = fcs[f];
                        if (!fc || !(fc.r > 0)) continue;
                        if (gb.max.x > fc.x - fc.r && gb.min.x < fc.x + fc.r &&
                            gb.max.z > fc.z - fc.r && gb.min.z < fc.z + fc.r &&
                            gb.min.y < (fc.top || 2.0)) out.push('collider@' + fc.x + ',' + fc.z + ' r=' + fc.r);
                    }
                    return out;
                }`;

(async () => {
    const WS_URL = await findPage();
    const ws = new WebSocket(WS_URL);
    let id = 0;
    const pending = new Map();
    const errors = [];
    const logs = [];
    const exceptions = [];

    function send(method, params) {
        return new Promise((res, rej) => {
            const mid = ++id;
            pending.set(mid, { res, rej });
            ws.send(JSON.stringify({ id: mid, method: method, params: params || {} }));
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
            // Провал обязан быть объясним: тащим стек целиком, а не только message
            const frames = ((d.stackTrace && d.stackTrace.callFrames) || [])
                .map(f => (f.functionName || '?') + '@' + (f.url || '').split('/').pop() + ':' + f.lineNumber).join(' <- ');
            const head = (d.exception && (d.exception.description || d.exception.value)) || d.text;
            exceptions.push(head + (frames ? ' << ' + frames : ''));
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
        // Ждём полной загрузки игры поллингом (фикс flaky v5)
        let booted = false;
        for (let t = 0; t < 60; t++) {
            try {
                const ready = await evaluate('(function(){ var R=window.GameRenderer; return !!(R && window.GameLogic && R.interactableObjects && R.interactableObjects.length > 10 && R.clock && R.clock.elapsedTime > 1); })()');
                if (ready && ready.result && ready.result.value === true) { booted = true; break; }
            } catch (e) { /* страница ещё перезагружается */ }
            await new Promise(r => setTimeout(r, 500));
        }
        if (!booted) { console.log('ОТКАЗ boot: игра не загрузилась за 30 с'); ws.close(); process.exit(1); }

        const out = [];
        const ck = (ok, msg) => { out.push((ok ? 'ЧЕК   ' : 'ОТКАЗ ') + msg); if (!ok) console.log('ОТКАЗ ' + msg); };

        try {

        // ==========================================
        // 0. Взять bucket в правую руку
        // ==========================================
        let r = await evaluate(`(function(){
            var R = window.GameRenderer, GD = window.GameData;
            if (R.heldToolMeshes.right) { R.detachToolToGround('right'); GD.freeHand('right'); }
            if (R.heldToolMeshes.left)  { R.detachToolToGround('left');  GD.freeHand('left');  }
            var bucket = null;
            for (var i = 0; i < R.interactableObjects.length; i++) {
                var u = R.interactableObjects[i].userData || {};
                if (u.type === 'bucket') { bucket = R.interactableObjects[i]; break; }
            }
            if (!bucket) return { err: 'bucket not found' };
            bucket.userData.isHeld = false;
            bucket.userData.isCarried = false;
            bucket.userData.carriedSide = null;
            R.attachToolToHand(bucket, 'right');
            return { found: true, type: bucket.userData.type, held: R.heldToolMeshes.right === bucket };
        })()`);

        let s0 = r.result.value;
        ck(s0 && s0.found, '0. bucket найден: ' + JSON.stringify(s0));
        ck(s0 && s0.held, '0. bucket в правой руке: ' + (s0 && s0.held));

        if (!s0 || !s0.held) {
            ck(false, '0. abort: bucket не в руке, остальные проверки пропущены');
        } else {

        // ==========================================
        // A/B: наведение на свободную точку пола + start
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer, GD = window.GameData, GL = window.GameLogic, P = window.Placement;
            function frames(n) {
                return new Promise(function(resolve){
                    var k = 0;
                    (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                });
            }
            ${FREE_SPOT}
            ${CLASH_DUMP}
            var spot = freeSpot(0.28, 0.7);
            if (!spot) return { err: 'no free spot' };
            GD.player.position.x = spot.x;
            GD.player.position.z = spot.z;
            GL.yaw = 0;
            GL.pitch = -1.5;
            return frames(4).then(function(){
                P.start('right');
                return frames(2).then(function(){
                    var g = P.state.ghost;
                    var gb = g && g.visible ? new THREE.Box3().setFromObject(g) : null;
                    return { spot: spot, active: P.state.active, hasGhost: !!g,
                             visible: g ? g.visible : false, valid: P.state.valid,
                             color: g && g.material ? g.material.color.getHex() : -1,
                             camRot: [+R.camera.rotation.x.toFixed(3), +R.camera.rotation.y.toFixed(3)],
                             target: P.state.target ? (P.state.target.userData.type || '?') : null,
                             ghostY: gb ? [+gb.min.y.toFixed(4), +gb.max.y.toFixed(4)] : null,
                             clash: P.state.valid ? [] : clashList(gb, P.state.target) };
                });
            });
        })()`);

        let one = r.result.value;
        ck(one && !one.err, 'A. наведение/start: ' + (one ? JSON.stringify(one) : 'null'));
        if (!one || one.err) {
            ck(false, 'A. abort: свободная точка или старт не получены');
        } else {
            ck(one.active, 'A. Placement.state.active: ' + one.active);
            ck(one.hasGhost, 'A. призрак создан: ' + one.hasGhost);
            ck(one.visible, 'A. призрак visible: ' + one.visible);
            ck(one.target === 'surface', 'A. цель — пол: ' + one.target);
            ck(one.valid, 'A. валидация пройдена (valid=true)' + (one.clash.length ? ' → ' + one.clash.join(' | ') : '') + ' ghostY=' + JSON.stringify(one.ghostY));
            ck(one.visible && one.color === 0x00ff88, 'B. призрак зелёный (0x00ff88): 0x' + one.color.toString(16));

            // ==========================================
            // C1: невалидная позиция (блок в зоне) → красный + отказ commit
            // ==========================================
            r = await evaluate(`(function(){
                var R = window.GameRenderer, P = window.Placement, GD = window.GameData;
                var pos = P.state.pos;
                var block = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshBasicMaterial());
                block.position.set(pos.x + 0.25, 0.2, pos.z);
                block.userData = { type: 'testBlock', interactive: true, mass: 10 };
                R.scene.add(block); R.interactableObjects.push(block);
                block.updateMatrixWorld(true);
                return new Promise(function(resolve){
                    var k = 0;
                    (function step(){ if (++k >= 3) return resolve(); requestAnimationFrame(step); })();
                }).then(function(){
                    var g = P.state.ghost;
                    var res = { valid: P.state.valid, visible: g ? g.visible : false,
                                color: g && g.material ? g.material.color.getHex() : -1 };
                    P.commit();
                    res.inHand = R.heldToolMeshes.right !== null;
                    res.hint = window.GameData.ui.currentHint || '';
                    res.active = P.state.active;
                    res.ghostAlive = P.state.ghost !== null;
                    res.detached = R.interactableObjects.indexOf(block) >= 0;
                    var ix = R.interactableObjects.indexOf(block);
                    if (ix >= 0) R.interactableObjects.splice(ix, 1);
                    R.scene.remove(block);
                    return res;
                });
            })()`);

            let c = r.result.value;
            ck(c && c.valid === false, 'C1. блок в зоне → valid=false: ' + (c && c.valid));
            ck(c && c.color === 0xff3344, 'C1. призрак красный (0xff3344): 0x' + (c ? c.color.toString(16) : '?'));
            ck(c && c.inHand, 'C1. предмет в руке после отказа: ' + (c && c.inHand));
            ck(c && c.hint.indexOf('Не помещается') >= 0, 'C1. текст отказа: ' + (c && c.hint || ''));
            ck(c && c.active, 'C1. режим остаётся активен после отказа: ' + (c && c.active));
            ck(c && c.ghostAlive, 'C1. призрак жив после отказа: ' + (c && c.ghostAlive));

            // ==========================================
            // C2: невидимый призрак (нет опоры в прицеле) → отказ commit
            // ==========================================
            r = await evaluate(`(function(){
                var R = window.GameRenderer, P = window.Placement, GD = window.GameData;
                var g = P.state.ghost;
                if (!g) return { err: 'ghost lost after C1' };
                g.visible = false;
                P.commit();
                return { inHand: R.heldToolMeshes.right !== null,
                         hint: window.GameData.ui.currentHint || '',
                         active: P.state.active,
                         ghostAlive: P.state.ghost !== null };
            })()`);

            let c2 = r.result.value;
            ck(c2 && !c2.err, 'C2. невидимый призрак: ' + (c2 ? JSON.stringify(c2) : 'null'));
            if (c2 && !c2.err) {
                ck(c2.inHand, 'C2. предмет в руке после отказа: ' + c2.inHand);
                ck(c2.hint.indexOf('Наведись') >= 0, 'C2. текст отказа: ' + c2.hint);
                ck(c2.active, 'C2. режим остаётся активен после отказа: ' + c2.active);
                ck(c2.ghostAlive, 'C2. призрак жив после отказа: ' + c2.ghostAlive);
            }

            // Восстановление режима после двух отказов: призрак снова валиден
            r = await evaluate(`(function(){
                var P = window.Placement;
                return new Promise(function(resolve){
                    var k = 0;
                    (function step(){ if (++k >= 3) return resolve(); requestAnimationFrame(step); })();
                }).then(function(){
                    var g = P.state.ghost;
                    return { active: P.state.active, valid: P.state.valid,
                             visible: g ? g.visible : false,
                             color: g && g.material ? g.material.color.getHex() : -1 };
                });
            })()`);

            let c3 = r.result.value;
            ck(c3 && c3.active && c3.visible && c3.valid && c3.color === 0x00ff88,
               'C3. после отказов режим живой и зелёный: ' + (c3 ? JSON.stringify(c3) : 'null'));

            // ==========================================
            // D: 4× rotate → angle += 4×ROT_STEP
            // ==========================================
            r = await evaluate(`(function(){
                var P = window.Placement;
                var a0 = P.state.angle;
                P.rotate(1); P.rotate(1); P.rotate(1); P.rotate(1);
                var a1 = P.state.angle;
                var ROT_STEP = Math.PI / 12;
                var diff = a1 - a0, expected = 4 * ROT_STEP;
                var g = P.state.ghost;
                var geo = g && g.geometry;
                return { diff: +diff.toFixed(4), expected: +expected.toFixed(4),
                         match: Math.abs(diff - expected) < 0.01,
                         w: geo ? +geo.parameters.width.toFixed(3) : 0,
                         h: geo ? +geo.parameters.height.toFixed(3) : 0,
                         d: geo ? +geo.parameters.depth.toFixed(3) : 0 };
            })()`);

            let d = r.result.value;
            ck(d && d.match, 'D. angle += 4×π/12: diff=' + (d && d.diff) + ' expected=' + (d && d.expected));
            ck(d && d.w > 0 && d.h > 0 && d.d > 0, 'D. AABB призрака: ' + JSON.stringify(d && { w: d.w, h: d.h, d: d.d }));

            // ==========================================
            // E: commit → рука пуста, призрака нет, спит
            // ==========================================
            r = await evaluate(`(function(){
                var R = window.GameRenderer, P = window.Placement;
                if (!P.state.active || !P.state.valid || !P.state.ghost || !P.state.ghost.visible)
                    return { err: 'not ready', active: P.state.active, valid: P.state.valid,
                             visible: P.state.ghost ? P.state.ghost.visible : false };
                P.commit();
                return { objInHand: R.heldToolMeshes.right !== null,
                         ghostNull: P.state.ghost === null,
                         active: P.state.active, side: P.state.side };
            })()`);

            let e = r.result.value;
            ck(e && !e.err, 'E. commit: ' + (e ? JSON.stringify(e) : 'null'));
            if (e && !e.err) {
                ck(!e.objInHand, 'E. рука пуста после commit: ' + e.objInHand);
                ck(e.ghostNull, 'E. призрак удалён: ' + e.ghostNull);
                ck(!e.active, 'E. режим неактивен: ' + e.active);
                ck(e.side === null, 'E. side=null: ' + e.side);

                r = await evaluate(`(function(){
                    var R = window.GameRenderer;
                    function frames(n) {
                        return new Promise(function(resolve){
                            var k = 0;
                            (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                        });
                    }
                    var placed = null;
                    for (var i = 0; i < R.interactableObjects.length; i++) {
                        var u = R.interactableObjects[i].userData || {};
                        if (u.type === 'bucket' && !u.isHeld) { placed = R.interactableObjects[i]; break; }
                    }
                    if (!placed) return { err: 'placed bucket not found' };
                    return frames(60).then(function(){
                        var ud = placed.userData;
                        return { type: ud.type, asleep: !!(ud._sleep && ud._sleep.asleep),
                                 still: ud._sleep ? ud._sleep.still || 0 : 0,
                                 posY: +placed.position.y.toFixed(3) };
                    });
                })()`);

                let e2 = r.result.value;
                ck(e2 && !e2.err, 'E. предмет в сцене: ' + (e2 ? JSON.stringify(e2) : 'null'));
                ck(e2 && e2.asleep, 'E. 60 кадров → спит: asleep=' + (e2 && e2.asleep) + ' still=' + (e2 && e2.still));
            }

            // ==========================================
            // F: стек primer_can(15, низ) + glue_can(14, верх)
            // ==========================================
            r = await evaluate(`(function(){
                var R = window.GameRenderer, GD = window.GameData, GL = window.GameLogic, P = window.Placement;
                function frames(n) {
                    return new Promise(function(resolve){
                        var k = 0;
                        (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                    });
                }
                ${FREE_SPOT}
                ${CLASH_DUMP}
                if (R.heldToolMeshes.right) { R.detachToolToGround('right'); GD.freeHand('right'); }
                if (R.heldToolMeshes.left)  { R.detachToolToGround('left');  GD.freeHand('left');  }
                var spot = freeSpot(0.45, 1.0);
                if (!spot) return { err: 'no free spot for stack' };
                function findType(t) {
                    for (var i = 0; i < R.interactableObjects.length; i++) {
                        var u = R.interactableObjects[i].userData || {};
                        if (u.type === t && !u.isHeld && !u.isCarried) return R.interactableObjects[i];
                    }
                    return null;
                }
                var primer = findType('primer_can');
                if (!primer) {
                    R.addCanister(spot.x, spot.z, 'primer_can', 'PR_F', 0xffffff, 0x222222);
                    for (var i = 0; i < R.interactableObjects.length; i++) {
                        var un = R.interactableObjects[i].userData || {};
                        if (un.name === 'PR_F') { primer = R.interactableObjects[i]; break; }
                    }
                }
                if (!primer) return { err: 'no primer_can' };
                primer.userData.isHeld = false; primer.userData.isCarried = false; primer.userData.carriedSide = null;
                primer.userData._v6low = 1;
                primer.position.set(spot.x, (primer.userData.restY || 0) + 0.05, spot.z);
                if (primer.userData.velocity) primer.userData.velocity.set(0, 0, 0);
                R.wakeItem(primer);
                var glue = findType('glue_can');
                if (!glue) {
                    R.addCanister(spot.x, spot.z, 'glue_can', 'GL_F', 0xffffff, 0x222222);
                    for (var i = 0; i < R.interactableObjects.length; i++) {
                        var un2 = R.interactableObjects[i].userData || {};
                        if (un2.name === 'GL_F') { glue = R.interactableObjects[i]; break; }
                    }
                }
                if (!glue) return { err: 'no glue_can' };
                glue.userData.isHeld = false; glue.userData.isCarried = false; glue.userData.carriedSide = null;
                glue.userData._v6up = 1;
                R.attachToolToHand(glue, 'right');
                return frames(80).then(function(){
                    primer.updateMatrixWorld(true);
                    var topY = new THREE.Box3().setFromObject(primer).max.y;
                    GD.player.position.x = primer.position.x;
                    GD.player.position.z = primer.position.z - 0.9;
                    var cp = R.camera.position;
                    var dx = primer.position.x - cp.x, dy = topY - cp.y, dz = primer.position.z - cp.z;
                    var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    GL.pitch = Math.asin(dy / len);
                    GL.yaw = Math.atan2(-dx / len, -dz / len);
                    return frames(4).then(function(){
                        P.start('right');
                        return frames(3).then(function(){
                            var g = P.state.ghost;
                            var gb = g && g.visible ? new THREE.Box3().setFromObject(g) : null;
                            return { err: null, spot: spot, topY: +topY.toFixed(4),
                                     active: P.state.active, visible: g ? g.visible : false, valid: P.state.valid,
                                     target: P.state.target ? (P.state.target.userData.type || '?') : null,
                                     ghostY: gb ? [+gb.min.y.toFixed(4), +gb.max.y.toFixed(4)] : null,
                                     clash: P.state.valid ? [] : clashList(gb, P.state.target) };
                        });
                    });
                });
            })()`);

            let f1 = r.result.value;
            ck(f1 && !f1.err, 'F. подготовка стека: ' + (f1 ? JSON.stringify(f1) : 'null'));
            if (!f1 || f1.err) {
                ck(false, 'F. abort: стек не подготовлен');
            } else {
                ck(f1.target === 'primer_can', 'F. цель — primer_can: ' + f1.target);
                ck(f1.valid, 'F. валидация на верх primer_can: valid=' + f1.valid +
                    (f1.clash.length ? ' → ' + f1.clash.join(' | ') : '') +
                    ' ghostY=' + JSON.stringify(f1.ghostY) + ' topY=' + f1.topY);

                if (f1.active && f1.valid) {
                    r = await evaluate(`(function(){
                        var R = window.GameRenderer, P = window.Placement;
                        function frames(n) {
                            return new Promise(function(resolve){
                                var k = 0;
                                (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                            });
                        }
                        P.commit();
                        var up = null, low = null;
                        for (var i = 0; i < R.interactableObjects.length; i++) {
                            var u = R.interactableObjects[i].userData || {};
                            if (u._v6up) up = R.interactableObjects[i];
                            if (u._v6low) low = R.interactableObjects[i];
                        }
                        if (!up || !low) return { err: 'stack not found', up: !!up, low: !!low };
                        var inHand = R.heldToolMeshes.right !== null;
                        return frames(90).then(function(){
                            up.updateMatrixWorld(true); low.updateMatrixWorld(true);
                            var ub = new THREE.Box3().setFromObject(up);
                            var lb = new THREE.Box3().setFromObject(low);
                            return { inHand: inHand,
                                     asleep: !!(up.userData._sleep && up.userData._sleep.asleep),
                                     minY: +ub.min.y.toFixed(4), maxY: +ub.max.y.toFixed(4),
                                     lowTop: +lb.max.y.toFixed(4), lowMinY: +lb.min.y.toFixed(4),
                                     overlapY: +(Math.min(ub.max.y, lb.max.y) - Math.max(ub.min.y, lb.min.y)).toFixed(4) };
                        });
                    })()`);

                    let f2 = r.result.value;
                    ck(f2 && !f2.err, 'F. commit+90 кадров: ' + (f2 ? JSON.stringify(f2) : 'null'));
                    if (f2 && !f2.err) {
                        ck(!f2.inHand, 'F. рука пуста после commit: ' + f2.inHand);
                        ck(f2.asleep, 'F. стек уснул: ' + f2.asleep);
                        ck(Math.abs(f2.minY - f2.lowTop) < 0.005, 'F. min.y = верх опоры ±0.005: minY=' + f2.minY + ' lowTop=' + f2.lowTop + ' Δ=' + (f2.minY - f2.lowTop).toFixed(4));
                        ck(f2.overlapY <= 0.005, 'F. нет проседания в опору: overlapY=' + f2.overlapY);
                    }
                }
            }

            // ==========================================
            // G: cancel → предмет в руке
            // ==========================================
            r = await evaluate(`(function(){
                var R = window.GameRenderer, GD = window.GameData, P = window.Placement;
                if (R.heldToolMeshes.right) { R.detachToolToGround('right'); GD.freeHand('right'); }
                if (R.heldToolMeshes.left)  { R.detachToolToGround('left');  GD.freeHand('left');  }
                var bucket = null;
                for (var i = 0; i < R.interactableObjects.length; i++) {
                    var u = R.interactableObjects[i].userData || {};
                    if (u.type === 'bucket' && !u.isHeld) { bucket = R.interactableObjects[i]; break; }
                }
                if (!bucket) return { err: 'no bucket' };
                bucket.userData.isHeld = false;
                bucket.userData.isCarried = false;
                bucket.userData.carriedSide = null;
                R.attachToolToHand(bucket, 'right');
                P.start('right');
                P.cancel();
                return { inHand: R.heldToolMeshes.right !== null,
                         ghostNull: P.state.ghost === null, active: P.state.active };
            })()`);

            let g = r.result.value;
            ck(g && !g.err, 'G. cancel: ' + (g ? JSON.stringify(g) : 'null'));
            if (g && !g.err) {
                ck(g.inHand, 'G. предмет в руке после cancel: ' + g.inHand);
                ck(g.ghostNull, 'G. призрак удалён: ' + g.ghostNull);
                ck(!g.active, 'G. режим неактивен: ' + g.active);
            }

            // ==========================================
            // H: 0 аллокаций за кадр в режиме (дельта baseline)
            // ==========================================
            r = await evaluate(`(function(){
                var R = window.GameRenderer, GD = window.GameData, P = window.Placement;
                function frames(n) {
                    return new Promise(function(resolve){
                        var k = 0;
                        (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                    });
                }
                if (R.heldToolMeshes.right) { R.detachToolToGround('right'); GD.freeHand('right'); }
                if (R.heldToolMeshes.left)  { R.detachToolToGround('left');  GD.freeHand('left');  }
                var oB3 = THREE.Box3, oV3 = THREE.Vector3, oQ = THREE.Quaternion;
                var cB = 0, cV = 0, cQ = 0;
                THREE.Box3 = function(){ cB++; return new oB3(); };
                THREE.Vector3 = function(){ cV++; return new oV3(); };
                THREE.Quaternion = function(){ cQ++; return new oQ(); };
                return frames(60).then(function(){
                    var baseB = cB, baseV = cV, baseQ = cQ;
                    var bucket = null;
                    for (var i = 0; i < R.interactableObjects.length; i++) {
                        var u = R.interactableObjects[i].userData || {};
                        if (u.type === 'bucket' && !u.isHeld) { bucket = R.interactableObjects[i]; break; }
                    }
                    if (!bucket) return { err: 'no bucket', baseB: baseB, baseV: baseV, baseQ: baseQ };
                    bucket.userData.isHeld = false; bucket.userData.isCarried = false; bucket.userData.carriedSide = null;
                    R.attachToolToHand(bucket, 'right');
                    P.start('right');
                    return frames(60).then(function(){
                        THREE.Box3 = oB3; THREE.Vector3 = oV3; THREE.Quaternion = oQ;
                        return { modeB: cB - baseB, modeV: cV - baseV, modeQ: cQ - baseQ };
                    });
                });
            })()`);

            let h = r.result.value;
            ck(h && !h.err, 'H. аллокации в режиме: ' + (h ? JSON.stringify(h) : 'null'));
            if (h && !h.err) {
                ck(h.modeB === 0, 'H. Box3 за кадр в режиме (дельта baseline): ' + h.modeB);
                ck(h.modeQ === 0, 'H. Quaternion за кадр в режиме (дельта baseline): ' + h.modeQ);
                ck(h.modeV === 0, 'H. Vector3 за кадр в режиме (дельта baseline): ' + h.modeV);
            }
        }
        }

        // ==========================================
        // I: v5 A–D после постановки
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer, GD = window.GameData;
            function frames(n) {
                return new Promise(function(resolve){
                    var k = 0;
                    (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                });
            }
            if (R.heldToolMeshes.right) { R.detachToolToGround('right'); GD.freeHand('right'); }
            if (R.heldToolMeshes.left)  { R.detachToolToGround('left');  GD.freeHand('left');  }
            return frames(300).then(function(){
                var FIXED = { wallpaper:1, exit:1, sink:1, tap_valve:1, spill:1, surface:1, glued_wallpaper:1 };
                var items = [], boxes = [];
                for (var i = 0; i < R.interactableObjects.length; i++) {
                    var o = R.interactableObjects[i], u = o.userData || {};
                    if (!u.type || FIXED[u.type] || u.isGhost || u.isCarried || u.isHeld) continue;
                    o.updateMatrixWorld();
                    items.push(o);
                    boxes.push(new THREE.Box3().setFromObject(o));
                }
                var res = { total: items.length, overlaps: 0, below: 0, outOfRoom: 0, asleepMoved: 0, asleep: 0, sample: [] };
                for (var i = 0; i < items.length; i++) {
                    for (var j = i + 1; j < items.length; j++) {
                        var A = boxes[i], B = boxes[j];
                        var ox = Math.min(A.max.x, B.max.x) - Math.max(A.min.x, B.min.x);
                        var oy = Math.min(A.max.y, B.max.y) - Math.max(A.min.y, B.min.y);
                        var oz = Math.min(A.max.z, B.max.z) - Math.max(A.min.z, B.min.z);
                        if (ox > 1e-3 && oy > 1e-3 && oz > 1e-3) {
                            res.overlaps++;
                            if (res.sample.length < 5) res.sample.push((items[i].userData.type || '?') + ' x ' + (items[j].userData.type || '?') + ' ox=' + ox.toFixed(3) + ' oy=' + oy.toFixed(3) + ' oz=' + oz.toFixed(3));
                        }
                    }
                }
                for (var i = 0; i < items.length; i++) {
                    var o2 = items[i], b = boxes[i];
                    var sup = R.findSupport(o2.position.x, o2.position.z, b.max.y + 0.05, o2, 3.0);
                    if (b.min.y < sup.y - 0.005) {
                        res.below++;
                        if (res.sample.length < 5) res.sample.push('below ' + (o2.userData.type || '?') + ' minY=' + b.min.y.toFixed(3) + ' sup=' + sup.y.toFixed(3));
                    }
                }
                var halfW = GD.world.roomWidth / 2, halfD = GD.world.roomDepth / 2;
                for (var i = 0; i < items.length; i++) {
                    var b2 = boxes[i];
                    if (b2.min.x < -halfW - 0.001 || b2.max.x > halfW + 0.001 || b2.min.z < -halfD - 0.001 || b2.max.z > halfD + 0.001) res.outOfRoom++;
                }
                var snap = [];
                for (var i = 0; i < items.length; i++) {
                    var u2 = items[i].userData;
                    if (u2._sleep && u2._sleep.asleep) {
                        res.asleep++;
                        snap.push({ o: items[i], p: items[i].position.clone(), q: items[i].quaternion.clone() });
                    }
                }
                return frames(100).then(function(){
                    for (var s = 0; s < snap.length; s++) {
                        var dp = snap[s].o.position.distanceTo(snap[s].p);
                        var dq = Math.abs(snap[s].o.quaternion.dot(snap[s].q));
                        if (dp > 1e-4 || dq < 1 - 1e-4) res.asleepMoved++;
                    }
                    return res;
                });
            });
        })()`);

        let iv = r.result.value;
        ck(iv && iv.overlaps === 0, 'I. пересечения AABB после 300 кадров: ' + (iv && iv.overlaps) + (iv && iv.sample.length ? ' → ' + iv.sample.join(' | ') : ''));
        ck(iv && iv.below === 0, 'I. ниже опоры: ' + (iv && iv.below) + (iv && iv.sample.length ? ' → ' + iv.sample.join(' | ') : ''));
        ck(iv && iv.outOfRoom === 0, 'I. за границами комнаты: ' + (iv && iv.outOfRoom));
        ck(iv && iv.asleepMoved === 0, 'I. спящих сдвинулось за 100 кадров: ' + (iv && iv.asleepMoved) + ' из ' + (iv && iv.asleep) + ' (предметов ' + (iv && iv.total) + ')');


        // J: roll axis and consumed keyboard events
        r = await evaluate(`(async function(){
            var R = window.GameRenderer, GD = window.GameData;
            var GL = window.GameLogic, P = window.Placement;
            function frames(n) {
                return new Promise(function(resolve){
                    var k = 0;
                    function step(){ if (++k >= n) resolve(); else requestAnimationFrame(step); }
                    requestAnimationFrame(step);
                });
            }
            ${FREE_SPOT}
            P.cancel();
            ['right', 'left'].forEach(function(side){
                if (R.heldToolMeshes[side]) {
                    R.detachToolToGround(side); GD.freeHand(side);
                }
            });
            var roll = R.interactableObjects.find(function(o){
                return o.userData && o.userData.type === 'wallpaper_roll';
            });
            if (!roll) return {err:'roll not found'};
            var spot = freeSpot(0.65, 1.2);
            if (!spot) return {err:'no free spot for roll'};
            roll.userData.isHeld = false;
            roll.userData.isCarried = false;
            roll.userData.carriedSide = null;
            roll.userData.upright = false;
            roll.userData.yaw = 0;
            R.attachToolToHand(roll, 'right');
            GD.player.position.x = spot.x;
            GD.player.position.z = spot.z;
            GL.yaw = 0; GL.pitch = -1.5;
            await frames(4);
            var counts = {down:0, up:0};
            function down(){ counts.down++; }
            function up(){ counts.up++; }
            function key(type, code, repeat){
                var ev = new KeyboardEvent(type, {
                    code:code, key:code === 'KeyQ' ? 'q' : 'e',
                    repeat:!!repeat, bubbles:true, cancelable:true
                });
                document.dispatchEvent(ev);
                return ev.defaultPrevented;
            }
            document.addEventListener('keydown', down);
            document.addEventListener('keyup', up);
            try {
                P.start('right');
                if (!P.state.active || !P.state.valid || !P.state.ghost.visible)
                    return {err:'roll placement not ready'};
                var axis0 = new THREE.Vector3(0,1,0).applyQuaternion(P.state.quat);
                for (var n=0; n<6; n++) P.rotate(1);
                var axis1 = new THREE.Vector3(0,1,0).applyQuaternion(P.state.quat);
                var result = {
                    horizontal:Math.abs(axis0.y)<1e-6 && Math.abs(axis1.y)<1e-6,
                    perpendicular:Math.abs(axis0.dot(axis1))<1e-6
                };
                var qDown = key('keydown','KeyQ',false);
                var qRepeat = key('keydown','KeyQ',true);
                var qUp = key('keyup','KeyQ',false);
                result.q = qDown && qRepeat && qUp && !P.state.active &&
                    R.heldToolMeshes.right === roll && counts.down===0 && counts.up===0;

                P.start('right');
                if (!P.state.active || !P.state.valid || !P.state.ghost.visible)
                    return {err:'commit placement not ready', rotation:result};
                var eDown = key('keydown','KeyE',false);
                var committed = !P.state.active && !R.heldToolMeshes.right;
                var eRepeat = key('keydown','KeyE',true);
                var eUp = key('keyup','KeyE',false);
                result.e = committed && eDown && eRepeat && eUp &&
                    counts.down===0 && counts.up===0;

                // A second keyup must propagate: the suppression latch is cleared.
                var extra = new KeyboardEvent('keyup', {
                    code:'KeyE', key:'e', bubbles:true, cancelable:true
                });
                // Dispatch normally; the original game handler may also receive it.
                document.dispatchEvent(extra);
                result.released = counts.up === 1;
                result.counts = counts;
                return result;
            } finally {
                document.removeEventListener('keydown', down);
                document.removeEventListener('keyup', up);
                if (P.state.active) P.cancel();
            }
        })()`);
        const j = r.result && r.result.value;
        ck(j && !j.err, 'J. setup: ' + JSON.stringify(j || r.exceptionDetails || null));
        ck(j && j.horizontal && j.perpendicular, 'J. lying roll axis turns 90 degrees');
        ck(j && j.q, 'J. Q cancel consumes down, repeat and up');
        ck(j && j.e, 'J. E commit consumes down, repeat and up');
        ck(j && j.released, 'J. keyup suppression clears after release');
        } catch (err) {
            // Провал обязан быть виден в stdout сразу, а не только в счётчике в конце.
            ck(false, 'ИСКЛЮЧЕНИЕ в теле теста: ' + (err && (err.message || String(err))));
        }

        // ==========================================
        // TEARDOWN
        // ==========================================
        try {
            const td = await evaluate(`(function(){
                var R = window.GameRenderer, GD = window.GameData;
                if (window.Placement && window.Placement.state.active) window.Placement.cancel();
                var FIXED = { wallpaper:1, exit:1, sink:1, tap_valve:1, spill:1, surface:1, glued_wallpaper:1 };
                var n = 0;
                for (var i = 0; i < R.interactableObjects.length; i++) {
                    var o = R.interactableObjects[i], u = o.userData || {};
                    if (!u.type || FIXED[u.type] || u.isGhost) continue;
                    if (u.isHeld) { for (var s in R.heldToolMeshes) { if (R.heldToolMeshes[s] === o) R.detachToolToGround(s); } }
                    u.isCarried = false;
                    delete u._v6up; delete u._v6low;
                    o.position.y = (u.restY || 0) + 0.001;
                    o.rotation.set(u.isFlat ? Math.PI/2 : 0, 0, 0);
                    if (u.velocity) u.velocity.set(0,0,0);
                    if (u._sleep) { u._sleep.asleep = false; u._sleep.still = 0; }
                    u._aabb = null;
                    n++;
                }
                return n;
            })()`);
            console.log('TEARDOWN: сброшено предметов: ' + td.result.value);
        } catch (err) { console.log('TEARDOWN FAIL', err.message); }

        // ==========================================
        // ОШИБКИ КОНСОЛИ + ИТОГ
        // ==========================================
        ck(errors.length === 0, 'ошибок в консоли: ' + errors.length + (errors.length ? ' → ' + errors.slice(0, 4).join(' | ') : ''));
        ck(exceptions.length === 0, 'необработанных исключений: ' + exceptions.length + (exceptions.length ? ' → ' + exceptions.slice(0, 3).join(' | ') : ''));

        console.log(out.join('\n'));
        console.log('\n--- логи консоли (' + logs.length + ') ---');
        console.log(logs.slice(0, 15).join('\n') || '(пусто)');
        const failed = out.filter(l => l.startsWith('ОТКАЗ')).length;
        console.log('\nИтог: ' + (failed === 0 ? 'все проверки v6 пройдены' : failed + ' проверок провалено'));
        ws.close();
        process.exit(failed ? 1 : 0);
    };

    ws.onerror = (e) => { console.log('WS error', e.message); process.exit(2); };
    setTimeout(() => { console.log('ТАЙМАУТ'); process.exit(3); }, 300000);
})();
