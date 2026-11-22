const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ROOT = __dirname;
const F = {
  game: path.join(ROOT, 'js', 'game.js'),
  rend: path.join(ROOT, 'js', 'render', 'renderer.js'),
  html: path.join(ROOT, 'index.html'),
  css: path.join(ROOT, 'css', 'style.css')
};
if (!fs.existsSync(F.rend)) { const a = path.join(ROOT, 'js', 'renderer.js'); if (fs.existsSync(a)) F.rend = a; }
let FAIL = false;
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');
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

/* ---------- 1. RENDERER: частицы прохода, кольцо контакта, стартовое ведро ---------- */
let r = rd(F.rend);
if (!r.includes('spawnStrokeFX')) {
  r = insBefore(r, 'render', L([
'    // === D1: ОБРАТНАЯ СВЯЗЬ ПРОХОДА ===',
'    FX_N: 260,',
'    initStrokeFX: function () {',
'        if (this.fxPoints) return;',
'        var N = this.FX_N;',
'        var geo = new THREE.BufferGeometry();',
'        var pos = new Float32Array(N * 3), col = new Float32Array(N * 3);',
'        for (var i = 0; i < N; i++) pos[i * 3 + 1] = -100;',
'        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));',
'        geo.setAttribute("color", new THREE.BufferAttribute(col, 3));',
'        var mat = new THREE.PointsMaterial({ size: 0.038, vertexColors: true, transparent: true,',
'            opacity: 0.95, depthWrite: false, sizeAttenuation: true });',
'        this.fxPoints = new THREE.Points(geo, mat);',
'        this.fxPoints.frustumCulled = false;',
'        this.scene.add(this.fxPoints);',
'        this.fxPool = [];',
'        for (var k = 0; k < N; k++) this.fxPool.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 });',
'        this.fxCursor = 0;',
'        var ring = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.085, 28),',
'            new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));',
'        ring.visible = false;',
'        ring.userData = { isFX: true };',
'        this.scene.add(ring);',
'        this.fxRing = ring;',
'        this._fxN = new THREE.Vector3();',
'        this._fxQ = new THREE.Quaternion();',
'        this._fxZ = new THREE.Vector3(0, 0, 1);',
'    },',
'    spawnStrokeFX: function (point, normal, kind, amount) {',
'        this.initStrokeFX();',
'        var pal = { water: [0.36, 0.68, 0.95], primer: [0.85, 0.85, 0.86], glue: [0.96, 0.82, 0.35],',
'            tear: [0.55, 0.32, 0.72], wipe: [0.62, 0.78, 0.9] }[kind] || [1, 1, 1];',
'        var n = Math.max(1, Math.min(6, amount));',
'        var pos = this.fxPoints.geometry.attributes.position.array;',
'        var col = this.fxPoints.geometry.attributes.color.array;',
'        for (var i = 0; i < n; i++) {',
'            var idx = this.fxCursor; this.fxCursor = (this.fxCursor + 1) % this.FX_N;',
'            var p = this.fxPool[idx];',
'            p.max = p.life = kind === "tear" ? 1.1 : 0.55;',
'            p.vx = normal.x * 0.5 + (Math.random() - 0.5) * 0.7;',
'            p.vy = 0.4 + Math.random() * 0.7;',
'            p.vz = normal.z * 0.5 + (Math.random() - 0.5) * 0.7;',
'            p.r = pal[0]; p.g = pal[1]; p.b = pal[2];',
'            pos[idx * 3] = point.x + normal.x * 0.02;',
'            pos[idx * 3 + 1] = point.y;',
'            pos[idx * 3 + 2] = point.z + normal.z * 0.02;',
'            col[idx * 3] = p.r; col[idx * 3 + 1] = p.g; col[idx * 3 + 2] = p.b;',
'        }',
'        this.fxPoints.geometry.attributes.position.needsUpdate = true;',
'        this.fxPoints.geometry.attributes.color.needsUpdate = true;',
'    },',
'    setContactRing: function (point, normal, kind, moving) {',
'        this.initStrokeFX();',
'        if (!point) { this.fxRing.visible = false; return; }',
'        this.fxRing.visible = true;',
'        this.fxRing.position.copy(point).addScaledVector(normal, 0.006);',
'        this._fxQ.setFromUnitVectors(this._fxZ, normal);',
'        this.fxRing.quaternion.copy(this._fxQ);',
'        var t = performance.now() * 0.006;',
'        var s = moving ? 1 + Math.sin(t) * 0.12 : 0.8;',
'        this.fxRing.scale.set(s, s, s);',
'        this.fxRing.material.color.setHex(kind === "tear" ? 0xff5252 : (kind === "glue" ? 0xf5d76e : (kind === "primer" ? 0xdfe6ee : 0x4fc3f7)));',
'        this.fxRing.material.opacity = moving ? 0.9 : 0.4;',
'    },',
'    updateStrokeFX: function (delta) {',
'        if (!this.fxPoints) return;',
'        var pos = this.fxPoints.geometry.attributes.position.array;',
'        var col = this.fxPoints.geometry.attributes.color.array;',
'        var dirty = false;',
'        for (var i = 0; i < this.FX_N; i++) {',
'            var p = this.fxPool[i];',
'            if (p.life <= 0) continue;',
'            p.life -= delta;',
'            dirty = true;',
'            if (p.life <= 0) { pos[i * 3 + 1] = -100; continue; }',
'            p.vy -= 3.4 * delta;',
'            pos[i * 3] += p.vx * delta;',
'            pos[i * 3 + 1] += p.vy * delta;',
'            pos[i * 3 + 2] += p.vz * delta;',
'            if (pos[i * 3 + 1] < 0.012) { pos[i * 3 + 1] = 0.012; p.vy = 0; p.vx *= 0.7; p.vz *= 0.7; }',
'            var f = Math.max(0, p.life / p.max);',
'            col[i * 3] = p.r * f; col[i * 3 + 1] = p.g * f; col[i * 3 + 2] = p.b * f;',
'        }',
'        if (dirty) {',
'            this.fxPoints.geometry.attributes.position.needsUpdate = true;',
'            this.fxPoints.geometry.attributes.color.needsUpdate = true;',
'        }',
'    },',
'    seedStartState: function () {',
'        if (this._seeded) return;',
'        this._seeded = true;',
'        this.initStrokeFX();',
'        for (var i = 0; i < this.interactableObjects.length; i++) {',
'            var o = this.interactableObjects[i];',
'            if (o.userData && o.userData.type === "bucket" && !(o.userData.volumeUsed > 0)) {',
'                o.userData.volumeUsed = 4; o.userData.content = "water";',
'            }',
'        }',
'    },',
'    '
  ]));
  r = setMethod(r, 'updateHeldTools', L([
'updateHeldTools: function () {',
'         var cam = this.camera;',
'         var stroking = !!(window.GameLogic && window.GameLogic.stroke);',
'         var fwd = this._heldFwd || (this._heldFwd = new THREE.Vector3());',
'         if (stroking) cam.getWorldDirection(fwd);',
'         for (var side in this.heldToolMeshes) {',
'             if (!this.heldToolMeshes.hasOwnProperty(side)) continue;',
'             var mesh = this.heldToolMeshes[side];',
'             if (!mesh) continue;',
'             var world = this.handOffsets[side].clone();',
'             world.applyQuaternion(cam.quaternion);',
'             mesh.position.copy(cam.position).add(world);',
'             var press = stroking ? 0.16 : 0;',
'             if (press) mesh.position.addScaledVector(fwd, press);',
'             mesh.rotation.set(stroking ? -0.22 : 0, cam.rotation.y, 0);',
'         }',
'     },',
'     '
  ]));
  wr(F.rend, r);
}

