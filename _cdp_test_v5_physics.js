/* CDP-тест v5: физика — опора, solver по 3 осям, sleeping, аллокации.
   A. 0 пар с пересечением AABB после 300 кадров покоя
   B. 0 предметов с box.min.y ниже опоры > 0.005
   C. 0 предметов за границами комнаты по AABB
   D. спящие: 0 изменений позиции/кватерниона за 100 кадров
   E. куча из 5 предметов в одну точку → 0 пересечений через 2 сек, все на полу, ни один выше 1.0 м
   F. нож и рулетка падают и спят
   G. аллокации: < 10 vec3, 0 Box3, 0 Quaternion за кадр в покое; спят все 17/17 (строгий G)
   H. ЦМ канистры смещается при наклоне, comOffset.y < 0 при заполнении
   I. канистра на ребре: без NaN, ось падения строго горизонтальна (y==0)
   J. пятно контакта обрезано AABB опоры (опора меньше основания)
   K. полная канистра устойчивее пустой (ЦМ ниже, запас до края пятна больше)
   L. на границе устойчивости нет дрожания: <= 2 стартов падения за 180 кадров; max |Δугла| за кадр < 2.0°
*/

async function findPage() {
    const json = await fetch('http://127.0.0.1:9222/json').then(r => r.json());
    const page = json.find(p => p.type === 'page' && p.url.includes('index.html'));
    if (!page) throw new Error('page not found');
    return page.webSocketDebuggerUrl;
}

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
        // Фикс flaky: ждём полной загрузки игры поллингом вместо фиксированных 5 с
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
        // A–D: после 300 кадров покоя
        // ==========================================
        let r = await evaluate(`(function(){
            var R = window.GameRenderer, D = window.GameData;
            function frames(n) {
                return new Promise(function(resolve){
                    var k = 0;
                    (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                });
            }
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
                var res = { total: items.length, overlaps: 0, overlapSample: [], below: 0, belowSample: [], outOfRoom: 0, outSample: [] };
                var i, j;
                for (i = 0; i < items.length; i++) {
                    for (j = i + 1; j < items.length; j++) {
                        var A = boxes[i], B = boxes[j];
                        var ox = Math.min(A.max.x, B.max.x) - Math.max(A.min.x, B.min.x);
                        var oy = Math.min(A.max.y, B.max.y) - Math.max(A.min.y, B.min.y);
                        var oz = Math.min(A.max.z, B.max.z) - Math.max(A.min.z, B.min.z);
                        if (ox > 1e-3 && oy > 1e-3 && oz > 1e-3) {
                            res.overlaps++;
                            if (res.overlapSample.length < 6) res.overlapSample.push(
                                (items[i].userData.type||'?') + ' x ' + (items[j].userData.type||'?') +
                                ' ox=' + ox.toFixed(3) + ' oy=' + oy.toFixed(3) + ' oz=' + oz.toFixed(3));
                        }
                    }
                }
                for (i = 0; i < items.length; i++) {
                    var o2 = items[i], b = boxes[i];
                    var sup = R.findSupport(o2.position.x, o2.position.z, b.max.y + 0.05, o2, 3.0);
                    if (b.min.y < sup.y - 0.005) {
                        res.below++;
                        if (res.belowSample.length < 6) res.belowSample.push((o2.userData.type||'?') + ' minY=' + b.min.y.toFixed(3) + ' sup=' + sup.y.toFixed(3));
                    }
                }
                var halfW = D.world.roomWidth / 2, halfD = D.world.roomDepth / 2;
                for (i = 0; i < items.length; i++) {
                    var b2 = boxes[i];
                    if (b2.min.x < -halfW - 0.001 || b2.max.x > halfW + 0.001 || b2.min.z < -halfD - 0.001 || b2.max.z > halfD + 0.001) {
                        res.outOfRoom++;
                        if (res.outSample.length < 6) res.outSample.push((items[i].userData.type||'?') + ' x[' + b2.min.x.toFixed(2) + ',' + b2.max.x.toFixed(2) + '] z[' + b2.min.z.toFixed(2) + ',' + b2.max.z.toFixed(2) + ']');
                    }
                }
                // D: спящие за 100 кадров
                var asleep = [], awake = 0;
                for (i = 0; i < items.length; i++) {
                    var u2 = items[i].userData;
                    if (u2._sleep && u2._sleep.asleep) asleep.push(items[i]);
                    else awake++;
                }
                var snap = asleep.map(function(o){ return { o: o, p: o.position.clone(), q: o.quaternion.clone() }; });
                return frames(100).then(function(){
                    var moved = 0, movedSample = [];
                    for (var s = 0; s < snap.length; s++) {
                        var dp = snap[s].o.position.distanceTo(snap[s].p);
                        var dq = Math.abs(snap[s].o.quaternion.dot(snap[s].q));
                        if (dp > 1e-4 || dq < 1 - 1e-4) {
                            moved++;
                            if (movedSample.length < 6) movedSample.push((snap[s].o.userData.type||'?') + ' dp=' + dp.toFixed(6) + ' dq=' + (1-dq).toFixed(6));
                        }
                    }
                    res.asleep = asleep.length;
                    res.awake = awake;
                    res.asleepMoved = moved;
                    res.asleepMovedSample = movedSample;
                    return res;
                });
            });
        })()`);

        let a = r.result.value;
        ck(a.overlaps === 0, 'A. пересечения AABB после 300 кадров: ' + a.overlaps + (a.overlapSample.length ? ' → ' + a.overlapSample.join(' | ') : ''));
        ck(a.below === 0, 'B. предметов ниже опоры: ' + a.below + (a.belowSample.length ? ' → ' + a.belowSample.join(' | ') : ''));
        ck(a.outOfRoom === 0, 'C. предметов за границами комнаты: ' + a.outOfRoom + (a.outSample.length ? ' → ' + a.outSample.join(' | ') : ''));
        ck(a.asleepMoved === 0, 'D. спящих сдвинулось за 100 кадров: ' + a.asleepMoved + ' из ' + a.asleep + (a.asleepMovedSample.length ? ' → ' + a.asleepMovedSample.join(' | ') : ''));
        ck(a.asleep > 0, 'D. спящих предметов: ' + a.asleep + ' из ' + a.total + ' (бодрствуют: ' + a.awake + ')');

        // ==========================================
        // E: куча из 5 предметов в одну точку
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer;
            function frames(n) {
                return new Promise(function(resolve){
                    var k = 0;
                    (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                });
            }
            var FIXED = { wallpaper:1, exit:1, sink:1, tap_valve:1, spill:1, surface:1, glued_wallpaper:1 };
            var pool = [];
            for (var i = 0; i < R.interactableObjects.length; i++) {
                var o = R.interactableObjects[i], u = o.userData || {};
                if (!u.type || FIXED[u.type] || u.isGhost || u.isCarried || u.isHeld) continue;
                pool.push(o);
                if (pool.length >= 5) break;
            }
            for (var p = 0; p < pool.length; p++) {
                var o2 = pool[p], u2 = o2.userData;
                o2.position.set(0, 0.5, 0);
                if (u2.velocity) u2.velocity.set(0, 0, 0);
                R.wakeItem(o2);
            }
            return frames(120).then(function(){
                var boxes = [], types = [];
                for (var p = 0; p < pool.length; p++) {
                    pool[p].updateMatrixWorld();
                    boxes.push(new THREE.Box3().setFromObject(pool[p]));
                    types.push(pool[p].userData.type || '?');
                }
                var overlaps = 0, sample = [];
                for (var i = 0; i < boxes.length; i++) for (var j = i + 1; j < boxes.length; j++) {
                    var A = boxes[i], B = boxes[j];
                    var ox = Math.min(A.max.x, B.max.x) - Math.max(A.min.x, B.min.x);
                    var oy = Math.min(A.max.y, B.max.y) - Math.max(A.min.y, B.min.y);
                    var oz = Math.min(A.max.z, B.max.z) - Math.max(A.min.z, B.min.z);
                    if (ox > 1e-3 && oy > 1e-3 && oz > 1e-3) {
                        overlaps++;
                        if (sample.length < 5) sample.push(types[i] + ' x ' + types[j] + ' ox=' + ox.toFixed(3) + ' oy=' + oy.toFixed(3) + ' oz=' + oz.toFixed(3));
                    }
                }
                var onFloor = 0, maxY = 0, details = [];
                for (var i = 0; i < boxes.length; i++) {
                    if (boxes[i].min.y <= 0.06) onFloor++;
                    if (boxes[i].max.y > maxY) maxY = boxes[i].max.y;
                    details.push(types[i] + ' minY=' + boxes[i].min.y.toFixed(3) + ' maxY=' + boxes[i].max.y.toFixed(3));
                }
                return { count: pool.length, overlaps: overlaps, sample: sample, onFloor: onFloor, maxY: +maxY.toFixed(3), details: details };
            });
        })()`);

        let e = r.result.value;
        ck(e.overlaps === 0, 'E. куча из ' + e.count + ' в точку → пересечений: ' + e.overlaps + (e.sample.length ? ' → ' + e.sample.join(' | ') : ''));
        ck(e.onFloor === e.count, 'E. на полу: ' + e.onFloor + '/' + e.count + ' → ' + e.details.join(' | '));
        ck(e.maxY <= 1.0, 'E. ни один выше 1.0 м: maxY=' + e.maxY);

        // ==========================================
        // F: нож и рулетка падают и спят
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer;
            function frames(n) {
                return new Promise(function(resolve){
                    var k = 0;
                    (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                });
            }
            var knife = null, tape = null;
            for (var i = 0; i < R.interactableObjects.length; i++) {
                var u = R.interactableObjects[i].userData || {};
                if (u.type === 'knife' && !knife) knife = R.interactableObjects[i];
                if (u.type === 'tape_measure' && !tape) tape = R.interactableObjects[i];
            }
            if (!knife || !tape) return { error: 'knife/tape not found', knife: !!knife, tape: !!tape };
            var phys = { knife: R.isPhysicalType('knife'), tape: R.isPhysicalType('tape_measure') };
            var g = { knife: R.getGeom('knife'), tape: R.getGeom('tape_measure') };
            knife.position.set(1.5, 1.2, 1.0);
            tape.position.set(-1.5, 1.2, 1.0);
            if (knife.userData.velocity) knife.userData.velocity.set(0,0,0);
            if (tape.userData.velocity) tape.userData.velocity.set(0,0,0);
            R.wakeItem(knife); R.wakeItem(tape);
            var y0 = { knife: knife.position.y, tape: tape.position.y };
            return frames(200).then(function(){
                return {
                    phys: phys, geom: g, y0: y0,
                    knifeY: +knife.position.y.toFixed(3),
                    tapeY: +tape.position.y.toFixed(3),
                    knifeAsleep: !!(knife.userData._sleep && knife.userData._sleep.asleep),
                    tapeAsleep: !!(tape.userData._sleep && tape.userData._sleep.asleep),
                    knifeFell: knife.position.y < y0.knife - 0.5,
                    tapeFell: tape.position.y < y0.tape - 0.5
                };
            });
        })()`);

        let f = r.result.value;
        if (f.error) {
            ck(false, 'F. ' + f.error + ' (knife:' + f.knife + ' tape:' + f.tape + ')');
        } else {
            ck(f.phys.knife && f.phys.tape, 'F. knife/tape_measure в physicalTypes: ' + f.phys.knife + '/' + f.phys.tape);
            ck(f.geom.knife && f.geom.knife.radius === 0.12, 'F. geoms.knife: radius=' + (f.geom.knife && f.geom.knife.radius) + ' topY=' + (f.geom.knife && f.geom.knife.topY));
            ck(f.geom.tape && f.geom.tape.radius === 0.08, 'F. geoms.tape_measure: radius=' + (f.geom.tape && f.geom.tape.radius) + ' topY=' + (f.geom.tape && f.geom.tape.topY));
            ck(f.knifeFell && f.tapeFell, 'F. упали: нож ' + f.y0.knife + '→' + f.knifeY + ', рулетка ' + f.y0.tape + '→' + f.tapeY);
            ck(f.knifeAsleep && f.tapeAsleep, 'F. уснули: нож=' + f.knifeAsleep + ' рулетка=' + f.tapeAsleep);
        }

        // ==========================================
        // G: аллокации в покое
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer;
            function frames(n) {
                return new Promise(function(resolve){
                    var k = 0;
                    (function step(){ if (++k >= n) return resolve(); requestAnimationFrame(step); })();
                });
            }
            // прогрев: дать сцене устояться после E/F
            return frames(150).then(function(){
                var cB = 0, cV = 0, cQ = 0;
                var oB = THREE.Box3, oV = THREE.Vector3, oQ = THREE.Quaternion;
                THREE.Box3 = function(){ cB++; return new oB(); };
                THREE.Vector3 = function(){ cV++; return new oV(); };
                THREE.Quaternion = function(){ cQ++; return new oQ(); };
                return frames(100).then(function(){
                    THREE.Box3 = oB; THREE.Vector3 = oV; THREE.Quaternion = oQ;
                    var asleep = 0, total = 0, awakeList = [];
                    var FIXED = { wallpaper:1, exit:1, sink:1, tap_valve:1, spill:1, surface:1, glued_wallpaper:1 };
                    for (var i = 0; i < R.interactableObjects.length; i++) {
                        var o = R.interactableObjects[i], u = o.userData || {};
                        if (!u.type || FIXED[u.type] || u.isGhost || u.isCarried || u.isHeld) continue;
                        total++;
                        if (u._sleep && u._sleep.asleep) asleep++;
                        else awakeList.push((u.type||'?') + (u.name?'/'+u.name:'') + ' y=' + o.position.y.toFixed(3) + ' still=' + (u._sleep ? Math.round(u._sleep.still||0) : 'no'));
                    }
                    return { box3: cB, vec3: cV, quat: cQ, awakeList: awakeList,
                        vec3PerFrame: +(cV/100).toFixed(2), box3PerFrame: +(cB/100).toFixed(2), quatPerFrame: +(cQ/100).toFixed(2),
                        asleep: asleep, total: total };
                });
            });
        })()`);

        let g = r.result.value;
        ck(g.vec3PerFrame < 10, 'G. Vector3/кадр: ' + g.vec3PerFrame + ' (цель < 10)');
        ck(g.box3PerFrame === 0, 'G. Box3/кадр: ' + g.box3PerFrame + ' (цель 0)');
        ck(g.quatPerFrame === 0, 'G. Quaternion/кадр: ' + g.quatPerFrame + ' (цель 0)');
        ck(g.total - g.asleep === 0, 'G. спят все: ' + g.asleep + '/' + g.total + (g.awakeList && g.awakeList.length ? ' → ' + g.awakeList.join(' | ') : ''));

        // ==========================================
        // H. Наклон канистры: ЦМ сдвигается при наклоне
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer;
            function frames(n) { return new Promise(function(resolve){ var k=0; (function step(){ if(++k>=n) return resolve(); requestAnimationFrame(step); })(); }); }
            return frames(20).then(function(){
                R.addCanister(0, 0, 'glue_can', 'CAN_H', 0xffffff, 0x222222);
                var can;
                for (var i=R.interactableObjects.length-1;i>=0;i--){ var u=R.interactableObjects[i].userData||{}; if(u.name==='CAN_H'){ can=R.interactableObjects[i]; break; } }
                if (!can) return { err:'no can' };
                var ud = can.userData;
                ud.volume = 5; ud.capacity = 5;
                can.position.set(0, 0.15, 0); can.rotation.set(0, 0, 0); can.updateMatrixWorld(true);
                R.updateComOffset(can);
                var comUp = R.getCOM(can).clone();
                var offUp = ud.comOffset ? ud.comOffset.y : null;
                can.rotation.set(0, 0, Math.PI/2); can.updateMatrixWorld(true);
                var comSide = R.getCOM(can).clone();
                var dx = comSide.x - comUp.x, dz = comSide.z - comUp.z;
                return { dx:+dx.toFixed(4), shift:+(dx*dx+dz*dz).toFixed(5), offUp:offUp, comUpY:+comUp.y.toFixed(4), comSideY:+comSide.y.toFixed(4) };
            });
        })()`);

        let h = r.result.value;
        ck(h && h.shift > 0.0005, 'H. ЦМ сдвинулся при наклоне (shift>0.0005): shift=' + (h && h.shift) + ' dx=' + (h && h.dx) + (h && h.err ? ' err=' + h.err : ''));
        ck(h && h.offUp !== null && h.offUp < 0, 'H. comOffset.y вниз при заполнении: offUp=' + (h && h.offUp));
        ck(h && h.comSideY < h.comUpY, 'H. ЦМ опустился после завала: up=' + (h && h.comUpY) + ' side=' + (h && h.comSideY));

        // ==========================================
        // I. Канистра на ребре: без NaN, ось падения горизонтальна
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer;
            function frames(n) { return new Promise(function(resolve){ var k=0; (function step(){ if(++k>=n) return resolve(); requestAnimationFrame(step); })(); }); }
            return frames(20).then(function(){
                R.addCanister(0, 0, 'glue_can', 'CAN_I', 0xffffff, 0x222222);
                var can;
                for (var i=R.interactableObjects.length-1;i>=0;i--){ var u=R.interactableObjects[i].userData||{}; if(u.name==='CAN_I'){ can=R.interactableObjects[i]; break; } }
                if (!can) return { err:'no can' };
                var ud = can.userData;
                ud.volume = 2.5; ud.capacity = 5; R.updateComOffset(can);
                can.position.set(0, 0.15 * Math.sin(Math.PI/2 - 0.15), 0);
                can.rotation.set(0, 0, Math.PI/2 - 0.15); can.updateMatrixWorld(true);
                ud._tip = null; ud._tipCool = 0; ud._tipAxes = [];
                if (ud._sleep) ud._sleep.asleep = false;
                ud._watchQ = can.quaternion.clone(); ud._watchT = performance.now();
                // Trace starts without changing physics or test thresholds.
                var trace = [], previousTip = null;
                function sample() {
                    var tip = ud._tip;
                    if (tip && tip !== previousTip) {
                        var box = new THREE.Box3().setFromObject(can);
                        var sup = R.findSupport(
                            can.position.x, can.position.z,
                            box.max.y, can, 2, box.min.y + 0.02
                        );
                        var owner = sup.hitObject ? R.ownerItem(sup.hitObject) : null;
                        trace.push({
                            elapsedMs: Math.round(performance.now() - traceStart),
                            position: can.position.toArray(),
                            phi: tip.phi,
                            pivot: [tip.px, tip.py, tip.pz],
                            supportId: owner ? owner.id : null,
                            supportName: owner ? owner.userData.name : null,
                            supportY: sup.y,
                            bottom: box.min.y
                        });
                    }
                    previousTip = tip;
                }
                var traceStart = performance.now();
                return new Promise(function(resolve) {
                    var frame = 0;
                    function step() {
                        sample();
                        if (++frame >= 240) resolve();
                        else requestAnimationFrame(step);
                    }
                    requestAnimationFrame(step);
                }).then(function(){
                    var q = can.quaternion;
                    var nan = [q.x,q.y,q.z,q.w,can.position.x,can.position.y,can.position.z].some(function(v){ return !isFinite(v); });
                    var axes = ud._tipAxes || [];
                    var allY0 = axes.every(function(a){ return Math.abs(a.y) < 1e-6; });
                    return {
                        nan:nan, hasAxes:axes.length>0, allY0:allY0,
                        count:axes.length,
                        lastAxis:axes.length?axes[axes.length-1]:null,
                        finalPosition:can.position.toArray(),
                        finalQuaternion:can.quaternion.toArray(),
                        asleep:!!(ud._sleep && ud._sleep.asleep),
                        activeTip:!!ud._tip,
                        trace:trace
                    };
                });
            });
        })()`);

        let ir = r.result.value;
        ck(ir && !ir.nan, 'I. нет NaN в трансформации: ' + JSON.stringify(ir));
        ck(ir && ir.hasAxes, 'I. падение началось (журнал осей непуст): count=' + (ir && ir.count));
        ck(ir && ir.hasAxes && ir.allY0, 'I. ось падения горизонтальна (y==0): last=' + JSON.stringify(ir && ir.lastAxis));

        // ==========================================
        // J. Опора меньше основания: пятно обрезано AABB опоры
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer;
            function frames(n) { return new Promise(function(resolve){ var k=0; (function step(){ if(++k>=n) return resolve(); requestAnimationFrame(step); })(); }); }
            return frames(20).then(function(){
                var sup = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
                sup.position.set(0, 0.1, 0);
                sup.userData = { type:'testSup', interactive:true };
                R.scene.add(sup); R.interactableObjects.push(sup);
                sup.updateMatrixWorld(true);
                var top = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.5), new THREE.MeshBasicMaterial());
                top.position.set(0, 0.25, 0);
                top.userData = { type:'testTop', interactive:true, velocity:new THREE.Vector3(0,0,0) };
                R.scene.add(top); R.interactableObjects.push(top);
                top.updateMatrixWorld(true);
                var supInfo = { y: 0.2, isFloor: false, hitObject: sup };
                var patch = R.getContactPatch(top, 0.2, supInfo);
                var raw = R.convexHull2D(R.getFootPoints(top, 0.2));
                var out = { n: patch.length, area: +R.hullArea2D(patch).toFixed(4), rawN: raw.length, rawArea: +R.hullArea2D(raw).toFixed(4) };
                var ia = R.interactableObjects.indexOf(sup); if (ia >= 0) R.interactableObjects.splice(ia, 1);
                var ib = R.interactableObjects.indexOf(top); if (ib >= 0) R.interactableObjects.splice(ib, 1);
                R.scene.remove(sup); R.scene.remove(top);
                return out;
            });
        })()`);

        let jr = r.result.value;
        ck(jr && jr.rawArea > 0.2, 'J. без опоры пятно = всё основание: rawArea=' + (jr && jr.rawArea) + ' n=' + (jr && jr.rawN));
        ck(jr && jr.area > 0.035 && jr.area < 0.045, 'J. пятно обрезано опорой 0.2x0.2 (~0.04): area=' + (jr && jr.area) + ' n=' + (jr && jr.n));
        ck(jr && jr.area < jr.rawArea, 'J. обрезка уменьшила пятно: ' + (jr && jr.rawArea) + ' -> ' + (jr && jr.area));

        // ==========================================
        // ==========================================
        // K. Полная канистра устойчивее пустой (статика ЦМ)
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer;
            function frames(n) { return new Promise(function(resolve){ var k=0; (function step(){ if(++k>=n) return resolve(); requestAnimationFrame(step); })(); }); }
            return frames(20).then(function(){
                R.addCanister(-2, 0, 'glue_can', 'CAN_E', 0xffffff, 0x222222);
                R.addCanister(2, 0, 'glue_can', 'CAN_F', 0xffffff, 0x222222);
                var empty = null, full = null;
                for (var i=R.interactableObjects.length-1;i>=0;i--){ var u=R.interactableObjects[i].userData||{}; if(u.name==='CAN_E') empty=R.interactableObjects[i]; if(u.name==='CAN_F') full=R.interactableObjects[i]; }
                if (!empty || !full) return { err:'no cans' };
                empty.userData.volume = 0; empty.userData.capacity = 5; R.updateComOffset(empty);
                full.userData.volume = 5;  full.userData.capacity = 5; R.updateComOffset(full);
                var ang = 40 * Math.PI/180;
                // ставим канистры на ребро (низ точки касаются пола)
                [empty, full].forEach(function(c){ c.position.set(c.position.x, 0.15 * Math.sin(ang), 0); c.rotation.set(0, 0, ang); c.updateMatrixWorld(true); });
                // статический запас: margin = cm.x - pivotX, pivotX = X - 0.15*cos(ang)
                function margin(c) {
                    var cm = R.getCOM(c).clone();
                    var pivotX = c.position.x - 0.15 * Math.cos(ang);
                    var m = +(cm.x - pivotX).toFixed(4);
                    return { margin: m, comX: +cm.x.toFixed(4), comY: +cm.y.toFixed(4) };
                }
                return { e: margin(empty), f: margin(full) };
            });
        })()`);

        let kr = r.result.value;
        ck(kr && kr.e && kr.f && !(kr.e || kr.f).err, 'K. канистры созданы: ' + JSON.stringify(kr));
        ck(kr && kr.f.comY < kr.e.comY, 'K. ЦМ полной ниже: empty=' + (kr&&kr.e&&kr.e.comY) + ' full=' + (kr&&kr.f&&kr.f.comY));
        ck(kr && kr.f.margin > kr.e.margin, 'K. запас полной больше: empty=' + (kr&&kr.e&&kr.e.margin) + ' full=' + (kr&&kr.f&&kr.f.margin));
        ck(kr && kr.e.margin < 0 && kr.f.margin > 0, 'K. при 40° пустая падает (margin<0), полная стоит (margin>0): empty=' + (kr&&kr.e&&kr.e.margin) + ' full=' + (kr&&kr.f&&kr.f.margin));

        // ==========================================
        // L. На границе устойчивости: без дрожания и самопроизвольного вращения
        // ==========================================
        r = await evaluate(`(function(){
            var R = window.GameRenderer;
            function frames(n) { return new Promise(function(resolve){ var k=0; (function step(){ if(++k>=n) return resolve(); requestAnimationFrame(step); })(); }); }
            return frames(20).then(function(){
                R.addCanister(-3, 2, 'glue_can', 'CAN_L', 0xffffff, 0x222222);
                var can;
                for (var i=R.interactableObjects.length-1;i>=0;i--){ var u=R.interactableObjects[i].userData||{}; if(u.name==='CAN_L'){ can=R.interactableObjects[i]; break; } }
                if (!can) return { err:'no can' };
                can.userData.volume = 2.5; can.userData.capacity = 5; R.updateComOffset(can);
                var ang = 0.08;
                can.position.set(-3, 0.15 * Math.sin(ang), 2);
                can.rotation.set(0, 0, ang); can.updateMatrixWorld(true);
                can.userData._tip = null; can.userData._tipCool = 0;
                if (can.userData._sleep) can.userData._sleep.asleep = false;
                can.userData._watchQ = can.quaternion.clone(); can.userData._watchT = performance.now();
                var q0 = can.quaternion.clone(); var p0 = can.position.clone();
                var origAT = R.applyTipping;
                var cnt = { v: 0 };
                var prevQ = can.quaternion.clone();
                var maxDeltaDeg = 0;
                R.applyTipping = function(){
                    var before = !!can.userData._tip;
                    origAT.call(R);
                    if (can.userData._tip && !before) cnt.v++;
                    var q = can.quaternion;
                    var d = Math.abs(q.dot(prevQ));
                    var deltaDeg = 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI;
                    if (deltaDeg > maxDeltaDeg) maxDeltaDeg = deltaDeg;
                    prevQ.copy(q);
                };
                return frames(180).then(function(){
                    R.applyTipping = origAT;
                    var q = can.quaternion;
                    var nan = [q.x,q.y,q.z,q.w,can.position.x,can.position.y,can.position.z].some(function(v){ return !isFinite(v); });
                    var dq = Math.abs(q.dot(q0));
                    return { starts: cnt.v, nan: nan, dp: +can.position.distanceTo(p0).toFixed(5), rot: +(1-dq).toFixed(6), maxDeltaDeg: +maxDeltaDeg.toFixed(4), asleep: !!(can.userData._sleep && can.userData._sleep.asleep) };
                });
            });
        })()`);

        let lr = r.result.value;
        ck(lr && lr.starts <= 2, 'L. нет дрожания: стартов падения <= 2 за 180 кадров: starts=' + (lr && lr.starts) + (lr && lr.err ? ' err=' + lr.err : ''));
        ck(lr && !lr.nan, 'L. нет NaN: ' + JSON.stringify(lr));
        ck(lr && lr.rot < 1e-4, 'L. в покое не вращается: dQ=' + (lr && lr.rot) + ' dp=' + (lr && lr.dp) + ' asleep=' + (lr && lr.asleep));
        ck(lr && lr.maxDeltaDeg < 2.0, 'L. max Δугла за кадр < 2.0°: maxDeltaDeg=' + (lr && lr.maxDeltaDeg) + '°');

        } catch (err) {
            // Провал обязан быть виден: раньше исключение внутри evaluate
            // обрывало вывод и «Итог: N провалено» печаталось без строки ОТКАЗ.
            ck(false, 'ИСКЛЮЧЕНИЕ в теле теста: ' + (err && (err.message || String(err))));
        }

        // ==========================================
        // TEARDOWN
        // ==========================================
        try {
            const td = await evaluate(`(function(){
                var R = window.GameRenderer;
                var FIXED = { wallpaper:1, exit:1, sink:1, tap_valve:1, spill:1, surface:1, glued_wallpaper:1 };
                var n = 0;
                for (var i = 0; i < R.interactableObjects.length; i++) {
                    var o = R.interactableObjects[i], u = o.userData || {};
                    if (!u.type || FIXED[u.type] || u.isGhost) continue;
                    if (u.isHeld) { for (var s in R.heldToolMeshes) { if (R.heldToolMeshes[s] === o) R.detachToolToGround(s); } }
                    u.isCarried = false;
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
        // ОШИБКИ КОНСОЛИ
        // ==========================================
        ck(errors.length === 0, 'ошибок в консоли: ' + errors.length + (errors.length ? ' → ' + errors.slice(0, 4).join(' | ') : ''));
        ck(exceptions.length === 0, 'необработанных исключений: ' + exceptions.length + (exceptions.length ? ' → ' + exceptions.slice(0, 3).join(' | ') : ''));

        console.log(out.join('\n'));
        console.log('\n--- логи консоли (' + logs.length + ') ---');
        console.log(logs.slice(0, 15).join('\n') || '(пусто)');
        const failed = out.filter(l => l.startsWith('ОТКАЗ')).length;
        console.log('\nИтог: ' + (failed === 0 ? 'все проверки v5 пройдены' : failed + ' проверок провалено'));
        ws.close();
        process.exit(failed ? 1 : 0);
    };

    ws.onerror = (e) => { console.log('WS error', e.message); process.exit(2); };
    setTimeout(() => { console.log('ТАЙМАУТ'); process.exit(3); }, 120000);
})();
