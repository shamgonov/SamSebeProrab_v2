/* Baseline физики: замер ДО фикса. Временный диагностический скрипт. */
const WS = 'ws://127.0.0.1:9222/devtools/page/7C210DC112E727DAD8F881A1A8B58C3D';
const ws = new WebSocket(WS);
let id = 0;
const pending = new Map();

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
    }
};

const PROBE = `
(function() {
    var R = window.GameRenderer, D = window.GameData;
    function frames(n, cb) {
        var k = 0;
        (function step() {
            if (++k >= n) return cb();
            requestAnimationFrame(step);
        })();
    }
    function collect() {
        var items = [], boxes = [];
        for (var i = 0; i < R.interactableObjects.length; i++) {
            var o = R.interactableObjects[i], u = o.userData || {};
            if (u.isGhost || u.isCarried || u.isHeld || u.isDebris) continue;
            if (u.type === 'wallpaper' || u.type === 'exit' || u.type === 'sink' || u.type === 'tap_valve' || u.type === 'spill' || u.type === 'surface') continue;
            o.updateMatrixWorld();
            items.push(o);
            boxes.push(new THREE.Box3().setFromObject(o));
        }
        return { items: items, boxes: boxes };
    }

    return new Promise(function (resolve) {
        // ПРОГРЕВ 300 кадров — предметы падают и успокаиваются
        frames(300, function () {
            var out = {};
            var c = collect();
            var items = c.items, boxes = c.boxes;
            out.itemsTotal = items.length;

            var overlapPairs = 0, details = [];
            for (var i = 0; i < items.length; i++) {
                for (var j = i + 1; j < items.length; j++) {
                    var A = boxes[i], B = boxes[j];
                    var ox = Math.min(A.max.x, B.max.x) - Math.max(A.min.x, B.min.x);
                    var oy = Math.min(A.max.y, B.max.y) - Math.max(A.min.y, B.min.y);
                    var oz = Math.min(A.max.z, B.max.z) - Math.max(A.min.z, B.min.z);
                    if (ox > 0.001 && oy > 0.001 && oz > 0.001) {
                        overlapPairs++;
                        if (details.length < 10) details.push((items[i].userData.type||'?') + ' x ' + (items[j].userData.type||'?') +
                            ' ox=' + ox.toFixed(3) + ' oy=' + oy.toFixed(3) + ' oz=' + oz.toFixed(3));
                    }
                }
            }
            out.overlapPairs = overlapPairs; out.overlapSample = details;

            var belowSupport = 0, belowDetails = [];
            for (var i = 0; i < items.length; i++) {
                var o = items[i], b = boxes[i];
                var sup = R.findSupport(o.position.x, o.position.z, b.max.y + 0.1, o, 3.0);
                if (b.min.y < sup.y - 0.005) {
                    belowSupport++;
                    if (belowDetails.length < 10) belowDetails.push((o.userData.type||'?') + ' minY=' + b.min.y.toFixed(3) + ' sup=' + sup.y.toFixed(3));
                }
            }
            out.belowSupport = belowSupport; out.belowSample = belowDetails;

            var halfW = D.world.roomWidth / 2, halfD = D.world.roomDepth / 2;
            var outOfRoom = 0, outDetails = [];
            for (var i = 0; i < items.length; i++) {
                var b = boxes[i], o = items[i];
                if (b.min.x < -halfW - 0.001 || b.max.x > halfW + 0.001 || b.min.z < -halfD - 0.001 || b.max.z > halfD + 0.001) {
                    outOfRoom++;
                    if (outDetails.length < 10) outDetails.push((o.userData.type||'?') + ' x[' + b.min.x.toFixed(2) + ',' + b.max.x.toFixed(2) + '] z[' + b.min.z.toFixed(2) + ',' + b.max.z.toFixed(2) + ']');
                }
            }
            out.outOfRoom = outOfRoom; out.outSample = outDetails;

            // Движение в покое
            var snap = items.map(function(o){ return { p: o.position.clone(), q: o.quaternion.clone(), t: o.userData.type }; });
            frames(100, function () {
                var moving = 0, movingDetails = [];
                for (var i = 0; i < items.length; i++) {
                    var dp = items[i].position.distanceTo(snap[i].p);
                    var dq = 1 - Math.abs(items[i].quaternion.dot(snap[i].q));
                    if (dp > 1e-4 || dq > 1e-4) {
                        moving++;
                        if (movingDetails.length < 10) movingDetails.push((snap[i].t||'?') + ' dp=' + dp.toFixed(5) + ' dq=' + dq.toFixed(5));
                    }
                }
                out.movingInRest = moving; out.movingSample = movingDetails;

                // Аллокации за 100 кадров
                var cB = { box3: 0, vec3: 0, quat: 0 };
                var origBox3 = THREE.Box3, origVec3 = THREE.Vector3, origQuat = THREE.Quaternion;
                THREE.Box3 = function() { cB.box3++; return new origBox3(); };
                THREE.Vector3 = function() { cB.vec3++; return new origVec3(); };
                THREE.Quaternion = function() { cB.quat++; return new origQuat(); };
                frames(100, function () {
                    THREE.Box3 = origBox3; THREE.Vector3 = origVec3; THREE.Quaternion = origQuat;
                    out.alloc100 = cB;
                    out.deadMethodsPresent = ['applyTipping','separateItems','clampAllItems','updateCarriedMaterials','resolveCollisionsXZ','resolveFurnitureXZ']
                        .filter(function(m) { return typeof R[m] === 'function'; });
                    resolve(out);
                });
            });
        });
    });
})()
`;

ws.onopen = async () => {
    try {
        const r = await evaluate(PROBE);
        if (r.exceptionDetails) {
            console.log('EXCEPTION:', JSON.stringify(r.exceptionDetails, null, 2));
        } else {
            console.log('RESULT:', JSON.stringify(r.result.value, null, 2));
        }
    } catch (e) {
        console.log('ERR', e.message);
    }
    ws.close();
    process.exit(0);
};
