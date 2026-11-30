// Профилировщик аллокаций с трассировкой вызывающего
const PROBE = `
(function() {
    var R = window.GameRenderer;
    function frames(n, cb) { var k = 0; (function step(){ if(++k>=n) return cb(); requestAnimationFrame(step); })(); }
    return new Promise(function(resolve) {
        frames(60, function() {
            var stacks = {};
            var origBox3 = THREE.Box3, origVec3 = THREE.Vector3, origQuat = THREE.Quaternion;
            function key() {
                var s = (new Error()).stack || '';
                var lines = s.split('\\n');
                // первые 3 кадра стека, исключая сам профайлер
                var out = [];
                for (var i = 2; i < Math.min(lines.length, 7); i++) {
                    var l = lines[i].replace(/^\\s+at\\s+/, '').replace(/\\(.*\\//, '(');
                    if (l.indexOf('key') !== -1) continue;
                    out.push(l);
                    if (out.length >= 3) break;
                }
                return out.join(' <- ');
            }
            var cB = 0, cV = 0, cQ = 0;
            THREE.Box3 = function() { cB++; var k = key(); stacks['BOX3 ' + k] = (stacks['BOX3 ' + k] || 0) + 1; return new origBox3(); };
            THREE.Vector3 = function() { cV++; var k = key(); stacks['VEC3 ' + k] = (stacks['VEC3 ' + k] || 0) + 1; return new origVec3(); };
            THREE.Quaternion = function() { cQ++; var k = key(); stacks['QUAT ' + k] = (stacks['QUAT ' + k] || 0) + 1; return new origQuat(); };
            frames(100, function() {
                THREE.Box3 = origBox3; THREE.Vector3 = origVec3; THREE.Quaternion = origQuat;
                var arr = Object.keys(stacks).map(function(k){ return { key: k, n: stacks[k] }; });
                arr.sort(function(a,b){ return b.n - a.n; });
                resolve({ box3: cB, vec3: cV, quat: cQ, top: arr.slice(0, 12) });
            });
        });
    });
})()
`;

(async () => {
    const json = await fetch('http://127.0.0.1:9222/json').then(r => r.json());
    const page = json.find(p => p.type === 'page' && p.url.includes('index.html'));
    if (!page) { console.log('ERR: page not found'); process.exit(1); }
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    let id = 0; const pending = new Map();
    function send(method, params) { return new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); }); }
    function evaluate(expr) { return send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); }
    ws.onmessage = (ev) => { const msg = JSON.parse(ev.data); if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.rej(new Error(JSON.stringify(msg.error))); else p.res(msg.result); } };
    ws.onopen = async () => {
        try {
            const r = await evaluate(PROBE);
            if (r.exceptionDetails) console.log('EXCEPTION:', JSON.stringify(r.exceptionDetails, null, 2));
            else {
                const o = r.result.value;
                console.log('За 100 кадров: Box3=' + o.box3 + ' Vector3=' + o.vec3 + ' Quaternion=' + o.quat);
                console.log('--- топ источников ---');
                o.top.forEach(t => console.log(String(t.n).padStart(5) + '  ' + t.key));
            }
        } catch (e) { console.log('ERR', e.message); }
        ws.close(); process.exit(0);
    };
})();