/* ---------- 2. GAME: захват курсора, трекер задач, приоритет действий, проход любой рукой ---------- */
let g = rd(F.game);
if (!g.includes('requestLock')) {
  g = insBefore(g, 'showHintText', L([
'    // === D1: ЗАХВАТ КУРСОРА, ТРЕКЕР ЗАДАЧ, ОБРАТНАЯ СВЯЗЬ ===',
'    setLockMsg: function (text) {',
'        var el = document.getElementById("lock-msg");',
'        if (el) el.textContent = text || "";',
'    },',
'    requestLock: function () {',
'        var self = this;',
'        var canvas = window.GameRenderer.renderer.domElement;',
'        if (this.isLocked) return;',
'        var now = performance.now();',
'        if (now - (this._lockFailAt || -9999) < 1100) {',
'            this.setLockMsg("Браузер держит паузу после ESC — подожди секунду и кликни снова");',
'            return;',
'        }',
'        this.setLockMsg("");',
'        try {',
'            var p = canvas.requestPointerLock();',
'            if (p && typeof p.then === "function") {',
'                p.then(function () { self.setLockMsg(""); })',
'                 .catch(function () { self._lockFailAt = performance.now(); self.setLockMsg("Захват отклонён. Подожди 1 секунду и кликни снова."); });',
'            }',
'        } catch (e) {',
'            this._lockFailAt = now;',
'            this.setLockMsg("Кликни ещё раз через секунду");',
'        }',
'    },',
'    setOverlay: function (visible) {',
'        var el = document.getElementById("lock-overlay");',
'        if (!el) return;',
'        if (visible) el.classList.add("visible"); else el.classList.remove("visible");',
'    },',
'    taskState: function () {',
'        var data = window.GameData, R = window.GameRenderer;',
'        var maxWater = 0, maxPrime = 0, maxTear = 0, i, o;',
'        for (i = 0; i < R.interactableObjects.length; i++) {',
'            o = R.interactableObjects[i];',
'            if (!o.userData || o.userData.type !== "wallpaper") continue;',
'            maxWater = Math.max(maxWater, R.strokeProgress(o, "water"));',
'            maxPrime = Math.max(maxPrime, R.strokeProgress(o, "primer"));',
'            maxTear = Math.max(maxTear, R.strokeProgress(o, "tear"));',
'        }',
'        return [',
'            { t: "Взять валик (E по валику на полу)", done: !!data.handWith("roller") },',
'            { t: "Обмакнуть валик (E по ведру или R)", done: (data.rollerCharge || 0) > 0.05 },',
'            { t: "Размочить обои — ЛКМ + веди мышью", done: maxWater >= 0.5, pct: maxWater },',
'            { t: "Содрать обои скребком — ЛКМ + мышь", done: maxTear >= 0.35, pct: maxTear },',
'            { t: "Загрунтовать стену до 70%", done: maxPrime >= 0.7, pct: maxPrime },',
'            { t: "Отрезать полотно ножом и приклеить", done: R.gluedPieces.length > 0 }',
'        ];',
'    },',
'    renderTasks: function () {',
'        var el = document.getElementById("task-list");',
'        if (!el) return;',
'        var steps = this.taskState(), html = "", active = -1, i;',
'        for (i = 0; i < steps.length; i++) if (!steps[i].done) { active = i; break; }',
'        var sig = active + "|" + steps.map(function (s) { return (s.done ? 1 : 0) + (s.pct !== undefined ? Math.round(s.pct * 20) : ""); }).join(",");',
'        if (sig === this._taskSig) return;',
'        this._taskSig = sig;',
'        for (i = 0; i < steps.length; i++) {',
'            var s = steps[i];',
'            var cls = "task-row" + (s.done ? " done" : (i === active ? " active" : ""));',
'            var mark = s.done ? "✓" : (i === active ? "▶" : (i + 1));',
'            var pct = (!s.done && s.pct !== undefined && s.pct > 0.001) ? "<span class=\\"task-pct\\">" + Math.round(s.pct * 100) + "%</span>" : "";',
'            html += "<div class=\\"" + cls + "\\"><span class=\\"task-mark\\">" + mark + "</span><span class=\\"task-text\\">" + s.t + "</span>" + pct + "</div>";',
'        }',
'        el.innerHTML = html;',
'    },',
'    toggleTasks: function () {',
'        var el = document.getElementById("task-tracker");',
'        if (!el) return;',
'        el.classList.toggle("hidden");',
'        this.showHintText(el.classList.contains("hidden") ? "Задачи скрыты (H)" : "Задачи показаны (H)");',
'    },',
'    '
  ]));

  g = setMethod(g, 'strokeKindFor', L([
'strokeKindFor: function (ud) {',
'         if (!ud) return null;',
'         var data = window.GameData;',
'         if (ud.type === "wallpaper") {',
'             if (data.handWith("scraper")) return "tear";',
'             if (data.handWith("roller")) {',
'                 var s = data.rollerState;',
'                 return (s === "water" || s === "primer" || s === "glue") ? s : null;',
'             }',
'             return null;',
'         }',
'         if (ud.type === "spill" && data.handWith("rag")) return "wipe";',
'         return null;',
'     },',
'     '
  ]));

  g = setMethod(g, 'rollerMesh', L([
'rollerMesh: function () {',
'         var s = window.GameData.handWith("roller");',
'         return s ? window.GameRenderer.heldToolMeshes[s] : null;',
'     },',
'     '
  ]));

  g = setMethod(g, 'getContextActions', L([
'getContextActions: function (obj, ud) {',
'         var acts = this.getContextActionsBase(obj, ud);',
'         var kind = this.strokeKindFor(ud);',
'         var self = this, out = [], drop = { wet: 1, prime: 1, gluew: 1, tear: 1, hands: 1, wipe: 1 }, i;',
'         for (i = 0; i < acts.length; i++) {',
'             var a = acts[i];',
'             if (a.duration && drop[a.id]) continue;',
'             out.push(a);',
'         }',
'         if (kind) out.unshift({ id: "dab", label: kind === "tear" ? "Скол скребком (точечно)" : "Мазок (точечно)", icon: "🎯",',
'             run: function () { self.dabAtTarget(); } });',
'         var work = { fill: 1, wetr: 1, wetrag: 1, washrag: 1, charge: 1, pour: 1, chargetray: 1 };',
'         var hasWork = false;',
'         for (i = 0; i < out.length; i++) if (!out[i].disabled && work[out[i].id]) { hasWork = true; break; }',
'         if (hasWork) {',
'             var head = [], tail = [];',
'             for (i = 0; i < out.length; i++) (out[i].id === "tap" ? tail : head).push(out[i]);',
'             out = head.concat(tail);',
'         }',
'         return out;',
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
'         if (window.GameRenderer.seedStartState) window.GameRenderer.seedStartState();',
'         if (this.initActionUI) this.initActionUI();',
'         if (this.initStrokeUI) this.initStrokeUI();',
'         this.updateHandsUI();',
'         this.renderStamina();',
'         this.renderTrash();',
'         this.renderTasks();',
'         this.setOverlay(true);',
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
'                 case "KeyH": if (!e.repeat) self.toggleTasks(); break;',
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
'             self.requestLock();',
'         });',
'         document.addEventListener("pointerlockerror", function () {',
'             self._lockFailAt = performance.now();',
'             self.setLockMsg("Захват отклонён браузером. Подожди 1 секунду и кликни снова.");',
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
'             self.setOverlay(!self.isLocked);',
'             if (!self.isLocked) {',
'                 self._lockFailAt = performance.now();',
'                 self.keys.w = self.keys.a = self.keys.s = self.keys.d = false;',
'                 self.keys.e = false; self.sweeping = false;',
'                 self.endStroke();',
'                 if (self.closeMenu) self.closeMenu();',
'                 if (self.process) self.cancelProcess();',
'             } else { self.setLockMsg(""); }',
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

  g = setMethod(g, 'endStroke', L([
'endStroke: function () {',
'         if (!this.stroke) return;',
'         this.stroke = null;',
'         if (this.crosshairEl) this.crosshairEl.classList.remove("stroking");',
'         if (this.strokeEl) this.strokeEl.classList.remove("active");',
'         if (window.GameAudio) window.GameAudio.setStroke("off", 0);',
'         if (window.GameRenderer.setContactRing) window.GameRenderer.setContactRing(null);',
'         window.GameRenderer.camera.rotation.z = 0;',
'         this.renderHeldItems();',
'     },',
'     '
  ]));

  g = setMethod(g, 'updateStroke', L([
'updateStroke: function (delta) {',
'         var s = this.stroke;',
'         if (!s) return;',
'         if (!this.sweeping || (this.menu && this.menu.open) || this.process) { this.endStroke(); return; }',
'         var R = window.GameRenderer, data = window.GameData, hit = this.lastHit;',
'         if (!hit || hit.distance > this.interactDistance || !hit.uv) {',
'             s.speed = 0; R.setContactRing(null);',
'             if (window.GameAudio) window.GameAudio.setStroke("off", 0);',
'             this.renderStrokeHUD(); return;',
'         }',
'         var obj = this.resolveInteractable(hit.object);',
'         var kind = this.strokeKindFor(obj.userData || {});',
'         if (!kind || kind !== s.kind) {',
'             s.speed = 0; R.setContactRing(null);',
'             if (window.GameAudio) window.GameAudio.setStroke("off", 0);',
'             this.renderStrokeHUD(); return;',
'         }',
'         if (obj !== s.obj) { s.obj = obj; s.lastUV = null; s.announced = false; }',
'         var nrm = R._fxN || (R._fxN = new THREE.Vector3());',
'         if (hit.face) nrm.copy(hit.face.normal).transformDirection(obj.matrixWorld); else nrm.set(1, 0, 0);',
'         var uv = { x: hit.uv.x, y: hit.uv.y }, moved = 0, fresh = 0;',
'         if (s.kind === "wipe") {',
'             if (s.lastUV) {',
'                 moved = Math.hypot(uv.x - s.lastUV.x, uv.y - s.lastUV.y);',
'                 if (moved > 0.004) {',
'                     var steps = Math.min(20, Math.max(1, Math.ceil(moved / 0.03)));',
'                     for (var i = 1; i <= steps; i++) {',
'                         var t = i / steps;',
'                         R.wipeSpill(obj, { x: s.lastUV.x + (uv.x - s.lastUV.x) * t, y: s.lastUV.y + (uv.y - s.lastUV.y) * t }, data.ragWet ? 1.5 : 0.8);',
'                     }',
'                     data.stamina = Math.max(0, data.stamina - 0.3);',
'                     R.spawnStrokeFX(hit.point, nrm, "wipe", 2);',
'                 }',
'             } else { R.wipeSpill(obj, uv, data.ragWet ? 1.2 : 0.6); }',
'             s.lastUV = uv;',
'             if ((obj.userData._wipe || 0) >= 1) {',
'                 R.removeSpill(obj); data.ragDirty = true;',
'                 this.showHintText("Пол чистый — тряпка грязная, постирай под краном");',
'                 if (window.GameAudio) window.GameAudio.success();',
'                 this.endStroke(); return;',
'             }',
'         } else {',
'             if (s.lastUV) { var res = R.strokeLine(obj, s.lastUV, uv, s.kind); fresh = res.cells; moved = res.dist; }',
'             else { fresh = R.strokeStamp(obj, uv, s.kind); }',
'             s.lastUV = uv;',
'             if (fresh > 0) {',
'                 var info = this.STROKE_KINDS[s.kind];',
'                 R.spawnStrokeFX(hit.point, nrm, s.kind, Math.min(6, fresh));',
'                 if (s.kind === "tear") {',
'                     data.stamina = Math.max(0, data.stamina - info.cost * fresh);',
'                     this.renderStamina();',
'                     if (data.stamina < this.staminaMinToWork) { this.showHintText("Нет сил — отдохни"); this.endStroke(); return; }',
'                 } else {',
'                     data.rollerCharge = Math.max(0, (data.rollerCharge || 0) - info.cost * fresh);',
'                     if (data.rollerCharge <= 0) {',
'                         this.showHintText("Валик высох — обмакни в ведро (R)");',
'                         if (window.GameAudio) window.GameAudio.fail();',
'                         this.endStroke(); return;',
'                     }',
'                 }',
'                 s.cells += fresh;',
'             }',
'             var prog = R.strokeProgress(obj, s.kind);',
'             if (s.kind === "water" && prog >= 0.5) obj.userData.wet = true;',
'             if (s.kind === "primer") obj.userData.primed = prog;',
'             if (s.kind === "glue") obj.userData.glued = prog;',
'             if (!s.announced && prog >= this.STROKE_KINDS[s.kind].done) {',
'                 s.announced = true;',
'                 var msg = { water: "Обои размочены — скребок пойдёт легче",',
'                     primer: "Грунтовка " + Math.round(prog * 100) + "% — можно клеить",',
'                     glue: "Клей нанесён по всей полосе", tear: "Полоса содрана полностью" }[s.kind];',
'                 this.showHintText(msg); data.addHistory(msg);',
'                 if (window.GameAudio) window.GameAudio.success();',
'             }',
'             R.spinRoller(this.rollerMesh(), moved * 26);',
'         }',
'         s.speed = moved;',
'         R.setContactRing(hit.point, nrm, s.kind, moved > 0.0006);',
'         R.camera.rotation.z = Math.max(-0.014, Math.min(0.014, (uv.x - 0.5) * 0.05 * (moved > 0.0006 ? 1 : 0)));',
'         if (window.GameAudio) window.GameAudio.setStroke(s.kind, moved);',
'         this.renderStrokeHUD();',
'     },',
'     '
  ]));

  g = setMethod(g, 'loop', L([
'loop: function () {',
'         requestAnimationFrame(function () { window.GameLogic.loop(); });',
'         var R = window.GameRenderer;',
'         var delta = R.clock.getDelta();',
'         if (delta > 0.1) delta = 0.1;',
'         this.updateMovement(delta);',
'         this.updateStamina(delta);',
'         R.camera.rotation.y = this.yaw;',
'         R.camera.rotation.x = this.pitch;',
'         R.updateHeldTools();',
'         this.updateCarriedBag();',
'         this.updateRaycast();',
'         if (this.stroke) this.updateStroke(delta);',
'         else if (this.sweeping && !(this.menu && this.menu.open) && !this.process) {',
'             this.sweepWithBroom(delta);',
'             if (window.GameData.handWith("dustpan")) this.sweepDustpanAtAim(delta);',
'         }',
'         R.updateDebris(delta);',
'         R.applyGravityToTools(delta);',
'         R.updateBagVisual();',
'         R.updateGluedPieces(delta);',
'         if (R.updateFluids) R.updateFluids(delta);',
'         if (R.updateStrokeFX) R.updateStrokeFX(delta);',
'         if (this.updateHoldMenu) this.updateHoldMenu();',
'         if (this.updateProcess) this.updateProcess(delta);',
'         this.renderTasks();',
'         R.render();',
'     },',
'     '
  ]));
  wr(F.game, g);
}

/* ---------- 3. HTML ---------- */
let h = rd(F.html);
if (!h.includes('id="lock-overlay"')) {
  const block = L([
'    <div id="task-tracker">',
'        <div id="task-head">ФРОНТ РАБОТ <span class="task-hint">H — скрыть</span></div>',
'        <div id="task-list"></div>',
'    </div>',
'    <div id="lock-overlay" class="visible">',
'        <div class="lock-card">',
'            <div class="lock-kicker">СИМУЛЯТОР РЕМОНТА</div>',
'            <h1 class="lock-title">САМ СЕБЕ ПРОРАБ</h1>',
'            <p class="lock-lead">Обои не отдираются кнопкой. Валик надо <b>вести рукой</b> по стене — покрытие растёт только от движения мыши.</p>',
'            <div class="lock-keys">',
'                <div><kbd>WASD</kbd><span>ходить</span></div>',
'                <div><kbd>E</kbd><span>действие · удержание — меню</span></div>',
'                <div><kbd>ЛКМ</kbd><span>зажать и ВЕСТИ мышью — работа инструментом</span></div>',
'                <div><kbd>R</kbd><span>обмакнуть валик из ведра</span></div>',
'                <div><kbd>Tab</kbd><span>сменить руки</span></div>',
'                <div><kbd>Q</kbd><span>положить / отменить</span></div>',
'                <div><kbd>F</kbd><span>переворот · поза</span></div>',
'                <div><kbd>M</kbd><span>звук</span></div>',
'            </div>',
'            <div class="lock-cta">КЛИКНИ, ЧТОБЫ ВЗЯТЬ ИНСТРУМЕНТ</div>',
'            <div id="lock-msg"></div>',
'        </div>',
'    </div>',
''
  ]);
  h = h.replace('<div id="ui-layer">', '<div id="ui-layer">\n' + block);
  wr(F.html, h);
}

/* ---------- 4. CSS ---------- */
let c = rd(F.css);
if (!c.includes('#lock-overlay')) {
  c += '\n' + L([
'/* D1: стартовый экран и трекер задач */',
'#lock-overlay{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;',
'background:radial-gradient(120% 90% at 50% 0%,rgba(24,34,48,.86),rgba(6,9,14,.96));',
'backdrop-filter:blur(3px);opacity:0;visibility:hidden;transition:opacity .18s;z-index:40;}',
'#lock-overlay.visible{opacity:1;visibility:visible;}',
'.lock-card{width:min(680px,92vw);padding:30px 34px;border-radius:16px;',
'background:linear-gradient(160deg,rgba(26,34,46,.97),rgba(12,17,24,.98));',
'border:1px solid rgba(255,176,32,.34);box-shadow:0 30px 90px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.06);}',
'.lock-kicker{font-size:11px;font-weight:800;letter-spacing:.3em;color:#4fc3f7;margin-bottom:8px;}',
'.lock-title{margin:0 0 12px;font-size:38px;line-height:1;font-weight:900;letter-spacing:.02em;',
'background:linear-gradient(92deg,#ffb020,#ff7043 55%,#4fc3f7);-webkit-background-clip:text;background-clip:text;color:transparent;}',
'.lock-lead{margin:0 0 20px;font-size:14px;line-height:1.65;color:#c3cedb;}',
'.lock-lead b{color:#ffb020;}',
'.lock-keys{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px;margin-bottom:22px;}',
'.lock-keys div{display:flex;align-items:center;gap:10px;font-size:12px;color:#93a1b1;}',
'.lock-keys kbd{min-width:52px;text-align:center;padding:4px 8px;border-radius:6px;font-family:inherit;font-size:11px;font-weight:800;',
'color:#e8edf4;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);box-shadow:0 2px 0 rgba(0,0,0,.4);}',
'.lock-cta{text-align:center;padding:13px;border-radius:10px;font-size:14px;font-weight:900;letter-spacing:.12em;color:#1a1206;',
'background:linear-gradient(92deg,#ffb020,#ffd166);box-shadow:0 8px 26px rgba(255,176,32,.32);animation:pulseCta 1.8s ease-in-out infinite;}',
'@keyframes pulseCta{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}',
'#lock-msg{margin-top:12px;min-height:16px;text-align:center;font-size:12px;font-weight:700;color:#ff8a80;}',
'#task-tracker{position:absolute;top:12px;left:50%;transform:translateX(-50%);width:352px;max-width:44vw;',
'background:linear-gradient(160deg,rgba(20,27,38,.9),rgba(10,14,20,.92));border:1px solid rgba(255,255,255,.12);',
'border-radius:10px;padding:9px 12px;box-shadow:0 12px 34px rgba(0,0,0,.5);transition:opacity .15s;}',
'#task-tracker.hidden{opacity:0;visibility:hidden;}',
'#task-head{font-size:10px;font-weight:900;letter-spacing:.2em;color:#ffb020;margin-bottom:7px;display:flex;justify-content:space-between;}',
'.task-hint{color:#6b7787;letter-spacing:.06em;font-weight:700;}',
'.task-row{display:flex;align-items:center;gap:8px;padding:3px 0;font-size:12px;color:#6b7787;}',
'.task-row.active{color:#e8edf4;font-weight:700;}',
'.task-row.done{color:#4caf50;}',
'.task-mark{width:17px;height:17px;flex:0 0 17px;display:flex;align-items:center;justify-content:center;border-radius:4px;',
'font-size:10px;font-weight:900;background:rgba(255,255,255,.07);}',
'.task-row.active .task-mark{background:#ffb020;color:#1a1206;}',
'.task-row.done .task-mark{background:rgba(76,175,80,.2);color:#4caf50;}',
'.task-text{flex:1;min-width:0;}',
'.task-pct{font-size:10px;font-weight:800;color:#4fc3f7;}',
'@media(max-width:900px){#task-tracker{width:auto;left:12px;right:12px;transform:none;max-width:none;top:64px}',
'.lock-keys{grid-template-columns:1fr}.lock-title{font-size:28px}}',
''
  ]);
  wr(F.css, c);
}

/* ---------- 5. PROJECT_CONTEXT ---------- */
let cp = path.join(ROOT, 'PROJECT_CONTEXT.md');
if (!fs.existsSync(cp)) { const a = path.join(ROOT, 'docs', 'PROJECT_CONTEXT.md'); if (fs.existsSync(a)) cp = a; }
if (fs.existsSync(cp)) {
  let p = rd(cp);
  if (!p.includes('D1: вход в игру')) {
    const e = L([
'### 2026-11-22 (D1: вход в игру и обратная связь прохода)',
'- ✅ Pointer lock: promise.catch + pointerlockerror + пауза после ESC, стартовый экран с легендой управления',
'- ✅ Трекер «Фронт работ»: 6 живых шагов с процентами покрытия, H — скрыть',
'- ✅ Ведро стартует с 4 л воды — первый проход доступен сразу (валик → R → веди мышью)',
'- ✅ Приоритет действий: налив/пропитка выше открытия крана, E не закрывает кран вместо налива',
'- ✅ Проход работает инструментом в любой руке',
'- ✅ Частицы по траектории (капли/крошка), кольцо контакта на стене, валик прижимается к поверхности',
''
    ]);
    if (/#+\s*История изменений/.test(p)) p = p.replace(/(#+\s*История изменений\s*\n)/, '$1' + e);
    else p += '\n\n## История изменений\n' + e;
    wr(cp, p);
  }
}

/* ---------- 6. САМОПРОВЕРКА ---------- */
const g2 = rd(F.game), r2 = rd(F.rend), h2 = rd(F.html), c2 = rd(F.css);
ck((g2.match(/requestLock: function/g) || []).length === 1, 'game.js: requestLock ровно один');
ck(g2.includes('.catch(function ()') && g2.includes('pointerlockerror'), 'game.js: SecurityError перехвачен');
ck((g2.match(/setupInput: function/g) || []).length === 1, 'game.js: setupInput ровно один');
ck((g2.match(/loop: function/g) || []).length === 1, 'game.js: loop ровно один');
ck((g2.match(/updateStroke: function/g) || []).length === 1, 'game.js: updateStroke ровно один');
ck((g2.match(/getContextActions: function/g) || []).length === 1, 'game.js: меню-обёртка ровно одна');
ck(g2.includes('renderTasks') && g2.includes('taskState'), 'game.js: трекер задач');
ck(g2.includes('seedStartState'), 'game.js: стартовое состояние вызвано');
ck((r2.match(/spawnStrokeFX: function/g) || []).length === 1, 'renderer.js: частицы ровно одни');
ck((r2.match(/updateHeldTools: function/g) || []).length === 1, 'renderer.js: updateHeldTools ровно один');
ck(r2.includes('setContactRing') && r2.includes('seedStartState'), 'renderer.js: кольцо и стартовое ведро');
ck(h2.includes('id="lock-overlay"') && h2.includes('id="task-list"'), 'index.html: экран входа и трекер');
ck(c2.includes('#lock-overlay') && c2.includes('.task-row'), 'style.css: стили входа и трекера');
[F.game, F.rend].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + path.relative(ROOT, f)); }
  catch (e) { ck(false, 'node --check ' + path.relative(ROOT, f)); }
});
console.log(FAIL ? '\n❌ ЕСТЬ ОТКАЗЫ — пришли вывод.' : '\n🎉 D1 готово. Перезапусти Live Server → Ctrl+Shift+R.');
console.log('Быстрый тест (30 сек): клик по экрану → E по валику у левой стены → E по ведру (в нём уже 4 л воды) → валик посинел, заряд 100% → наведись на фиолетовые обои, ЗАЖМИ ЛКМ: кольцо на стене, покрытие 0% → ВЕДИ МЫШЬЮ: покрытие растёт, летят капли, валик крутится, заряд падает.');