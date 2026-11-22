const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ROOT = __dirname;
const F = {
  game: path.join(ROOT, 'js', 'game.js'),
  rend: path.join(ROOT, 'js', 'render', 'renderer.js'),
  data: path.join(ROOT, 'js', 'data.js'),
  audio: path.join(ROOT, 'js', 'systems', 'audio.js'),
  html: path.join(ROOT, 'index.html'),
  css: path.join(ROOT, 'css', 'style.css')
};
if (!fs.existsSync(F.rend)) { const a = path.join(ROOT, 'js', 'renderer.js'); if (fs.existsSync(a)) F.rend = a; }
let FAIL = false;
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '\uFEFF' + s, 'utf8'); };
const ck = (ok, m) => { console.log((ok ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!ok) FAIL = true; };
const L = a => a.join('\n');
function findMethod(src, name) {
  const re = new RegExp('(^|[\\s,{])' + name + '\\s*:\\s*function\\s*\\(', 'm');
  const m = re.exec(src); if (!m) return null;
  const start = m.index + m[1].length;
  const p = src.indexOf(')', m.index + m[0].length - 1);
  let i = src.indexOf('{', p); if (i < 0) return null;
  let depth = 0, j = i, inS = null, inLC = false, inBC = false;
  for (; j < src.length; j++) {
    const c = src[j], n = src[j + 1];
    if (inLC) { if (c === '\n') inLC = false; continue; }
    if (inBC) { if (c === '*' && n === '/') { inBC = false; j++; } continue; }
    if (inS) { if (c === '\\') { j++; continue; } if (c === inS) inS = null; continue; }
    if (c === '/' && n === '/') { inLC = true; j++; continue; }
    if (c === '/' && n === '*') { inBC = true; j++; continue; }
    if (c === "'" || c === '"' || c === '`') { inS = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { j++; break; } }
  }
  let end = j, k = end;
  while (k < src.length && /\s/.test(src[k])) k++;
  if (src[k] === ',') end = k + 1;
  return { start, end };
}
function setMethod(src, name, code) {
  const l = findMethod(src, name);
  if (!l) { ck(false, 'метод не найден: ' + name); return src; }
  return src.slice(0, l.start) + code + src.slice(l.end);
}
function insBefore(src, name, code) {
  const l = findMethod(src, name);
  if (!l) { ck(false, 'якорь не найден: ' + name); return src; }
  return src.slice(0, l.start) + code + src.slice(l.start);
}

/* 1. AUDIO: канал воды + канал шороха прохода */
wr(F.audio, L([
'/* js/systems/audio.js — процедурный звук: кран, шорох прохода, щелчки. */',
'(function () {',
'"use strict";',
'window.GameAudio = {',
'    ctx: null, master: null, waterGain: null, strokeGain: null, strokeFilter: null, muted: false, ready: false,',
'    ensure: function () {',
'        if (this.ready) return;',
'        try {',
'            var AC = window.AudioContext || window.webkitAudioContext;',
'            if (!AC) return;',
'            this.ctx = new AC();',
'            this.master = this.ctx.createGain();',
'            this.master.gain.value = this.muted ? 0 : 0.9;',
'            this.master.connect(this.ctx.destination);',
'            var len = Math.floor(this.ctx.sampleRate * 2);',
'            var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);',
'            var d = buf.getChannelData(0);',
'            for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.6;',
'            var s1 = this.ctx.createBufferSource(); s1.buffer = buf; s1.loop = true;',
'            var bp = this.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900; bp.Q.value = 0.6;',
'            var lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;',
'            this.waterGain = this.ctx.createGain(); this.waterGain.gain.value = 0;',
'            s1.connect(bp); bp.connect(lp); lp.connect(this.waterGain); this.waterGain.connect(this.master); s1.start();',
'            var s2 = this.ctx.createBufferSource(); s2.buffer = buf; s2.loop = true;',
'            this.strokeFilter = this.ctx.createBiquadFilter();',
'            this.strokeFilter.type = "bandpass"; this.strokeFilter.frequency.value = 1400; this.strokeFilter.Q.value = 1.1;',
'            this.strokeGain = this.ctx.createGain(); this.strokeGain.gain.value = 0;',
'            s2.connect(this.strokeFilter); this.strokeFilter.connect(this.strokeGain); this.strokeGain.connect(this.master); s2.start();',
'            this.ready = true;',
'        } catch (e) { this.ready = false; }',
'    },',
'    resume: function () { this.ensure(); try { if (this.ctx && this.ctx.state === "suspended") this.ctx.resume(); } catch (e) {} },',
'    setWater: function (on) {',
'        this.ensure(); if (!this.ready) return;',
'        try { var t = this.ctx.currentTime; this.waterGain.gain.cancelScheduledValues(t);',
'            this.waterGain.gain.setTargetAtTime(on ? 0.16 : 0.0, t, 0.12); } catch (e) {}',
'    },',
'    setStroke: function (kind, speed) {',
'        this.ensure(); if (!this.ready) return;',
'        try {',
'            var t = this.ctx.currentTime;',
'            if (!kind || kind === "off" || !(speed > 0.0006)) { this.strokeGain.gain.setTargetAtTime(0, t, 0.05); return; }',
'            var tune = { water: { f: 700, q: 0.8, g: 0.10 }, primer: { f: 1100, q: 1.0, g: 0.11 },',
'                glue: { f: 520, q: 1.4, g: 0.13 }, tear: { f: 2600, q: 0.7, g: 0.16 },',
'                wipe: { f: 1500, q: 0.9, g: 0.12 } }[kind] || { f: 1200, q: 1.0, g: 0.1 };',
'            var v = Math.min(1, speed * 90);',
'            this.strokeFilter.frequency.setTargetAtTime(tune.f * (0.8 + v * 0.7), t, 0.06);',
'            this.strokeFilter.Q.setTargetAtTime(tune.q, t, 0.1);',
'            this.strokeGain.gain.setTargetAtTime(tune.g * (0.25 + v * 0.9), t, 0.05);',
'        } catch (e) {}',
'    },',
'    blip: function (freq, dur, type) {',
'        this.ensure(); if (!this.ready || this.muted) return;',
'        try {',
'            var t = this.ctx.currentTime;',
'            var o = this.ctx.createOscillator(), g = this.ctx.createGain();',
'            o.type = type || "triangle"; o.frequency.setValueAtTime(freq, t);',
'            g.gain.setValueAtTime(0.0001, t);',
'            g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);',
'            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);',
'            o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);',
'        } catch (e) {}',
'    },',
'    click: function () { this.blip(320, 0.09, "square"); },',
'    success: function () { this.blip(660, 0.12, "triangle"); var s = this; setTimeout(function () { s.blip(880, 0.16, "triangle"); }, 90); },',
'    fail: function () { this.blip(160, 0.16, "sawtooth"); },',
'    setMuted: function (m) { this.muted = !!m; this.ensure(); try { if (this.master) this.master.gain.value = this.muted ? 0 : 0.9; } catch (e) {} return this.muted; }',
'};',
'})();'
]));

/* 2. RENDERER: мазки по UV, сетка покрытия, стираемая лужа */
let r = rd(F.rend);
if (!r.includes('strokeStamp')) {
  r = insBefore(r, 'render', L([
'    // === C1: РУЧНЫЕ ПРОХОДЫ — покрытие растёт только от движения ===',
'    STROKE_N: 32,',
'    _spinAxis: new THREE.Vector3(0, 1, 0),',
'    strokeGrid: function (strip, kind) {',
'        var ud = strip.userData;',
'        if (!ud._grids) ud._grids = {};',
'        if (!ud._grids[kind]) ud._grids[kind] = new Uint8Array(this.STROKE_N * this.STROKE_N);',
'        return ud._grids[kind];',
'    },',
'    alphaGrid: function (strip) {',
'        var ud = strip.userData, N = this.STROKE_N, i;',
'        if (ud._alphaGrid && !ud._alphaDirty) return ud._alphaGrid;',
'        var arr = new Uint8Array(N * N);',
'        var map = strip.material && strip.material.map;',
'        if (map && map.image && map.image.width) {',
'            try {',
'                var c = map.image, ctx = c.getContext("2d");',
'                var img = ctx.getImageData(0, 0, c.width, c.height).data;',
'                for (var gy = 0; gy < N; gy++) for (var gx = 0; gx < N; gx++) {',
'                    var px = Math.floor((gx + 0.5) / N * c.width);',
'                    var py = Math.floor((gy + 0.5) / N * c.height);',
'                    arr[gy * N + gx] = img[(py * c.width + px) * 4 + 3] > 100 ? 1 : 0;',
'                }',
'            } catch (e) { for (i = 0; i < arr.length; i++) arr[i] = 1; }',
'        } else { for (i = 0; i < arr.length; i++) arr[i] = 1; }',
'        ud._alphaGrid = arr; ud._alphaDirty = false;',
'        return arr;',
'    },',
'    strokeProgress: function (strip, kind) {',
'        if (!strip || !strip.userData) return 0;',
'        var g = this.strokeGrid(strip, kind), total = 0, done = 0, i;',
'        if (kind === "water") {',
'            var a = this.alphaGrid(strip);',
'            for (i = 0; i < g.length; i++) if (a[i]) { total++; if (g[i]) done++; }',
'            if (!total) return 1;',
'        } else {',
'            total = g.length;',
'            for (i = 0; i < g.length; i++) if (g[i]) done++;',
'        }',
'        return done / total;',
'    },',
'    strokeStamp: function (strip, uv, kind) {',
'        var map = strip.material && strip.material.map;',
'        if (!map || !map.image || !map.image.width) return 0;',
'        var c = map.image, ctx = c.getContext("2d");',
'        var W = c.width, H = c.height, N = this.STROKE_N;',
'        var rx = (kind === "tear" ? 0.070 : 0.085) * W;',
'        var ry = (kind === "tear" ? 0.040 : 0.050) * H;',
'        var px = uv.x * W, py = (1 - uv.y) * H;',
'        var colors = { water: "rgba(88,150,214,0.30)", primer: "rgba(206,206,206,0.96)", glue: "rgba(246,214,108,0.42)" };',
'        ctx.save();',
'        if (kind === "tear") { ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "#000"; }',
'        else { ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = colors[kind] || "#ffffff"; }',
'        ctx.beginPath();',
'        if (ctx.ellipse) ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);',
'        else ctx.arc(px, py, Math.min(rx, ry), 0, Math.PI * 2);',
'        ctx.fill(); ctx.restore();',
'        map.needsUpdate = true;',
'        var grid = this.strokeGrid(strip, kind), alpha = this.alphaGrid(strip), fresh = 0;',
'        var gx0 = Math.max(0, Math.floor((px - rx) / W * N)), gx1 = Math.min(N - 1, Math.floor((px + rx) / W * N));',
'        var gy0 = Math.max(0, Math.floor((py - ry) / H * N)), gy1 = Math.min(N - 1, Math.floor((py + ry) / H * N));',
'        for (var gy = gy0; gy <= gy1; gy++) for (var gx = gx0; gx <= gx1; gx++) {',
'            var cx = (gx + 0.5) / N * W, cy = (gy + 0.5) / N * H;',
'            var dx = (cx - px) / rx, dy = (cy - py) / ry;',
'            if (dx * dx + dy * dy > 1) continue;',
'            var idx = gy * N + gx;',
'            if ((kind === "water" || kind === "tear") && !alpha[idx]) continue;',
'            if (!grid[idx]) { grid[idx] = 1; fresh++; }',
'        }',
'        if (kind === "tear") strip.userData._alphaDirty = true;',
'        return fresh;',
'    },',
'    strokeLine: function (strip, from, to, kind) {',
'        var dx = to.x - from.x, dy = to.y - from.y;',
'        var dist = Math.sqrt(dx * dx + dy * dy);',
'        var steps = Math.min(28, Math.max(1, Math.ceil(dist / 0.030)));',
'        var fresh = 0;',
'        for (var i = 1; i <= steps; i++) {',
'            var t = i / steps;',
'            fresh += this.strokeStamp(strip, { x: from.x + dx * t, y: from.y + dy * t }, kind);',
'        }',
'        return { cells: fresh, dist: dist };',
'    },',
'    spinRoller: function (mesh, amount) {',
'        if (!mesh) return;',
'        var self = this;',
'        mesh.traverse(function (n) {',
'            if (n.isMesh && n.geometry && n.geometry.type === "CylinderGeometry" &&',
'                n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) n.rotateOnAxis(self._spinAxis, amount);',
'        });',
'    },',
'    wipeSpill: function (decal, uv, power) {',
'        var map = decal.material && decal.material.map;',
'        if (!map || !map.image) return 0;',
'        var c = map.image, ctx = c.getContext("2d");',
'        ctx.globalCompositeOperation = "destination-out";',
'        ctx.beginPath(); ctx.arc(uv.x * c.width, (1 - uv.y) * c.height, 15 * power, 0, Math.PI * 2); ctx.fill();',
'        ctx.globalCompositeOperation = "source-over";',
'        map.needsUpdate = true;',
'        decal.userData._wipe = (decal.userData._wipe || 0) + power * 0.05;',
'        return decal.userData._wipe;',
'    },',
'    '
  ]));
  r = setMethod(r, 'makeSpill', L([
'makeSpill: function (x, z, type, radius) {',
'         var R = radius || 0.4, S = 128;',
'         var cv = document.createElement("canvas"); cv.width = S; cv.height = S;',
'         var cx = cv.getContext("2d");',
'         var colors = { glue: "#d4a017", primer: "#9fc9e8", water: "#7fb6d9" };',
'         cx.fillStyle = colors[type] || "#cccccc";',
'         cx.beginPath();',
'         for (var a = 0; a <= 36; a++) {',
'             var ang = a / 36 * Math.PI * 2, rr = S * 0.40 * (0.72 + Math.random() * 0.34);',
'             var px = S / 2 + Math.cos(ang) * rr, py = S / 2 + Math.sin(ang) * rr;',
'             if (a === 0) cx.moveTo(px, py); else cx.lineTo(px, py);',
'         }',
'         cx.closePath(); cx.fill();',
'         var decal = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2),',
'             new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.82, depthWrite: false }));',
'         decal.rotation.x = -Math.PI / 2;',
'         decal.position.set(x, 0.014, z);',
'         decal.userData = { interactive: true, type: "spill", spillLiquid: type, name: "Пролив", bornAt: Date.now(), _wipe: 0 };',
'         this.scene.add(decal);',
'         this.interactableObjects.push(decal);',
'         if (!this.spillDecals) this.spillDecals = [];',
'         this.spillDecals.push(decal);',
'         return decal;',
'     },',
'     '
  ]));
  r = r.replace('window.GameData.addHistory("Оторван кусок обоев");', 'strip.userData._alphaDirty = true;\n         window.GameData.addHistory("Оторван кусок обоев");');
  r = r.replace(/o\.userData\.type === 'tap_valve'\) continue;/, "o.userData.type === 'tap_valve' || o.userData.type === 'spill') continue;");
  r = r.replace(/st === 'tap_valve'\) continue;/, "st === 'tap_valve' || st === 'spill') continue;");
  wr(F.rend, r);
}

/* 3. DATA */
let d = rd(F.data);
if (!d.includes('rollerCharge:')) {
  d = d.replace(/window\.GameData\s*=\s*\{/, 'window.GameData = {\n     rollerCharge: 0,\n     rollerChargeMax: 1.0,');
  wr(F.data, d);
}

/* 4. GAME */
let g = rd(F.game);
if (!g.includes('updateStroke')) {
  g = g.replace('getContextActions: function (obj, ud) {', 'getContextActionsBase: function (obj, ud) {');
  g = insBefore(g, 'showHintText', L([
'    // === C1: ПРОХОД ИНСТРУМЕНТОМ ПО ПОВЕРХНОСТИ ===',
'    STROKE_KINDS: {',
'        water:  { label: "размочить обои", done: 0.85, cost: 0.0034 },',
'        primer: { label: "загрунтовать стену", done: 0.70, cost: 0.0040 },',
'        glue:   { label: "нанести клей", done: 0.85, cost: 0.0036 },',
'        tear:   { label: "содрать обои", done: 0.97, cost: 0.30 },',
'        wipe:   { label: "вытереть пролив", done: 1.00, cost: 0.20 }',
'    },',
'    stroke: null,',
'    getContextActions: function (obj, ud) {',
'        var acts = this.getContextActionsBase(obj, ud);',
'        var kind = this.strokeKindFor(ud);',
'        if (!kind) return acts;',
'        var self = this, out = [], drop = { wet: 1, prime: 1, gluew: 1, tear: 1, hands: 1, wipe: 1 };',
'        for (var i = 0; i < acts.length; i++) {',
'            var a = acts[i];',
'            if (a.duration && drop[a.id]) continue;',
'            out.push(a);',
'        }',
'        out.unshift({ id: "dab", label: kind === "tear" ? "Скол скребком (точечно)" : "Мазок (точечно)", icon: "🎯",',
'            run: function () { self.dabAtTarget(); } });',
'        return out;',
'    },',
'    initStrokeUI: function () {',
'        this.strokeEl = document.getElementById("stroke-hud");',
'        this.strokeTitleEl = document.getElementById("stroke-title");',
'        this.strokeCovFillEl = document.getElementById("stroke-cov-fill");',
'        this.strokeCovPctEl = document.getElementById("stroke-cov-pct");',
'        this.strokeChgFillEl = document.getElementById("stroke-charge-fill");',
'        this.strokeChgPctEl = document.getElementById("stroke-charge-pct");',
'        this.strokeTipEl = document.getElementById("stroke-tip");',
'        this.crosshairEl = document.getElementById("crosshair");',
'    },',
'    strokeKindFor: function (ud) {',
'        if (!ud) return null;',
'        var data = window.GameData;',
'        if (ud.type === "wallpaper") {',
'            if (data.handWith("scraper") === "right") return "tear";',
'            if (data.handWith("roller") === "right") {',
'                var s = data.rollerState;',
'                return (s === "water" || s === "primer" || s === "glue") ? s : null;',
'            }',
'            return null;',
'        }',
'        if (ud.type === "spill" && data.handWith("rag") === "right") return "wipe";',
'        return null;',
'    },',
'    beginStroke: function () {',
'        var t = this.currentTarget();',
'        if (!t) return false;',
'        var kind = this.strokeKindFor(t.ud);',
'        if (!kind) return false;',
'        if (kind !== "tear" && kind !== "wipe" && !(window.GameData.rollerCharge > 0)) {',
'            this.showHintText("Валик сухой — обмакни в ведро (R) или под кран");',
'            if (window.GameAudio) window.GameAudio.fail();',
'            return false;',
'        }',
'        if (kind === "tear" && window.GameData.stamina < this.staminaMinToWork) { this.showHintText("Нет сил — отдохни"); return false; }',
'        this.stroke = { kind: kind, obj: t.obj, lastUV: null, speed: 0, cells: 0, announced: false };',
'        if (this.crosshairEl) this.crosshairEl.classList.add("stroking");',
'        this.renderStrokeHUD();',
'        return true;',
'    },',
'    endStroke: function () {',
'        if (!this.stroke) return;',
'        this.stroke = null;',
'        if (this.crosshairEl) this.crosshairEl.classList.remove("stroking");',
'        if (this.strokeEl) this.strokeEl.classList.remove("active");',
'        if (window.GameAudio) window.GameAudio.setStroke("off", 0);',
'        window.GameRenderer.camera.rotation.z = 0;',
'        this.renderHeldItems();',
'    },',
'    renderStrokeHUD: function () {',
'        var s = this.stroke;',
'        if (!this.strokeEl) return;',
'        if (!s) { this.strokeEl.classList.remove("active"); return; }',
'        var info = this.STROKE_KINDS[s.kind], data = window.GameData;',
'        var pct = s.kind === "wipe" ? Math.min(1, s.obj.userData._wipe || 0) : window.GameRenderer.strokeProgress(s.obj, s.kind);',
'        var chg = s.kind === "tear" ? data.stamina / data.maxStamina',
'            : (s.kind === "wipe" ? (data.ragWet ? 1 : 0.35) : (data.rollerCharge || 0) / (data.rollerChargeMax || 1));',
'        if (this.strokeTitleEl) this.strokeTitleEl.textContent = info.label.toUpperCase();',
'        if (this.strokeCovFillEl) this.strokeCovFillEl.style.width = Math.round(pct * 100) + "%";',
'        if (this.strokeCovPctEl) this.strokeCovPctEl.textContent = Math.round(pct * 100) + "%";',
'        if (this.strokeChgFillEl) {',
'            this.strokeChgFillEl.style.width = Math.round(Math.max(0, Math.min(1, chg)) * 100) + "%";',
'            this.strokeChgFillEl.className = chg < 0.2 ? "low" : "";',
'        }',
'        if (this.strokeChgPctEl) this.strokeChgPctEl.textContent = s.kind === "tear" ? "силы " + Math.round(data.stamina) : Math.round(chg * 100) + "%";',
'        if (this.strokeTipEl) this.strokeTipEl.textContent = s.speed > 0.0006 ? "води мышью — покрытие растёт" : "ВЕДИ МЫШЬЮ по поверхности";',
'        this.strokeEl.classList.add("active");',
'    },',
'    updateStroke: function (delta) {',
'        var s = this.stroke;',
'        if (!s) return;',
'        if (!this.sweeping || (this.menu && this.menu.open) || this.process) { this.endStroke(); return; }',
'        var R = window.GameRenderer, data = window.GameData, hit = this.lastHit;',
'        if (!hit || hit.distance > this.interactDistance || !hit.uv) {',
'            s.speed = 0; if (window.GameAudio) window.GameAudio.setStroke("off", 0); this.renderStrokeHUD(); return;',
'        }',
'        var obj = this.resolveInteractable(hit.object);',
'        var kind = this.strokeKindFor(obj.userData || {});',
'        if (!kind || kind !== s.kind) { s.speed = 0; if (window.GameAudio) window.GameAudio.setStroke("off", 0); this.renderStrokeHUD(); return; }',
'        if (obj !== s.obj) { s.obj = obj; s.lastUV = null; s.announced = false; }',
'        var uv = { x: hit.uv.x, y: hit.uv.y }, moved = 0, fresh = 0;',
'        if (s.kind === "wipe") {',
'            if (s.lastUV) {',
'                moved = Math.hypot(uv.x - s.lastUV.x, uv.y - s.lastUV.y);',
'                if (moved > 0.004) {',
'                    var steps = Math.min(20, Math.max(1, Math.ceil(moved / 0.03)));',
'                    for (var i = 1; i <= steps; i++) {',
'                        var t = i / steps;',
'                        R.wipeSpill(obj, { x: s.lastUV.x + (uv.x - s.lastUV.x) * t, y: s.lastUV.y + (uv.y - s.lastUV.y) * t }, data.ragWet ? 1.5 : 0.8);',
'                    }',
'                    data.stamina = Math.max(0, data.stamina - 0.3);',
'                }',
'            } else { R.wipeSpill(obj, uv, data.ragWet ? 1.2 : 0.6); }',
'            s.lastUV = uv;',
'            if ((obj.userData._wipe || 0) >= 1) {',
'                R.removeSpill(obj); data.ragDirty = true;',
'                this.showHintText("Пол чистый — тряпка грязная, постирай под краном");',
'                if (window.GameAudio) window.GameAudio.success();',
'                this.endStroke(); return;',
'            }',
'        } else {',
'            if (s.lastUV) { var res = R.strokeLine(obj, s.lastUV, uv, s.kind); fresh = res.cells; moved = res.dist; }',
'            else { fresh = R.strokeStamp(obj, uv, s.kind); }',
'            s.lastUV = uv;',
'            if (fresh > 0) {',
'                var info = this.STROKE_KINDS[s.kind];',
'                if (s.kind === "tear") {',
'                    data.stamina = Math.max(0, data.stamina - info.cost * fresh);',
'                    this.renderStamina();',
'                    if (data.stamina < this.staminaMinToWork) { this.showHintText("Нет сил — отдохни"); this.endStroke(); return; }',
'                } else {',
'                    data.rollerCharge = Math.max(0, (data.rollerCharge || 0) - info.cost * fresh);',
'                    if (data.rollerCharge <= 0) {',
'                        this.showHintText("Валик высох — обмакни в ведро (R)");',
'                        if (window.GameAudio) window.GameAudio.fail();',
'                        this.endStroke(); return;',
'                    }',
'                }',
'                s.cells += fresh;',
'            }',
'            var prog = R.strokeProgress(obj, s.kind);',
'            if (s.kind === "water" && prog >= 0.5) obj.userData.wet = true;',
'            if (s.kind === "primer") obj.userData.primed = prog;',
'            if (s.kind === "glue") obj.userData.glued = prog;',
'            if (!s.announced && prog >= this.STROKE_KINDS[s.kind].done) {',
'                s.announced = true;',
'                var msg = { water: "Обои размочены — скребок пойдёт легче",',
'                    primer: "Грунтовка " + Math.round(prog * 100) + "% — можно клеить",',
'                    glue: "Клей нанесён по всей полосе", tear: "Полоса содрана полностью" }[s.kind];',
'                this.showHintText(msg); data.addHistory(msg);',
'                if (window.GameAudio) window.GameAudio.success();',
'            }',
'            R.spinRoller(this.rollerMesh(), moved * 26);',
'        }',
'        s.speed = moved;',
'        R.camera.rotation.z = Math.max(-0.014, Math.min(0.014, (uv.x - 0.5) * 0.05 * (moved > 0.0006 ? 1 : 0)));',
'        if (window.GameAudio) window.GameAudio.setStroke(s.kind, moved);',
'        this.renderStrokeHUD();',
'    },',
'    dabAtTarget: function () {',
'        var t = this.currentTarget();',
'        if (!t) { this.showHintText("Наведись на поверхность"); return; }',
'        var kind = this.strokeKindFor(t.ud);',
'        if (!kind) { this.primaryAction(); return; }',
'        if (!this.lastHit || !this.lastHit.uv) return;',
'        var R = window.GameRenderer, data = window.GameData;',
'        if (kind === "wipe") { R.wipeSpill(t.obj, this.lastHit.uv, data.ragWet ? 1.2 : 0.6); this.showHintText("Зажми ЛКМ и веди мышью — так быстрее"); return; }',
'        if (kind !== "tear" && !(data.rollerCharge > 0)) { this.showHintText("Валик сухой — обмакни в ведро (R)"); return; }',
'        var fresh = R.strokeStamp(t.obj, this.lastHit.uv, kind);',
'        if (kind === "tear") { data.stamina = Math.max(0, data.stamina - 0.3 * Math.max(1, fresh)); this.renderStamina(); }',
'        else { data.rollerCharge = Math.max(0, data.rollerCharge - this.STROKE_KINDS[kind].cost * Math.max(1, fresh)); }',
'        var prog = R.strokeProgress(t.obj, kind);',
'        if (kind === "primer") t.ud.primed = prog;',
'        if (kind === "glue") t.ud.glued = prog;',
'        if (kind === "water" && prog >= 0.5) t.ud.wet = true;',
'        if (window.GameAudio) window.GameAudio.blip(kind === "tear" ? 240 : 520, 0.06, "sawtooth");',
'        this.showHintText("Точечно: " + Math.round(prog * 100) + "% · зажми ЛКМ и ВЕДИ МЫШЬЮ");',
'        this.renderHeldItems();',
'    },',
'    '
  ]));
  g = setMethod(g, 'paintRoller', L([
'paintRoller: function (mesh, state) {',
'         var data = window.GameData;',
'         data.rollerCharge = state ? (data.rollerChargeMax || 1.0) : 0;',
'         if (mesh) {',
'             var colors = { water: 0x3498db, primer: 0xcccccc, glue: 0xf5d76e };',
'             var c = colors[state] || 0x8d8d8d;',
'             mesh.traverse(function (n) {',
'                 if (n.isMesh && n.geometry && n.geometry.type === "CylinderGeometry" &&',
'                     n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) n.material.color.setHex(c);',
'             });',
'         }',
'         this.renderHeldItems();',
'     },',
'     '
  ]));
  g = setMethod(g, 'updateHoldMenu', L([
'updateHoldMenu: function () {',
'         if ((this.menu && this.menu.open) || this.process || this.stroke || !this.keys.e) return;',
'         if (performance.now() - this.eHeldAt >= (this.HOLD_MS || 260)) this.openMenu();',
'     },',
'     '
  ]));
  g = setMethod(g, 'init', L([
'init: function () {',
'         this.raycaster = new THREE.Raycaster();',
'         this.raycaster.far = this.rayFar;',
'         this.rayCenter = new THREE.Vector2(0, 0);',
'         this.hintEl = document.getElementById("action-hint");',
'         this.toolsPanelEl = document.getElementById("tools-panel");',
'         this.staminaFillEl = document.getElementById("stamina-fill");',
'         this.staminaTextEl = document.getElementById("stamina-text");',
'         this.trashEl = document.getElementById("trash-count");',
'         this.bagStatusEl = document.getElementById("bag-status");',
'         if (this.initActionUI) this.initActionUI();',
'         this.initStrokeUI();',
'         this.updateHandsUI();',
'         this.renderStamina();',
'         this.renderTrash();',
'         this.setupInput();',
'         this.loop();',
'     },',
'     '
  ]));
  g = setMethod(g, 'setupInput', L([
'setupInput: function () {',
'         var self = this;',
'         document.addEventListener("keydown", function (e) {',
'             if (e.code === "Tab") e.preventDefault();',
'             if (self.menu && self.menu.open) {',
'                 if (e.repeat) return;',
'                 if (e.code === "KeyW" || e.code === "ArrowUp") { self.moveMenu(-1); return; }',
'                 if (e.code === "KeyS" || e.code === "ArrowDown") { self.moveMenu(1); return; }',
'                 if (e.code === "KeyE" || e.code === "Enter" || e.code === "Space") { self.keys.e = true; self.confirmMenu(); return; }',
'                 if (e.code === "KeyQ" || e.code === "Escape") { self.closeMenu(); return; }',
'                 var n = parseInt(e.key, 10);',
'                 if (n >= 1 && n <= self.menu.items.length) { self.menu.index = n - 1; self.confirmMenu(); return; }',
'                 return;',
'             }',
'             switch (e.code) {',
'                 case "KeyW": self.keys.w = true; break;',
'                 case "KeyA": self.keys.a = true; break;',
'                 case "KeyS": self.keys.s = true; break;',
'                 case "KeyD": self.keys.d = true; break;',
'                 case "KeyE":',
'                     if (e.repeat) return;',
'                     self.keys.e = true; self.eHeldAt = performance.now();',
'                     if (window.GameAudio) window.GameAudio.resume();',
'                     break;',
'                 case "KeyQ": if (self.process) self.cancelProcess(); else self.dropFromHands(); break;',
'                 case "KeyR": if (!e.repeat) self.quickChargeRoller(); break;',
'                 case "KeyF": if (!e.repeat) self.flipAimTarget(); break;',
'                 case "KeyM": if (!e.repeat) self.toggleSound(); break;',
'                 case "Tab": if (!e.repeat) self.swapHands(); break;',
'             }',
'         });',
'         document.addEventListener("keyup", function (e) {',
'             switch (e.code) {',
'                 case "KeyW": self.keys.w = false; break;',
'                 case "KeyA": self.keys.a = false; break;',
'                 case "KeyS": self.keys.s = false; break;',
'                 case "KeyD": self.keys.d = false; break;',
'                 case "KeyE":',
'                     var held = performance.now() - (self.eHeldAt || 0);',
'                     self.keys.e = false;',
'                     if (self.process) { self.cancelProcess(); break; }',
'                     if (self.menu && self.menu.open) break;',
'                     if (held < (self.HOLD_MS || 260)) {',
'                         var t = self.currentTarget();',
'                         if (t && self.strokeKindFor(t.ud)) self.dabAtTarget();',
'                         else self.primaryAction();',
'                     }',
'                     break;',
'             }',
'         });',
'         var canvas = window.GameRenderer.renderer.domElement;',
'         document.addEventListener("click", function () {',
'             if (window.GameAudio) window.GameAudio.resume();',
'             if (!self.isLocked) canvas.requestPointerLock();',
'         });',
'         document.addEventListener("mousedown", function (e) {',
'             if (!self.isLocked) return;',
'             if (e.button === 0) {',
'                 if (self.menu && self.menu.open) { self.confirmMenu(); return; }',
'                 self.sweeping = true;',
'                 self.beginStroke();',
'             }',
'             if (e.button === 2) {',
'                 e.preventDefault();',
'                 if (self.menu && self.menu.open) self.closeMenu();',
'                 else if (window.GameData.handWith("tape_measure")) window.GameRenderer.clearTapeMeasure();',
'             }',
'         });',
'         document.addEventListener("mouseup", function (e) {',
'             if (e.button === 0) { self.sweeping = false; self.endStroke(); }',
'         });',
'         document.addEventListener("contextmenu", function (e) { e.preventDefault(); });',
'         document.addEventListener("wheel", function (e) {',
'             if (!self.isLocked) return;',
'             var dir = e.deltaY > 0 ? 1 : -1;',
'             if (self.menu && self.menu.open) { self.moveMenu(dir); return; }',
'             if (self.stroke) return;',
'             var t = self.currentTarget();',
'             if (t && window.GameRenderer.rotateObjectYClamped) window.GameRenderer.rotateObjectYClamped(t.obj, dir);',
'         }, { passive: true });',
'         document.addEventListener("pointerlockchange", function () {',
'             self.isLocked = (document.pointerLockElement === canvas);',
'             if (!self.isLocked) {',
'                 self.keys.w = self.keys.a = self.keys.s = self.keys.d = false;',
'                 self.keys.e = false; self.sweeping = false;',
'                 self.endStroke();',
'                 if (self.closeMenu) self.closeMenu();',
'                 if (self.process) self.cancelProcess();',
'             }',
'         });',
'         document.addEventListener("mousemove", function (e) {',
'             if (!self.isLocked || (self.menu && self.menu.open)) return;',
'             self.yaw -= e.movementX * self.mouseSensitivity;',
'             self.pitch -= e.movementY * self.mouseSensitivity;',
'             self.pitch = Math.max(-self.pitchLimit, Math.min(self.pitchLimit, self.pitch));',
'         });',
'     },',
'     '
  ]));
  g = setMethod(g, 'buildHint', L([
'buildHint: function (userData) {',
'         var kind = this.strokeKindFor(userData);',
'         if (kind) {',
'             var info = this.STROKE_KINDS[kind];',
'             var obj = this.lastHit ? this.resolveInteractable(this.lastHit.object) : null;',
'             var pct = obj ? (kind === "wipe" ? Math.min(1, obj.userData._wipe || 0) : window.GameRenderer.strokeProgress(obj, kind)) : 0;',
'             var res = kind === "tear" ? "силы " + Math.round(window.GameData.stamina)',
'                 : (kind === "wipe" ? (window.GameData.ragWet ? "тряпка мокрая" : "тряпка сухая")',
'                 : "заряд " + Math.round((window.GameData.rollerCharge || 0) * 100) + "%");',
'             return "ЛКМ + ВЕДИ МЫШЬЮ — " + info.label + " · " + Math.round(pct * 100) + "% · " + res;',
'         }',
'         var obj2 = this.lastHit ? this.resolveInteractable(this.lastHit.object) : { userData: userData };',
'         var items = this.getContextActions(obj2, userData);',
'         if (!items.length) return userData.type === "wallpaper" ? "Возьми валик или скребок в правую руку" : "";',
'         var pick = null;',
'         for (var i = 0; i < items.length; i++) if (!items[i].disabled) { pick = items[i]; break; }',
'         if (!pick) return (items[0].reason || "Недоступно") + " · удерживай E — все действия";',
'         return "E — " + pick.label + (items.length > 1 ? "  ·  удерживай E — выбор (" + items.length + ")" : "");',
'     },',
'     '
  ]));
  g = setMethod(g, 'renderHeldItems', L([
'renderHeldItems: function () {',
'         var data = window.GameData, R = window.GameRenderer;',
'         var icons = { scraper: "🖌️", roller: "🎨", broom: "🧹", dustpan: "🥄", bucket: "🪣", knife: "🔪", tape_measure: "📏", rag: "🧽", tray: "🟦", glue_can: "🟡", primer_can: "⚪", wallpaper_roll: "🧻", wallpaper_piece: "🧻", trashBag: "🗑️" };',
'         var names = { scraper: "скребок", roller: "валик", broom: "веник", dustpan: "совок", bucket: "ведро", knife: "нож", tape_measure: "рулетка", rag: "тряпка", tray: "ванночка", glue_can: "клей", primer_can: "грунтовка", wallpaper_roll: "рулон", wallpaper_piece: "кусок обоев", trashBag: "мешок" };',
'         function label(name) {',
'             if (!name) return "пусто";',
'             var s = (icons[name] ? icons[name] + " " : "") + (names[name] || name);',
'             if (name === "roller") s += data.rollerState ? " [" + ({ water: "вода", primer: "грунт", glue: "клей" }[data.rollerState] || data.rollerState) + " " + Math.round((data.rollerCharge || 0) * 100) + "%]" : " [сухой]";',
'             if (name === "rag") s += data.ragDirty ? " [грязная]" : (data.ragWet ? " [мокрая]" : " [сухая]");',
'             return s;',
'         }',
'         var bag = this.isCarryingBag();',
'         var text = "Правая: " + (bag && data.rightHand === "trashBag" ? "🗑️ мешок" : label(data.rightHand)) +',
'             "\\nЛевая: " + (bag && data.leftHand === "trashBag" ? "🗑️ мешок" : label(data.leftHand));',
'         var bs = data.handWith("bucket");',
'         if (bs && R.heldToolMeshes[bs]) {',
'             var bu = R.heldToolMeshes[bs].userData;',
'             text += "\\n🪣 Ведро: " + (bu.volumeUsed || 0).toFixed(1) + "/" + (bu.volume || 10) + " л · " + ({ water: "вода", primer: "грунтовка", glue: "клей" }[bu.content] || "пусто");',
'         }',
'         var cs = data.handWith("glue_can") || data.handWith("primer_can");',
'         if (cs && R.heldToolMeshes[cs]) {',
'             var cu = R.heldToolMeshes[cs].userData;',
'             text += "\\n" + (cu.type === "glue_can" ? "🟡 Клей" : "⚪ Грунт") + ": " + (cu.volume || 0).toFixed(1) + " л · " + (cu.open ? "открыта" : "закрыта");',
'         }',
'         var ts = data.handWith("tray");',
'         if (ts && R.heldToolMeshes[ts]) text += "\\n🟦 Ванночка: " + (R.heldToolMeshes[ts].userData.fill || 0).toFixed(1) + " л";',
'         if (data.handWith("dustpan")) text += "\\n🥄 Совок: " + data.dustpanFill + "/" + data.dustpanMax;',
'         if (R.tapValve) text += "\\n🚰 Кран: " + (R.tapValve.userData.open ? "открыт" : "закрыт");',
'         R.showHeldItem(text);',
'     },',
'     '
  ]));
  g = setMethod(g, 'loop', L([
'loop: function () {',
'         requestAnimationFrame(function () { window.GameLogic.loop(); });',
'         var delta = window.GameRenderer.clock.getDelta();',
'         if (delta > 0.1) delta = 0.1;',
'         this.updateMovement(delta);',
'         this.updateStamina(delta);',
'         window.GameRenderer.camera.rotation.y = this.yaw;',
'         window.GameRenderer.camera.rotation.x = this.pitch;',
'         window.GameRenderer.updateHeldTools();',
'         this.updateCarriedBag();',
'         this.updateRaycast();',
'         if (this.stroke) this.updateStroke(delta);',
'         else if (this.sweeping && !(this.menu && this.menu.open) && !this.process) {',
'             this.sweepWithBroom(delta);',
'             if (window.GameData.handWith("dustpan")) this.sweepDustpanAtAim(delta);',
'         }',
'         window.GameRenderer.updateDebris(delta);',
'         window.GameRenderer.applyGravityToTools(delta);',
'         window.GameRenderer.updateBagVisual();',
'         window.GameRenderer.updateGluedPieces(delta);',
'         if (window.GameRenderer.updateFluids) window.GameRenderer.updateFluids(delta);',
'         if (this.updateHoldMenu) this.updateHoldMenu();',
'         if (this.updateProcess) this.updateProcess(delta);',
'         window.GameRenderer.render();',
'     },',
'     '
  ]));
  wr(F.game, g);
}

/* 5. HTML + CSS */
let h = rd(F.html);
if (!h.includes('id="stroke-hud"')) {
  const block = L([
'    <div id="stroke-hud">',
'        <div id="stroke-title">ПРОХОД</div>',
'        <div class="stroke-row"><span class="stroke-cap">Покрытие</span><div class="stroke-track"><div id="stroke-cov-fill"></div></div><span id="stroke-cov-pct">0%</span></div>',
'        <div class="stroke-row"><span class="stroke-cap">Ресурс</span><div class="stroke-track"><div id="stroke-charge-fill"></div></div><span id="stroke-charge-pct">0%</span></div>',
'        <div id="stroke-tip">ВЕДИ МЫШЬЮ по поверхности</div>',
'    </div>',
''
  ]);
  if (h.includes('    <div id="process-bar">')) h = h.replace('    <div id="process-bar">', block + '    <div id="process-bar">');
  else h = h.replace('</body>', block + '</body>');
  wr(F.html, h);
}
let c = rd(F.css);
if (!c.includes('#stroke-hud')) {
  c += '\n' + L([
'/* C1: панель ручного прохода */',
'#stroke-hud{position:absolute;top:calc(50% + 62px);left:50%;transform:translateX(-50%);width:340px;max-width:84vw;',
'background:linear-gradient(160deg,rgba(24,32,44,.94),rgba(10,14,20,.96));border:1px solid rgba(255,176,32,.42);',
'border-radius:11px;padding:11px 15px;box-shadow:0 16px 44px rgba(0,0,0,.6);opacity:0;visibility:hidden;transition:opacity .12s;}',
'#stroke-hud.active{opacity:1;visibility:visible;}',
'#stroke-title{font-size:11px;font-weight:800;letter-spacing:.14em;color:#ffb020;margin-bottom:9px;}',
'.stroke-row{display:flex;align-items:center;gap:9px;margin-bottom:6px;}',
'.stroke-cap{font-size:10px;color:#93a1b1;width:58px;flex:0 0 58px;text-transform:uppercase;letter-spacing:.06em;}',
'.stroke-track{flex:1;height:9px;background:rgba(255,255,255,.1);border-radius:5px;overflow:hidden;}',
'#stroke-cov-fill{width:0%;height:100%;background:linear-gradient(90deg,#2e7d32,#4caf50,#8bc34a);transition:width .08s linear;}',
'#stroke-charge-fill{width:0%;height:100%;background:linear-gradient(90deg,#1565c0,#4fc3f7,#8be9ff);transition:width .12s linear;}',
'#stroke-charge-fill.low{background:linear-gradient(90deg,#b71c1c,#ff5252);}',
'#stroke-cov-pct,#stroke-charge-pct{font-size:11px;font-weight:800;color:#e8edf4;width:46px;text-align:right;}',
'#stroke-tip{margin-top:7px;font-size:11px;font-weight:700;color:#4fc3f7;text-align:center;letter-spacing:.04em;}',
'#crosshair.stroking{width:26px;height:26px;background:transparent;border:2px solid rgba(255,176,32,.9);',
'box-shadow:0 0 10px rgba(255,176,32,.5),inset 0 0 6px rgba(255,176,32,.25);}',
''
  ]);
  wr(F.css, c);
}

/* 6. PROJECT_CONTEXT.md */
let cp = path.join(ROOT, 'PROJECT_CONTEXT.md');
if (!fs.existsSync(cp)) { const a = path.join(ROOT, 'docs', 'PROJECT_CONTEXT.md'); if (fs.existsSync(a)) cp = a; }
if (fs.existsSync(cp)) {
  let p = rd(cp);
  if (!p.includes('C1: механика важнее')) {
    const entry = L([
'### 2026-11-22 (C1: механика важнее удержания)',
'- ✅ Поверхностная работа = РУЧНЫЕ ПРОХОДЫ: ЛКМ + движение мыши; стоя на месте покрытие не растёт',
'- ✅ Покрытие по сетке 32×32 на полосу, мазки по UV с интерполяцией (вода/грунт/клей/сдир)',
'- ✅ primed = фактическое покрытие грунтовкой (порог поклейки 70%), glued = покрытие клеем',
'- ✅ Валик: заряд 1 л на обмакивание, расход по площади; высох — проход останавливается',
'- ✅ Валик крутится от движения, крен камеры, шорох зависит от скорости и состава',
'- ✅ Скребок и тряпка тоже водятся по траектории; лужа стирается через canvas destination-out',
'- ✅ Короткий E = точечный мазок/скол; удержание E = меню предметов; налив/пропитка остались с прогресс-баром',
'- ✅ HUD прохода: покрытие %, ресурс %, подсказка «ВЕДИ МЫШЬЮ», прицел-кольцо',
''
    ]);
    if (/#+\s*История изменений/.test(p)) p = p.replace(/(#+\s*История изменений\s*\n)/, '$1' + entry);
    else p += '\n\n## История изменений\n' + entry;
    wr(cp, p);
  }
}

/* 7. САМОПРОВЕРКА */
const g2 = rd(F.game), r2 = rd(F.rend), d2 = rd(F.data), h2 = rd(F.html), c2 = rd(F.css), a2 = rd(F.audio);
ck((g2.match(/updateStroke: function/g) || []).length === 1, 'game.js: updateStroke ровно один');
ck((g2.match(/beginStroke: function/g) || []).length === 1, 'game.js: beginStroke ровно один');
ck((g2.match(/getContextActions: function/g) || []).length === 1, 'game.js: обёртка меню ровно одна');
ck((g2.match(/getContextActionsBase: function/g) || []).length === 1, 'game.js: базовое меню ровно одно');
ck((g2.match(/setupInput: function/g) || []).length === 1, 'game.js: setupInput ровно один');
ck((g2.match(/loop: function/g) || []).length === 1, 'game.js: loop ровно один');
ck(g2.includes('self.beginStroke();') && g2.includes('self.endStroke();'), 'game.js: ЛКМ запускает/останавливает проход');
ck(g2.includes('ВЕДИ МЫШЬЮ'), 'game.js: подсказка требует движения мыши');
ck((r2.match(/strokeStamp: function/g) || []).length === 1, 'renderer.js: мазок ровно один');
ck((r2.match(/strokeLine: function/g) || []).length === 1, 'renderer.js: интерполяция ровно одна');
ck((r2.match(/makeSpill: function/g) || []).length === 1, 'renderer.js: лужа ровно одна');
ck(r2.includes('spinRoller') && r2.includes('wipeSpill'), 'renderer.js: вращение валика и стирание');
ck(d2.includes('rollerCharge:'), 'data.js: заряд валика');
ck(a2.includes('setStroke: function'), 'audio.js: канал шороха');
ck(h2.includes('id="stroke-hud"') && h2.includes('id="stroke-cov-fill"'), 'index.html: панель прохода');
ck(c2.includes('#stroke-hud') && c2.includes('#crosshair.stroking'), 'style.css: стили прохода');
[F.game, F.rend, F.data, F.audio].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + path.relative(ROOT, f)); }
  catch (e) { ck(false, 'node --check ' + path.relative(ROOT, f)); }
});
console.log(FAIL ? '\n❌ ЕСТЬ ОТКАЗЫ — пришли вывод целиком.' : '\n🎉 C1 готово. Перезапусти Live Server, Ctrl+Shift+R.');
console.log('Тест: валик в правую → кран открыть → ведро набрать → R → ЛКМ по обоям СТОЯ НА МЕСТЕ (покрытие не растёт) → ВЕДИ МЫШЬЮ (растёт, валик крутится, заряд падает).');