(function () {
"use strict";
window.GameLogic = {
    keys: { w: false, a: false, s: false, d: false },
    isLocked: false,
    sweeping: false,
    broomCooldown: 0,
    dustpanCooldown: 0,
    yaw: 0,
    pitch: 0,
    pitchLimit: Math.PI / 2 - 0.05,
    mouseSensitivity: 0.002,
    playerRadius: 0.35,
    preferredHand: 'right',
    raycaster: null,
    rayCenter: null,
    lastHit: null,
    interactDistance: 2.5,
    rayFar: 6,
    tools: {
        scraper: { hotkey: '1', label: 'Скребок', speed: 1.0, staminaCost: 5, actions: { wallpaper: function (obj, hit) { window.GameRenderer.tearWallpaper(obj, hit.point, hit.uv); } }, hints: { wallpaper: 'E - Оторвать' } },
        roller: { hotkey: '2', label: 'Валик', speed: 1.0, staminaCost: 2, actions: { wallpaper: function (obj, hit) { window.GameRenderer.paintWall(obj, hit.point, hit.uv); } }, hints: { wallpaper: 'E - Покрасить' } },
        hands: { hotkey: '3', label: 'Руки', icon: '✋', speed: 1.0, staminaCost: 10, actions: { wallpaper: function (obj, hit) { window.GameRenderer.tearWallpaper(obj, hit.point, hit.uv); } }, hints: { wallpaper: 'E - Отрывать руками' } },
        broom: { hotkey: '4', label: 'Веник', icon: '🧹', speed: 1.0, staminaCost: 1, actions: {}, hints: {} },
        dustpan: { hotkey: '5', label: 'Совок', icon: '🥄', speed: 1.0, staminaCost: 2, actions: {}, hints: {} },
        bucket: { label: 'Ведро', icon: '🪣', speed: 1.0, staminaCost: 0, actions: {}, hints: {} },
         rag: { label: 'Тряпка', icon: '🧽', speed: 1.0, staminaCost: 1, actions: {}, hints: {} },
         tray: { label: 'Ванночка', icon: '🟦', speed: 1.0, staminaCost: 0, actions: {}, hints: {} },
         primer_can: { label: 'Грунтовка', icon: '⚪', speed: 1.0, staminaCost: 0, actions: {}, hints: {} },
        knife: { label: 'Нож', icon: '🔪', speed: 1.0, staminaCost: 1, actions: {}, hints: {} },
        tape_measure: { label: 'Рулетка', icon: '📏', speed: 1.0, staminaCost: 0, actions: {}, hints: {} }
    },
    staminaMinToWork: 10,
    staminaRegenPerSec: 12,
    lastRenderedStamina: 100,
    toolsPanelEl: null,
    staminaFillEl: null,
    staminaTextEl: null,
    trashEl: null,
    bagStatusEl: null,
    hintEl: null,
    heldItemEl: null,

    init: function () {
         this.raycaster = new THREE.Raycaster();
         this.raycaster.far = this.rayFar;
         this.rayCenter = new THREE.Vector2(0, 0);
         this.hintEl = document.getElementById("action-hint");
         this.toolsPanelEl = document.getElementById("tools-panel");
         this.staminaFillEl = document.getElementById("stamina-fill");
         this.staminaTextEl = document.getElementById("stamina-text");
         this.trashEl = document.getElementById("trash-count");
         this.bagStatusEl = document.getElementById("bag-status");
         if (window.GameRenderer.seedStartState) window.GameRenderer.seedStartState();
         if (this.initActionUI) this.initActionUI();
         if (this.initStrokeUI) this.initStrokeUI();
         this.updateHandsUI();
         this.renderStamina();
         this.renderTrash();
         this.renderTasks();
         this.setOverlay(true);
         this.setupInput();
         this.loop();
     },
     
     
     

    setupInput: function () {
    var self = this;
    this._qClosedMenu = false;
    document.addEventListener("keydown", function (e) {
        // placement.js: режим точной постановки перехватывает E/Q/F в capture-фазе;
        // этот guard — страховка, если событие дошло сюда (WASD/взгляд не блокируются)
        if (window.Placement && window.Placement.state.active &&
            (e.code === "KeyE" || e.code === "KeyQ" || e.code === "KeyF")) return;
        if (e.code === "Tab") e.preventDefault();
        if (self.menu && self.menu.open) {
            if (e.repeat) return;
            if (e.code === "KeyW" || e.code === "ArrowUp") { self.moveMenu(-1); return; }
            if (e.code === "KeyS" || e.code === "ArrowDown") { self.moveMenu(1); return; }
            if (e.code === "KeyE" || e.code === "Enter" || e.code === "Space") { self.keys.e = true; self.confirmMenu(); return; }
            if (e.code === "KeyQ" || e.code === "Escape") { self.closeMenu(); self._qClosedMenu = true; return; }
            var n = parseInt(e.key, 10);
            if (n >= 1 && n <= self.menu.items.length) { self.menu.index = n - 1; self.confirmMenu(); return; }
            return;
        }
        switch (e.code) {
            case "KeyW": self.keys.w = true; break;
            case "KeyA": self.keys.a = true; break;
            case "KeyS": self.keys.s = true; break;
            case "KeyD": self.keys.d = true; break;
            case "KeyE":
                if (e.repeat) return;
                self.keys.e = true; self.eHeldAt = performance.now();
                if (window.GameAudio) window.GameAudio.resume();
                break;
            case "KeyQ":
                if (e.repeat) return;
                self.keys.q = true;
                self.qHeldAt = performance.now();
                if (self.process) { self.cancelProcess(); return; }
                break;
            case "KeyR": if (!e.repeat) self.quickChargeRoller(); break;
            case "KeyF": if (!e.repeat) self.flipAimTarget(); break;
            case "KeyM": if (!e.repeat) self.toggleSound(); break;
            case "KeyH": if (!e.repeat) self.toggleTasks(); break;
            case "KeyI": if (!e.repeat) { var m2 = window.GameRenderer.heldToolMeshes.right || window.GameRenderer.heldToolMeshes.left; if (m2 && window.IS) window.IS.card(m2); } break;
            case "Tab": if (!e.repeat) self.swapHands(); break;
        }
    });
    document.addEventListener("keyup", function (e) {
        // placement.js: страховка для E/Q (dropFromHands/primaryAction не должны сработать после commit/cancel)
        if (window.Placement && window.Placement.state.active &&
            (e.code === "KeyE" || e.code === "KeyQ" || e.code === "KeyF")) return;
        switch (e.code) {
            case "KeyW": self.keys.w = false; break;
            case "KeyA": self.keys.a = false; break;
            case "KeyS": self.keys.s = false; break;
            case "KeyD": self.keys.d = false; break;
            case "KeyQ":
                var qHeld = performance.now() - (self.qHeldAt || 0);
                self.keys.q = false;
                if (self._qClosedMenu) { self._qClosedMenu = false; return; }
                if (qHeld < 400) { self.dropFromHands(); }
                else {
                    var side = window.GameData.rightHand ? "right" : (window.GameData.leftHand ? "left" : null);
                    if (side && window.GameRenderer.softPlace) {
                        window.GameRenderer.softPlace(side);
                        window.GameData.freeHand(side);
                        self.showHintText("Предмет аккуратно поставлен");
                        self.renderHeldItems();
                    }
                }
                break;
            case "KeyE":
                var held = performance.now() - (self.eHeldAt || 0);
                self.keys.e = false;
                if (self.process) { self.cancelProcess(); break; }
                if (self.menu && self.menu.open) break;
                if (held < (self.HOLD_MS || 260)) {
                    var t = self.currentTarget();
                    if (t && self.strokeKindFor(t.ud)) self.dabAtTarget();
                    else self.primaryAction();
                }
                break;
        }
    });
    var canvas = window.GameRenderer.renderer.domElement;
    document.addEventListener("click", function () {
        if (window.GameAudio) window.GameAudio.resume();
        self.requestLock();
    });
    document.addEventListener("pointerlockerror", function () {
        self._lockFailAt = performance.now();
        self.setLockMsg("Захват отклонён браузером. Подожди 1 секунду и кликни снова.");
    });
    document.addEventListener("mousedown", function (e) {
        if (!self.isLocked) return;
        // placement.js: ЛКМ в режиме постановки — commit (страховка, основной путь — capture в placement.js)
        if (window.Placement && window.Placement.state.active) {
            if (e.button === 0) window.Placement.commit();
            else if (e.button === 2) window.Placement.cancel();
            return;
        }
        if (e.button === 0) {
            if (self.menu && self.menu.open) { self.confirmMenu(); return; }
            self.sweeping = true;
            self.beginStroke();
        }
        if (e.button === 2) {
            e.preventDefault();
            if (self.menu && self.menu.open) self.closeMenu();
            else if (window.GameData.handWith("tape_measure")) window.GameRenderer.clearTapeMeasure();
        }
    });
    document.addEventListener("mouseup", function (e) {
        if (e.button === 0) { self.sweeping = false; self.endStroke(); }
    });
    document.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    document.addEventListener("wheel", function (e) {
        if (!self.isLocked) return;
        // placement.js: колесо в режиме постановки — поворот призрака (страховка)
        if (window.Placement && window.Placement.state.active) {
            window.Placement.rotate(e.deltaY > 0 ? 1 : -1);
            return;
        }
        var dir = e.deltaY > 0 ? 1 : -1;
        if (self.menu && self.menu.open) { self.moveMenu(dir); return; }
        if (self.stroke) return;
        var t = self.currentTarget();
        if (t && window.GameRenderer.rotateObjectYClamped) window.GameRenderer.rotateObjectYClamped(t.obj, dir);
    }, { passive: true });
    document.addEventListener("pointerlockchange", function () {
        self.isLocked = (document.pointerLockElement === canvas);
        self.setOverlay(!self.isLocked);
        if (!self.isLocked) {
            self._lockFailAt = performance.now();
            self.keys.w = self.keys.a = self.keys.s = self.keys.d = false;
            self.keys.e = false; self.keys.q = false; self.sweeping = false;
            self.endStroke();
            if (self.closeMenu) self.closeMenu();
            if (self.process) self.cancelProcess();
        } else { self.setLockMsg(""); }
    });
    document.addEventListener("mousemove", function (e) {
        if (!self.isLocked || (self.menu && self.menu.open)) return;
        self.yaw -= e.movementX * self.mouseSensitivity;
        self.pitch -= e.movementY * self.mouseSensitivity;
        self.pitch = Math.max(-self.pitchLimit, Math.min(self.pitchLimit, self.pitch));
    });
},
     
     
     

    swapHands: function () {
        var data = window.GameData;
        var rItem = data.rightHand;
        var lItem = data.leftHand;
        if (!rItem && !lItem) {
            this.showHintText("Руки пусты - перекладывать нечего");
            return;
        }
        data.rightHand = lItem;
        data.leftHand = rItem;
        var rMesh = window.GameRenderer.heldToolMeshes.right;
        var lMesh = window.GameRenderer.heldToolMeshes.left;
        window.GameRenderer.heldToolMeshes.right = lMesh;
        window.GameRenderer.heldToolMeshes.left = rMesh;
        var bag = window.GameRenderer.trashBag;
        if (bag && bag.userData && bag.userData.isCarried) {
            bag.userData.carriedSide = (bag.userData.carriedSide === 'right') ? 'left' : 'right';
        }
        this.renderHeldItems();
        data.addHistory("Предметы переложены: Правая=" + (data.rightHand || "пусто") + ", Левая=" + (data.leftHand || "пусто"));
        this.showHintText("Предметы переложены");
    },

    handLabel: function (side) {
        return side === 'left' ? 'левую' : 'правую';
    },

    getTool: function () {
        var name = window.GameData.rightHand;
        if (!name) return null;
        return this.tools[name] || null;
    },

    buildHint: function (userData) {
         var obj = this.lastHit ? this.resolveInteractable(this.lastHit.object) : { userData: userData };
         var kind = this.strokeKindFor(userData);
         if (kind) {
             // kind может прийти из Hooks.registerStroke (напр. "ragwipe") — его нет в STROKE_KINDS
             var info = this.STROKE_KINDS[kind] || (window.Hooks && window.Hooks.strokeDef(kind));
             var res = (kind === "tear" || kind === "dry" || kind === "wipe" || !info || info.cost === undefined)
                 ? "силы " + Math.round(window.GameData.stamina)
                 : "заряд " + Math.round((window.GameData.rollerCharge || 0) * 100) + "%";
             return "ЛКМ + ВЕДИ МЫШЬЮ — " + ((info && info.label) || kind) + " · " + res;
         }
         var items = this.getContextActions(obj, userData);
         if (!items.length) return userData.type === "wallpaper" ? "Возьми валик или скребок" : "";
         var pick = null;
         for (var i = 0; i < items.length; i++) if (!items[i].disabled) { pick = items[i]; break; }
         if (!pick) return (items[0].reason || "Недоступно") + " · удерживай E — все действия";
         return "E — " + pick.label + (items.length > 1 ? "  ·  удерживай E — выбор (" + items.length + ")" : "");
     },
     
     
     

    handleInteraction: function () { this.primaryAction(); },
     

    takeToolToHand: function (obj, ud) {
    var data = window.GameData;
    var side = data.giveItemToHand(ud.toolName, this.preferredHand);
    if (!side) {
        window.GameData.ui.currentHint = "Руки заняты, сначала освободи";
        window.GameData.ui.hintVisible = true;
        this.renderHint();
        return;
    }
    window.GameRenderer.attachToolToHand(obj, side);
    data.addHistory("Взято в " + this.handLabel(side) + " руку: " + ud.name);
    this.renderHeldItems();
    // Полный сброс: предмет взят, действие завершено
    this.lastHit = null;
    this.keys.e = false;
    this.eHeldAt = 0;
    this._raycastCooldown = 300; // 300мс без подсказок и меню
    if (this.closeMenu) this.closeMenu();
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    this.renderHint();
},

    dropFromHands: function () {
        var data = window.GameData;
        if (this.isCarryingBag()) {
            this.dropBagHere();
            return;
        }
        var side = data.rightHand ? 'right' : (data.leftHand ? 'left' : null);
        if (!side) return;
        var mesh = window.GameRenderer.detachToolToGround(side);
        if (!mesh) {
            data.freeHand(side);
            this.renderHeldItems();
            return;
        }
        data.freeHand(side);
        data.addHistory("Положено на пол: " + mesh.userData.name);
        this.renderHeldItems();
    },

    fillBucketAtSink: function (sink) {
        var data = window.GameData;
        var bucket = this.getBucketMesh();
        if (!bucket) {
            this.showHintText("Возьми ведро в руки");
            return;
        }
        var ud = bucket.userData;
        if (ud.volumeUsed >= ud.volume) {
            this.showHintText("Ведро уже полно");
            return;
        }
        ud.volumeUsed = ud.volume;
        ud.content = 'water';
        this.showHintText("Ведро наполнено (" + ud.volume + "л)");
        data.addHistory("Ведро наполнено водой: " + ud.volume + " л");
        this.renderHeldItems();
    },

    pourCanisterIntoBucket: function (can, userData) {
        var data = window.GameData;
        var bucket = this.getBucketMesh();
        if (!bucket) {
            this.showHintText("Возьми ведро в руки");
            return;
        }
        var bud = bucket.userData;
        var kind = userData.type === 'glue_can' ? 'glue' : 'primer';
        if (bud.content && bud.content !== kind) {
            this.showHintText("В ведре уже другое содержимое");
            return;
        }
        var room = bud.volume - bud.volumeUsed;
        var amount = Math.min(userData.volume || 5, room);
        if (amount <= 0) {
            this.showHintText("Ведро полно");
            return;
        }
        bud.volumeUsed += amount;
        bud.content = kind;
        userData.volume -= amount;
        if (userData.volume <= 0) {
            window.GameRenderer.scene.remove(can);
            var idx = window.GameRenderer.interactableObjects.indexOf(can);
            if (idx !== -1) window.GameRenderer.interactableObjects.splice(idx, 1);
        }
        this.showHintText(kind === 'glue' ? "Клей перелит в ведро" : "Грунтовка перелита в ведро");
        data.addHistory("Перелито в ведро: " + amount + " л (" + kind + ")");
        this.renderHeldItems();
    },

    cutWallpaperPiece: function (roll) {
        var data = window.GameData;
        if (!data.handWith('knife')) {
            this.showHintText("Нужен нож");
            return;
        }
        var piece = window.GameRenderer.createCutWallpaperPiece(roll.position.x, roll.position.z);
        if (!piece) return;
        data.addHistory("Отрезан кусок обоев");
        this.showHintText("Кусок обоев отрезан (1 × 2.7 м)");
    },

    getBucketMesh: function () {
        var side = window.GameData.handWith('bucket');
        if (!side) return null;
        return window.GameRenderer.heldToolMeshes[side];
    },

         // === A.1: ЗАРЯДКА ВАЛИКА ИЗ ВЕДРА ===
     chargeRollerFromBucket: function (bucketMesh) {
         var data = window.GameData;
         if (data.handWith('roller') !== 'right') { this.showHintText("Валик должен быть в правой руке"); return; }
         var bud = bucketMesh.userData;
         if (!bud.content || !(bud.volumeUsed > 0)) { this.showHintText("Ведро пусто — наполни у умывальника или залей канистру"); return; }
         var roller = window.GameRenderer.heldToolMeshes.right;
         if (!roller) { this.showHintText("Валик не найден в руке"); return; }
         var kind = bud.content;
         bud.volumeUsed = Math.max(0, bud.volumeUsed - 1);
         if (bud.volumeUsed <= 0) bud.content = null;
         data.rollerState = kind;
         this.updateRollerVisual(roller, kind);
         var names = { water: 'водой', primer: 'грунтовкой', glue: 'клеем' };
         this.showHintText("Валик заряжен " + (names[kind] || kind));
         data.addHistory("Валик заряжен: " + kind + ". В ведре осталось " + bud.volumeUsed + " л");
         this.renderHeldItems();
     },
     updateRollerVisual: function (roller, state) {
         var colors = { water: 0x3498db, primer: 0xcccccc, glue: 0xf5d76e };
         var color = colors[state] || 0x8d8d8d;
         roller.traverse(function (n) {
             if (n.isMesh && n.geometry && n.geometry.type === 'CylinderGeometry' &&
                 n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) {
                 n.material.color.setHex(color);
                 // База затемнения от влаги должна следовать за цветом состава
                 n.userData._bc = color;
             }
         });
     },
     quickChargeRoller: function () {
         var data = window.GameData;
         if (!data.handWith("roller")) { this.showHintText("R: валик должен быть в руке"); return; }
         var side = data.handWith("bucket");
         if (!side) { this.showHintText("R: ведро должно быть в другой руке"); return; }
         var bucket = window.GameRenderer.heldToolMeshes[side];
         if (!bucket) { this.showHintText("R: ведро не найдено"); return; }
         var acts = this.getContextActions(bucket, bucket.userData);
         for (var i = 0; i < acts.length; i++) { if (acts[i].id === "charge") { this.startAction(acts[i]); return; } }
         this.showHintText("R: нечего заряжать");
     },
     
         // === B1: КОНТЕКСТНЫЕ ДЕЙСТВИЯ + ПРОЦЕССЫ ===
    HOLD_MS: 260,
    FLOW_TAP: 1.2,
    FLOW_POUR: 0.8,
    FLOW_DRAIN: 2.0,
    initActionUI: function () {
        this.menuEl = document.getElementById("action-menu");
        this.menuListEl = document.getElementById("menu-list");
        this.menuTitleEl = document.getElementById("menu-title");
        this.processEl = document.getElementById("process-bar");
        this.processLabelEl = document.getElementById("process-label");
        this.processFillEl = document.getElementById("process-fill");
        this.processPctEl = document.getElementById("process-pct");
        this.processHintEl = document.getElementById("process-hint");
        this.soundChipEl = document.getElementById("sound-chip");
        this.menu = { open: false, items: [], index: 0, obj: null, ud: null };
        this.process = null;
        this.eHeldAt = 0;
        this.keys.e = false;
        this.updateSoundChip();
    },
    updateSoundChip: function () {
        if (!this.soundChipEl) return;
        var on = window.GameData.soundOn;
        this.soundChipEl.textContent = on ? "🔊 Звук вкл · M" : "🔇 Звук выкл · M";
        this.soundChipEl.className = on ? "sound-on" : "sound-off";
    },
    toggleSound: function () {
        var on = !window.GameData.soundOn;
        window.GameData.soundOn = on;
        if (window.GameAudio) {
            window.GameAudio.setMuted(!on);
            var R = window.GameRenderer;
            window.GameAudio.setWater(on && R.tapValve && R.tapValve.userData.open);
        }
        this.updateSoundChip();
        this.showHintText(on ? "Звук включён" : "Звук выключен");
    },
    currentTarget: function () {
        if (!this.lastHit) return null;
        if (this.lastHit.distance > this.interactDistance) return null;
        var obj = this.resolveInteractable(this.lastHit.object);
        return { obj: obj, ud: obj.userData || {} };
    },
    rollerMesh: function () {
         var s = window.GameData.handWith("roller");
         return s ? window.GameRenderer.heldToolMeshes[s] : null;
     },
     
    paintRoller: function (mesh, state) {
         var data = window.GameData;
         data.rollerCharge = state ? (data.rollerChargeMax || 1.0) : 0;
         if (mesh) {
             var colors = { water: 0x3498db, primer: 0xcccccc, glue: 0xf5d76e };
             var c = colors[state] || 0x8d8d8d;
             mesh.traverse(function (n) {
                 if (n.isMesh && n.geometry && n.geometry.type === "CylinderGeometry" &&
                     n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) {
                     n.material.color.setHex(c);
                     // База затемнения от влаги должна следовать за цветом состава
                     n.userData._bc = c;
                 }
             });
         }
         this.renderHeldItems();
     },
     
    liquidName: function (k) { return { water: "вода", primer: "грунтовка", glue: "клей" }[k] || "пусто"; },
    getContextActionsBase: function (obj, ud) {
        var self = this, data = window.GameData, R = window.GameRenderer, acts = [];
        var type = ud.type;
        function add(a) { acts.push(a); }
        function hand(name) { var s = data.handWith(name); return s ? { side: s, mesh: R.heldToolMeshes[s] } : null; }
        function bucket() { return hand("bucket"); }
        function tray() { return hand("tray"); }
        function canister() { return hand("glue_can") || hand("primer_can"); }
        function tapOpen() { return !!(R.tapValve && R.tapValve.userData.open); }
        function freeHand() { return !data.rightHand || !data.leftHand; }
        function take() {
            if (!ud.toolName || ud.isHeld || ud.isCarried) return;
            add({ id: "take", label: "Взять: " + (ud.name || "предмет"), icon: "✋",
                disabled: !freeHand(), reason: "Руки заняты — освободи (Q)",
                run: function () { self.takeToolToHand(obj, ud); } });
        }
        function tapToggle() {
            var open = tapOpen();
            add({ id: "tap", label: open ? "Закрыть кран" : "Открыть кран", icon: open ? "🔴" : "🟢",
                run: function () { R.setTapOpen(!open); self.showHintText(open ? "Кран закрыт" : "Кран открыт — вода течёт"); } });
        }
        function chargeFrom(bmesh) {
            var bu = bmesh.userData, rs = data.handWith("roller");
            add({ id: "charge", label: "Пропитать валик (" + self.liquidName(bu.content) + ")", icon: "🎨",
                disabled: !rs || !bu.content || !(bu.volumeUsed > 0),
                reason: !rs ? "Валик должен быть в руке" : "Ведро пусто — набери воду или залей канистру",
                duration: 2.6, progress: "Пропитка валика",
                onDone: function () {
                    var kind = bu.content;
                    bu.volumeUsed = Math.max(0, (bu.volumeUsed || 0) - 1);
                    if (bu.volumeUsed <= 0.001) { bu.volumeUsed = 0; bu.content = null; }
                    data.rollerState = kind;
                    self.paintRoller(R.heldToolMeshes[data.handWith("roller")], kind);
                    self.showHintText("Валик пропитан: " + self.liquidName(kind));
                    data.addHistory("Валик пропитан: " + kind);
                    self.renderHeldItems();
                } });
        }
        function transfer(srcUd, dstUd, rate, label, isTray) {
            var kind = srcUd.content !== undefined ? srcUd.content : (srcUd.type === "glue_can" ? "glue" : "primer");
            var srcVol = function () { return srcUd.content !== undefined ? (srcUd.volumeUsed || 0) : (srcUd.volume || 0); };
            var dstCap = isTray ? (dstUd.capacity || 2) : (dstUd.volume || 10);
            var dstVol = function () { return isTray ? (dstUd.fill || 0) : (dstUd.volumeUsed || 0); };
            var dstKind = isTray ? dstUd.liquidType : dstUd.content;
            var room = dstCap - dstVol();
            var amount = Math.min(srcVol(), room);
            var badMix = dstVol() > 0.01 && dstKind && dstKind !== kind;
            add({ id: "pour", label: label, icon: "🫗",
                disabled: amount <= 0.01 || badMix,
                reason: badMix ? "Другая жидкость — сначала вылей" : (srcVol() <= 0.01 ? "Источник пуст" : "Приёмник полон"),
                duration: Math.max(0.5, amount / rate), progress: label,
                onTick: function (dt) {
                    var move = Math.min(rate * dt, srcVol(), dstCap - dstVol());
                    if (move <= 0) return;
                    if (srcUd.content !== undefined) { srcUd.volumeUsed -= move; if (srcUd.volumeUsed <= 0.001) { srcUd.volumeUsed = 0; srcUd.content = null; } }
                    else { srcUd.volume -= move; }
                    if (isTray) { dstUd.fill = (dstUd.fill || 0) + move; dstUd.liquidType = kind; R.updateTrayVisual(obj.userData === dstUd ? obj : null); }
                    else { dstUd.volumeUsed = (dstUd.volumeUsed || 0) + move; dstUd.content = kind; }
                    self.renderHeldItems();
                },
                autoDone: function () { return srcVol() <= 0.001 || (dstCap - dstVol()) <= 0.001; },
                onDone: function () { self.showHintText("Перелито: " + self.liquidName(kind)); data.addHistory("Перелив: " + kind); self.renderHeldItems(); },
                onCancel: function () { self.showHintText("Перелив прерван"); self.renderHeldItems(); } });
        }
        if (type === "tap_valve") { tapToggle(); return acts; }
        if (type === "sink") {
            tapToggle();
            var b = bucket();
            if (b) {
                var bu = b.mesh.userData;
                var need = (bu.volume || 10) - (bu.volumeUsed || 0);
                var mix = (bu.volumeUsed || 0) > 0.01 && bu.content && bu.content !== "water";
                add({ id: "fill", label: "Наполнить ведро водой", icon: "🚰",
                    disabled: !tapOpen() || need <= 0.01 || mix,
                    reason: mix ? "В ведре другая жидкость — сначала вылей" : (!tapOpen() ? "Кран закрыт — сначала открой кран" : "Ведро уже полно"),
                    duration: Math.max(0.5, need / self.FLOW_TAP), progress: "Наполнение ведра",
                    onTick: function (dt) {
                        var a = Math.min(self.FLOW_TAP * dt, (bu.volume || 10) - (bu.volumeUsed || 0));
                        bu.volumeUsed = (bu.volumeUsed || 0) + a; bu.content = "water"; self.renderHeldItems();
                    },
                    autoDone: function () { return (bu.volumeUsed || 0) >= (bu.volume || 10) - 0.001; },
                    onDone: function () { self.showHintText("Ведро наполнено: " + (bu.volumeUsed || 0).toFixed(1) + " л"); data.addHistory("Ведро наполнено водой"); self.renderHeldItems(); },
                    onCancel: function () { self.showHintText("Прервано: в ведре " + (bu.volumeUsed || 0).toFixed(1) + " л"); self.renderHeldItems(); } });
                add({ id: "drain", label: "Вылить ведро в раковину", icon: "🕳️",
                    disabled: !((bu.volumeUsed || 0) > 0.01), reason: "Ведро пусто",
                    duration: Math.max(0.5, (bu.volumeUsed || 0) / self.FLOW_DRAIN), progress: "Слив в раковину",
                    onTick: function (dt) {
                        var a = Math.min(self.FLOW_DRAIN * dt, bu.volumeUsed || 0);
                        bu.volumeUsed -= a;
                        if (bu.volumeUsed <= 0.001) { bu.volumeUsed = 0; bu.content = null; }
                        self.renderHeldItems();
                    },
                    autoDone: function () { return !((bu.volumeUsed || 0) > 0.001); },
                    onDone: function () { self.showHintText("Ведро пусто"); self.renderHeldItems(); } });
            }
            if (data.handWith("roller")) {
                add({ id: "wetr", label: "Смочить валик под краном", icon: "🎨",
                    disabled: !tapOpen(), reason: "Кран закрыт — сначала открой кран",
                    duration: 3.0, progress: "Смачивание валика",
                    onDone: function () {
                        data.rollerState = "water";
                        self.paintRoller(self.rollerMesh(), "water");
                        self.showHintText("Валик смочен водой"); data.addHistory("Валик смочен под краном"); self.renderHeldItems();
                    } });
            }
            if (data.handWith("rag")) {
                add({ id: "wetrag", label: "Намочить тряпку", icon: "🧽",
                    disabled: !tapOpen(), reason: "Кран закрыт",
                    duration: 2.0, progress: "Смачивание тряпки",
                    onDone: function () {
                        var m = R.heldToolMeshes[data.handWith("rag")];
                        if (m && window.IS) window.IS.addWet(m, 0.6);
                        data.ragWet = true;
                        self.showHintText("Тряпка мокрая"); self.renderHeldItems();
                    } });
                add({ id: "washrag", label: "Постирать тряпку", icon: "🫧",
                    disabled: !tapOpen(), reason: "Кран закрыт",
                    duration: 3.2, progress: "Стирка тряпки",
                    onDone: function () {
                        var m = R.heldToolMeshes[data.handWith("rag")];
                        if (m && window.IS) {
                            var s = window.IS.state(m);
                            s.wet = 0.85; s.wrung = false; s.dirt = 0;
                            m.userData.wetness = 0.85;
                            R.tintWetProp(m, 0.85);
                        }
                        data.ragWet = true; data.ragDirty = false;
                        self.showHintText("Тряпка чистая и мокрая"); self.renderHeldItems();
                    } });
            }
            return acts;
        }
        if (type === "bucket") {
            chargeFrom(obj);
            var cn = canister();
            if (cn) {
                if (!cn.mesh.userData.open) add({ id: "pour", label: "Перелить из канистры в ведро", icon: "🫗", disabled: true, reason: "Канистра закрыта — открой крышку" });
                else transfer(cn.mesh.userData, ud, self.FLOW_POUR, "Перелив канистра → ведро", false);
            }
            var tr = tray();
            if (tr) transfer(ud, tr.mesh.userData, self.FLOW_POUR, "Перелив ведро → ванночка", true);
            add({ id: "spillb", label: "Вылить ведро на пол", icon: "💧",
                disabled: !((ud.volumeUsed || 0) > 0.01), reason: "Ведро пусто",
                duration: Math.max(0.5, (ud.volumeUsed || 0) / self.FLOW_DRAIN), progress: "Слив на пол",
                onTick: function (dt) {
                    var a = Math.min(self.FLOW_DRAIN * dt, ud.volumeUsed || 0);
                    ud.volumeUsed -= a;
                    if (ud.volumeUsed <= 0.001) { ud.volumeUsed = 0; ud.content = null; }
                    self.renderHeldItems();
                },
                onDone: function () { R.makeSpill(obj.position.x, obj.position.z, ud.content || "water", 0.45); self.showHintText("Лужа на полу — вытри тряпкой"); self.renderHeldItems(); } });
            take();
            return acts;
        }
        if (type === "glue_can" || type === "primer_can") {
            add({ id: "cap", label: ud.open ? "Закрыть крышку" : "Открыть крышку", icon: ud.open ? "🔒" : "🔓",
                run: function () { R.setCanisterOpen(obj, !ud.open); self.showHintText(ud.open ? "Канистра открыта" : "Канистра закрыта"); self.renderHeldItems(); } });
            var b2 = bucket();
            if (b2) {
                if (!ud.open) add({ id: "pour", label: "Перелить в ведро", icon: "🫗", disabled: true, reason: "Сначала открой крышку" });
                else transfer(ud, b2.mesh.userData, self.FLOW_POUR, "Перелив канистра → ведро", false);
            }
            var t2 = tray();
            if (t2) {
                if (!ud.open) add({ id: "pourtray", label: "Налить в ванночку", icon: "🫗", disabled: true, reason: "Сначала открой крышку" });
                else transfer(ud, t2.mesh.userData, self.FLOW_POUR, "Налив в ванночку", true);
            }
            take();
            return acts;
        }
        if (type === "tray") {
            var cn2 = canister();
            if (cn2 && cn2.mesh.userData.open) transfer(cn2.mesh.userData, ud, self.FLOW_POUR, "Налив в ванночку", true);
            var b3 = bucket();
            if (b3) transfer(b3.mesh.userData, ud, self.FLOW_POUR, "Долить из ведра в ванночку", true);
            add({ id: "emptytray", label: "Вылить ванночку на пол", icon: "💧",
                disabled: !((ud.fill || 0) > 0.01), reason: "Ванночка пуста",
                duration: 1.4, progress: "Слив ванночки",
                onDone: function () { R.makeSpill(obj.position.x, obj.position.z, ud.liquidType || "glue", 0.35); ud.fill = 0; ud.liquidType = null; R.updateTrayVisual(obj); self.showHintText("Ванночка пуста"); self.renderHeldItems(); } });
            if (data.handWith("roller")) {
                add({ id: "chargetray", label: "Пропитать валик из ванночки", icon: "🎨",
                    disabled: !((ud.fill || 0) > 0.05), reason: "Ванночка пуста",
                    duration: 2.2, progress: "Пропитка валика",
                    onDone: function () {
                        var kind = ud.liquidType || "glue";
                        ud.fill = Math.max(0, (ud.fill || 0) - 0.4);
                        if (ud.fill <= 0.01) { ud.fill = 0; ud.liquidType = null; }
                        R.updateTrayVisual(obj);
                        data.rollerState = kind;
                        self.paintRoller(self.rollerMesh(), kind);
                        self.showHintText("Валик пропитан: " + self.liquidName(kind)); self.renderHeldItems();
                    } });
            }
            take();
            return acts;
        }
        if (type === "spill") {
            add({ id: "wipe", label: "Вытереть тряпкой", icon: "🧽",
                disabled: !data.handWith("rag"), reason: "Нужна тряпка в руке",
                duration: data.ragWet ? 1.6 : 3.0, progress: "Оттирание пролива",
                onDone: function () { R.removeSpill(obj); data.ragDirty = true; self.showHintText("Пол чистый — тряпка грязная"); self.renderHeldItems(); } });
            return acts;
        }
        if (type === "wallpaper") {
            var rs = data.handWith("roller");
            var pieceSide = data.handWith("wallpaper_piece");
            if (pieceSide) {
                var pm = R.heldToolMeshes[pieceSide];
                add({ id: "stick", label: "Приклеить кусок обоев", icon: "🧻",
                    disabled: !pm.userData.glued || (ud.primed || 0) <= 0,
                    reason: (ud.primed || 0) <= 0 ? "Стена не загрунтована" : "Кусок не намазан клеем",
                    duration: 2.0, progress: "Поклейка полотна",
                    onDone: function () {
                        var n = R._stickNormal.copy(self.lastHit.face.normal).transformDirection(obj.matrixWorld);
                        self.tryStickWallpaperPiece(obj, ud, pieceSide, n);
                    } });
            }
            if (rs && data.rollerState === "water") {
                add({ id: "wet", label: "Размочить обои водой", icon: "💧", duration: 1.1, progress: "Размачивание обоев",
                    onDone: function () { ud.wet = true; self.showHintText("Обои размочены — скребок пойдёт ×3"); data.addHistory("Обои размочены"); } });
            }
            if (rs && data.rollerState === "primer") {
                add({ id: "prime", label: "Загрунтовать участок", icon: "⚪", duration: 1.3, progress: "Грунтовка стены",
                    onDone: function () { R.primerWall(obj, self.lastHit.point, self.lastHit.uv); self.showHintText("Грунтовка: " + Math.round((ud.primed || 0) * 100) + "%"); } });
            }
            if (rs && data.rollerState === "glue") {
                add({ id: "gluew", label: "Нанести клей на стену", icon: "🟡", duration: 1.3, progress: "Нанесение клея",
                    onDone: function () { R.glueWall(obj, self.lastHit.point, self.lastHit.uv); self.showHintText("Клей нанесён"); } });
            }
            if (data.handWith("scraper")) {
                add({ id: "tear", label: ud.wet ? "Оторвать обои (мокрые ×3)" : "Оторвать обои", icon: "🖌️",
                    disabled: data.stamina < self.staminaMinToWork, reason: "Нет сил — отдохни",
                    run: function () {
                        var passes = ud.wet ? 3 : 1;
                        for (var i = 0; i < passes; i++) R.tearWallpaper(obj, self.lastHit.point, self.lastHit.uv);
                        data.stamina = Math.max(0, data.stamina - 5); self.renderStamina();
                    } });
            }
            if (!rs && !data.handWith("scraper") && !pieceSide) {
                add({ id: "hands", label: "Отрывать руками (медленно)", icon: "✋", duration: 1.8, progress: "Сдирание руками",
                    disabled: data.stamina < self.staminaMinToWork, reason: "Нет сил — отдохни",
                    onDone: function () { R.tearWallpaper(obj, self.lastHit.point, self.lastHit.uv); data.stamina = Math.max(0, data.stamina - 10); self.renderStamina(); } });
            }
            return acts;
        }
        if (type === "wallpaper_piece") {
            if (data.handWith("roller") && data.rollerState === "glue") {
                add({ id: "gluep", label: "Намазать кусок клеем", icon: "🟡",
                    disabled: !ud.flipped || ud.glued, reason: ud.glued ? "Уже намазан" : "Переверни подложкой вверх (F)",
                    duration: 1.8, progress: "Нанесение клея на кусок",
                    onDone: function () { self.glueWallpaperPieceOnFloor(obj); } });
            }
            add({ id: "flip", label: ud.flipped ? "Перевернуть лицевой вверх" : "Перевернуть подложкой вверх", icon: "🔄",
                run: function () { R.toggleRollOrientation(obj); self.renderHeldItems(); } });
            if (data.handWith("knife")) {
                add({ id: "half", label: "Разрезать кусок пополам", icon: "🔪", duration: 1.8, progress: "Раскрой полотна",
                    onDone: function () {
                        var h = (obj.geometry.parameters && obj.geometry.parameters.height) || 2.7;
                        var x = obj.position.x, z = obj.position.z;
                        R.scene.remove(obj);
                        var i1 = R.interactableObjects.indexOf(obj); if (i1 !== -1) R.interactableObjects.splice(i1, 1);
                        R.createCutWallpaperPiece(x - 0.9, z - h / 4, h / 2);
                        R.createCutWallpaperPiece(x - 0.9, z + h / 4, h / 2);
                        self.showHintText("Кусок разрезан пополам");
                    } });
            }
            add({ id: "takep", label: "Взять кусок обоев", icon: "✋",
                disabled: !freeHand(), reason: "Руки заняты",
                run: function () { self.pickUpWallpaperPiece(obj, ud); } });
            return acts;
        }
        if (type === "wallpaper_roll") {
            add({ id: "cut", label: "Отрезать полотно (нужен замер)", icon: "🔪",
                disabled: !data.handWith("knife"), reason: "Нужен нож в руке",
                duration: 2.2, progress: "Раскрой рулона",
                onDone: function () { self.cutWallpaperPiece(obj); } });
            add({ id: "pose", label: ud.upright ? "Положить рулон лёжа" : "Поставить рулон стоя", icon: "🔄",
                run: function () { R.toggleRestPose(obj); } });
            take();
            return acts;
        }
        if (type === "trashBag") {
            if (data.handWith("dustpan") && data.dustpanFill > 0) {
                add({ id: "empty", label: "Вытряхнуть совок в мешок", icon: "🥄", run: function () { self.emptyDustpanIntoBag(); } });
            }
            if (ud.isCarried) {
                if (self.isNearExit() && data.trashCount > 0) add({ id: "out", label: "Вынести мусор", icon: "🚪", run: function () { self.emptyBagAtExit(); } });
                add({ id: "put", label: "Поставить мешок на пол", icon: "⬇️", run: function () { self.dropBagHere(); } });
            } else {
                add({ id: "takeb", label: "Взять мешок", icon: "✋", disabled: !freeHand(), reason: "Руки заняты", run: function () { self.pickUpBag(); } });
            }
            return acts;
        }
        if (type === "exit") {
            add({ id: "out", label: "Вынести мусор", icon: "🚪", disabled: !(data.trashCount > 0), reason: "Мусора нет",
                run: function () { self.emptyBagAtExit(); } });
            return acts;
        }
        if (ud.isDebris) {
            add({ id: "pick", label: "Подобрать мусор рукой", icon: "✋",
                disabled: data.trashCount >= data.maxTrash, reason: "Мешок полон",
                run: function () { self.removeDebris(obj); data.trashCount++; self.renderTrash(); self.showHintText("Мусор в мешке: " + data.trashCount); } });
            return acts;
        }
        if (type === "tool" && !ud.isHeld) { take(); return acts; }
        take();
        if (!acts.length) add({ id: "look", label: "Осмотреть: " + (ud.name || "объект"), icon: "👁️", run: function () { self.showHintText(ud.name || "Ничего особенного"); } });
        return acts;
    },
    openMenu: function () {
        var t = this.currentTarget();
        if (!t) { this.showHintText("Подойди ближе и наведись на предмет"); return; }
        var items = this.getContextActions(t.obj, t.ud);
        if (!items.length) { this.showHintText("Нет доступных действий"); return; }
        this.menu = { open: true, items: items, index: 0, obj: t.obj, ud: t.ud };
        for (var i = 0; i < items.length; i++) { if (!items[i].disabled) { this.menu.index = i; break; } }
        this.renderMenu();
        if (window.GameAudio) window.GameAudio.blip(520, 0.06, "sine");
    },
    closeMenu: function () {
        this.menu.open = false;
        if (this.menuEl) this.menuEl.classList.remove("visible");
    },
    moveMenu: function (dir) {
        if (!this.menu.open) return;
        var n = this.menu.items.length;
        this.menu.index = (this.menu.index + dir + n) % n;
        this.renderMenu();
        if (window.GameAudio) window.GameAudio.blip(440, 0.04, "sine");
    },
    renderMenu: function () {
        if (!this.menuEl || !this.menuListEl) return;
        var m = this.menu;
        if (this.menuTitleEl) this.menuTitleEl.textContent = (m.ud && m.ud.name) ? m.ud.name : "Действия";
        var html = "";
        for (var i = 0; i < m.items.length; i++) {
            var a = m.items[i];
            var cls = "menu-row" + (i === m.index ? " sel" : "") + (a.disabled ? " off" : "");
            var time = a.duration ? "<span class=\"menu-time\">" + a.duration.toFixed(1) + "с</span>" : "<span class=\"menu-time instant\">мгновенно</span>";
            var sub = a.disabled ? "<div class=\"menu-reason\">" + (a.reason || "недоступно") + "</div>" : "";
            html += "<div class=\"" + cls + "\"><span class=\"menu-num\">" + (i + 1) + "</span>" +
                    "<span class=\"menu-icon\">" + (a.icon || "•") + "</span>" +
                    "<span class=\"menu-body\"><span class=\"menu-label\">" + a.label + "</span>" + sub + "</span>" + time + "</div>";
        }
        this.menuListEl.innerHTML = html;
        this.menuEl.classList.add("visible");
        var sel = this.menuListEl.querySelector(".menu-row.sel");
        if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest" });
    },
    confirmMenu: function () {
    if (!this.menu || !this.menu.open) return;
    var a = this.menu.items[this.menu.index];
    this.closeMenu();
    this.lastHit = null;
    // keys.e НЕ сбрасываем: если действие выбрано удержанием E, игрок продолжает держать —
    // процесс должен идти с прогресс-баром и прерываться отпусканием
    this.eHeldAt = 0;
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    this.startAction(a);
},
    primaryAction: function () {
    var t = this.currentTarget();
    if (!t) { this.showHintText("Подойди ближе и наведись на предмет"); return; }
    var items = this.getContextActions(t.obj, t.ud);
    if (!items.length) { this.showHintText("Нет доступных действий"); return; }
    var pick = null;
    for (var i = 0; i < items.length; i++) if (!items[i].disabled) { pick = items[i]; break; }
    if (!pick) { this.showHintText(items[0].reason || "Недоступно"); if (window.GameAudio) window.GameAudio.fail(); return; }
    this.lastHit = null;
    this.keys.e = false;
    this.eHeldAt = 0;
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    this.startAction(pick);
},
    startAction: function (a) {
    if (!a) return;
    if (a.disabled) { this.showHintText(a.reason || "Недоступно"); if (window.GameAudio) window.GameAudio.fail(); return; }
    if (!a.duration) {
        if (a.run) a.run();
        // Мгновенное действие — сброс состояния
        this.lastHit = null;
        this.keys.e = false;
        this.eHeldAt = 0;
        if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
        return;
    }
    this.process = { a: a, t: 0, dur: a.duration };
    if (this.processEl) {
        this.processEl.classList.add("visible");
        if (this.processLabelEl) this.processLabelEl.textContent = a.progress || a.label;
        if (this.processFillEl) this.processFillEl.style.width = "0%";
        if (this.processPctEl) this.processPctEl.textContent = "0%";
        if (this.processHintEl) this.processHintEl.textContent = "Удерживай E";
    }
},
    cancelProcess: function () {
    var p = this.process;
    if (!p) return;
    this.process = null;
    this.lastHit = null;
    this.keys.e = false;
    this.eHeldAt = 0;
    if (this.processEl) this.processEl.classList.remove("visible");
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    if (p.a.onCancel) p.a.onCancel(); else this.showHintText("Действие прервано");
    if (window.GameAudio) window.GameAudio.fail();
},
    updateProcess: function (dt) {
    var p = this.process;
    if (!p) return;
    // Процесс идёт, пока зажата E. Если запущен мышью/коротким тапом — E уже отпущена,
    // поэтому отменяем только после того, как удержание реально началось (armed).
    if (this.keys.e) p.armed = true;
    else if (p.armed) { this.cancelProcess(); return; }
    p.t += dt;
    if (p.a.onTick) p.a.onTick(dt, p);
    var f = Math.min(1, p.t / p.dur);
    if (p.a.autoDone && p.a.autoDone()) f = 1;
    if (this.processFillEl) this.processFillEl.style.width = Math.round(f * 100) + "%";
    if (this.processPctEl) this.processPctEl.textContent = Math.round(f * 100) + "%";
    if (f >= 1) {
        var a = p.a;
        this.process = null;
        this.lastHit = null;
        this.keys.e = false;
        this.eHeldAt = 0;
        if (this.processEl) this.processEl.classList.remove("visible");
        if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
        if (a.onDone) a.onDone();
        if (window.GameAudio) window.GameAudio.success();
    }
},
    updateHoldMenu: function () {
    if (this._raycastCooldown > 0) return;
    if ((this.menu && this.menu.open) || this.process || this.stroke || !this.keys.e) return;
    if (performance.now() - this.eHeldAt >= (this.HOLD_MS || 260)) this.openMenu();
},
     
    flipAimTarget: function () {
        var data = window.GameData, R = window.GameRenderer;
        var ps = data.handWith("wallpaper_piece");
        if (ps) { R.toggleRollOrientation(R.heldToolMeshes[ps]); this.renderHeldItems(); return; }
        var t = this.currentTarget();
        if (!t) { this.showHintText("Наведись на предмет или возьми кусок обоев"); return; }
        R.toggleRestPose(t.obj);
    },
        // === C1: ПРОХОД ИНСТРУМЕНТОМ ПО ПОВЕРХНОСТИ ===
    STROKE_KINDS: {
        wet: { label: "намочить поверхность", done: 0.95, cost: 0.0030 },
        dry: { label: "вытереть насухо", done: 0.02, cost: 0.10 },
        water:  { label: "размочить обои", done: 0.85, cost: 0.0034 },
        primer: { label: "загрунтовать стену", done: 0.70, cost: 0.0040 },
        glue:   { label: "нанести клей", done: 0.85, cost: 0.0036 },
        tear:   { label: "содрать обои", done: 0.97, cost: 0.30 },
        wipe:   { label: "вытереть пролив", done: 1.00, cost: 0.20 }
    },
    stroke: null,
    getContextActions: function (obj, ud) {
    var R = window.GameRenderer, H = window.Hooks;
    var acts = (typeof this.getContextActionsBase === 'function') ? this.getContextActionsBase(obj, ud) : [];
    if (H && typeof H.actions === 'function') acts = acts.concat(H.actions(obj, ud));
    if (R) {
        var held = [R.heldToolMeshes.right, R.heldToolMeshes.left];
        for (var i = 0; i < held.length; i++) {
            var m = held[i];
            if (!m || !m.userData || m === obj) continue;
            if (H && typeof H.actions === 'function') {
                var hActs = H.actions(m, m.userData);
                for (var j = 0; j < hActs.length; j++) acts.push(hActs[j]);
            }
        }
    }
    // ДЕДУП по label (нижний регистр) — оставляем первый
    var seen = {}, deduped = [];
    for (var k = 0; k < acts.length; k++) {
        var a = acts[k];
        if (!a) continue;
        var key = (a.label || a.id || '').toLowerCase().trim();
        if (!key || seen[key]) continue;
        seen[key] = 1; deduped.push(a);
    }
    return deduped;
},
     
     
    initStrokeUI: function () {
        this.strokeEl = document.getElementById("stroke-hud");
        this.strokeTitleEl = document.getElementById("stroke-title");
        this.strokeCovFillEl = document.getElementById("stroke-cov-fill");
        this.strokeCovPctEl = document.getElementById("stroke-cov-pct");
        this.strokeChgFillEl = document.getElementById("stroke-charge-fill");
        this.strokeChgPctEl = document.getElementById("stroke-charge-pct");
        this.strokeTipEl = document.getElementById("stroke-tip");
        this.crosshairEl = document.getElementById("crosshair");
    },
    strokeKindFor: function (ud) {
         if (!ud) return null;
         var data = window.GameData, R = window.GameRenderer;
         var scraper = data.handWith("scraper"), roller = data.handWith("roller"), rag = data.handWith("rag");
         var isSurface = ud.type === "wallpaper" || ud.type === "surface";
         var isProp = ["bucket", "glue_can", "primer_can", "tray", "wallpaper_roll", "wallpaper_piece", "tool", "testCube", "trashBag", "knife", "tape_measure", "sink"].indexOf(ud.type) !== -1;
         if (rag) {
             if (ud.type === "spill") return "wipe";
             if ((isSurface || isProp) && R.wetnessOf(this.lastHit ? this.resolveInteractable(this.lastHit.object) : null) > 0.02) return "dry";
             return null;
         }
         if (scraper && ud.type === "wallpaper") return "tear";
         if (roller) {
             var s = data.rollerState;
             if (s === "water") return ud.type === "wallpaper" ? "water" : ((isSurface || isProp) ? "wet" : null);
             if (s === "primer") return ud.type === "wallpaper" ? "primer" : (ud.type === "surface" && ud.surfaceKind === "wall" ? "primer" : null);
             if (s === "glue") return ud.type === "wallpaper" ? "glue" : (ud.type === "surface" && ud.surfaceKind === "wall" ? "glue" : null);
         }
         return null;
     },
     
     
    beginStroke: function () {
        var t = this.currentTarget();
        if (!t) return false;
        var kind = this.strokeKindFor(t.ud);
        if (!kind) return false;
        if (kind !== "tear" && kind !== "wipe" && !(window.GameData.rollerCharge > 0)) {
            this.showHintText("Валик сухой — обмакни в ведро (R) или под кран");
            if (window.GameAudio) window.GameAudio.fail();
            return false;
        }
        if (kind === "tear" && window.GameData.stamina < this.staminaMinToWork) { this.showHintText("Нет сил — отдохни"); return false; }
        this.stroke = { kind: kind, obj: t.obj, lastUV: null, speed: 0, cells: 0, announced: false };
        if (this.crosshairEl) this.crosshairEl.classList.add("stroking");
        this.renderStrokeHUD();
        return true;
    },
    endStroke: function () {
         if (!this.stroke) return;
         this.stroke = null;
         if (this.crosshairEl) this.crosshairEl.classList.remove("stroking");
         if (this.strokeEl) this.strokeEl.classList.remove("active");
         if (window.GameAudio) window.GameAudio.setStroke("off", 0);
         if (window.GameRenderer.setContactRing) window.GameRenderer.setContactRing(null);
         window.GameRenderer.camera.rotation.z = 0;
         this.renderHeldItems();
     },
     
    renderStrokeHUD: function () {
         var s = this.stroke;
         if (!this.strokeEl) return;
         if (!s) { this.strokeEl.classList.remove("active"); return; }
         var info = this.STROKE_KINDS[s.kind] || (window.Hooks && window.Hooks.strokeDef(s.kind)) || { label: s.kind }, data = window.GameData, R = window.GameRenderer;
         var pct;
         if (s.kind === "wipe") pct = Math.min(1, s.obj.userData._wipe || 0);
         else if (s.kind === "wet") pct = Math.min(1, R.wetnessOf(s.obj));
         else if (s.kind === "dry") pct = 1 - Math.min(1, R.wetnessOf(s.obj));
         else pct = R.strokeProgress(s.obj, s.kind);
         var chg = s.kind === "tear" || s.kind === "dry" || s.kind === "wipe" ? data.stamina / data.maxStamina
             : (data.rollerCharge || 0) / (data.rollerChargeMax || 1);
         if (this.strokeTitleEl) this.strokeTitleEl.textContent = info.label.toUpperCase();
         if (this.strokeCovFillEl) this.strokeCovFillEl.style.width = Math.round(pct * 100) + "%";
         if (this.strokeCovPctEl) this.strokeCovPctEl.textContent = Math.round(pct * 100) + "%";
         if (this.strokeChgFillEl) {
             this.strokeChgFillEl.style.width = Math.round(Math.max(0, Math.min(1, chg)) * 100) + "%";
             this.strokeChgFillEl.className = chg < 0.2 ? "low" : "";
         }
         if (this.strokeChgPctEl) this.strokeChgPctEl.textContent = (s.kind === "tear" || s.kind === "dry" || s.kind === "wipe") ? "силы " + Math.round(data.stamina) : Math.round(chg * 100) + "%";
         if (this.strokeTipEl) this.strokeTipEl.textContent = s.speed > 0.0006 ? "води мышью — идёт работа" : "ВЕДИ МЫШЬЮ по поверхности";
         this.strokeEl.classList.add("active");
     },
     
    updateStroke: function (delta) {
         var s = this.stroke;
         if (!s) return;
         if (!this.sweeping || (this.menu && this.menu.open) || this.process) { this.endStroke(); return; }
         var R = window.GameRenderer, data = window.GameData, hit = this.lastHit;
         if (!hit || hit.distance > this.interactDistance) {
             s.speed = 0; R.setContactRing(null);
             if (window.GameAudio) window.GameAudio.setStroke("off", 0);
             this.renderStrokeHUD(); return;
         }
         var obj = this.resolveInteractable(hit.object);
         var kind = this.strokeKindFor(obj.userData || {});
         if (!kind || kind !== s.kind) {
             s.speed = 0; R.setContactRing(null);
             if (window.GameAudio) window.GameAudio.setStroke("off", 0);
             this.renderStrokeHUD(); return;
         }
         if (obj !== s.obj) { s.obj = obj; s.lastUV = null; s.lastPoint = null; s.announced = false; }
         var ud = obj.userData;
         var nrm = R._fxN || (R._fxN = new THREE.Vector3());
         if (hit.face) nrm.copy(hit.face.normal).transformDirection(hit.object.matrixWorld); else nrm.set(0, 1, 0);
         var hasUV = !!hit.uv;
         var uv = hasUV ? { x: hit.uv.x, y: hit.uv.y } : { x: 0.5, y: 0.5 };
         var moved = s.lastUV ? Math.hypot(uv.x - s.lastUV.x, uv.y - s.lastUV.y) : 0;
         if (!hasUV) moved = Math.min(0.05, (Math.abs(this._lastYawDiff || 0) + Math.abs(this._lastPitchDiff || 0)) * 2.5);
         // Для предметов без UV — считаем смещение по позиции попадания
         if (!hasUV && hit.point && s.lastPoint) {
             var dp = hit.point.distanceTo(s.lastPoint);
             if (dp > moved) moved = dp;
         }
         if (!hasUV && hit.point) { s.lastPoint = hit.point.clone(); }
         var fresh = 0, sat = 0;
         var chargeUse = 0;
         if (kind === "wipe") {
             if (hasUV && s.lastUV && moved > 0.004) {
                 var steps = Math.min(20, Math.max(1, Math.ceil(moved / 0.03)));
                 for (var i = 1; i <= steps; i++) {
                     var t = i / steps;
                     R.wipeSpill(obj, { x: s.lastUV.x + (uv.x - s.lastUV.x) * t, y: s.lastUV.y + (uv.y - s.lastUV.y) * t }, data.ragWet ? 1.5 : 0.8);
                 }
                 data.stamina = Math.max(0, data.stamina - 0.3);
                 R.spawnStrokeFX(hit.point, nrm, "wipe", 2);
             } else if (!s.lastUV && hasUV) { R.wipeSpill(obj, uv, data.ragWet ? 1.2 : 0.6); }
             if ((ud._wipe || 0) >= 1 || (ud._volume || 0) <= 0.01) {
                 R.removeSpill(obj); data.ragDirty = true; data.ragWet = true;
                 this.showHintText("Пол чистый — тряпка грязная, постирай под краном");
                 if (window.GameAudio) window.GameAudio.success();
                 this.endStroke(); return;
             }
         } else if (kind === "dry") {
             if (ud.type === "surface" || ud.type === "wallpaper") {
                 if (hasUV && s.lastUV && moved > 0.003) {
                     var st2 = Math.min(16, Math.max(1, Math.ceil(moved / 0.035)));
                     for (var j = 1; j <= st2; j++) {
                         var t2 = j / st2;
                         fresh += R.dryStamp(obj, { x: s.lastUV.x + (uv.x - s.lastUV.x) * t2, y: s.lastUV.y + (uv.y - s.lastUV.y) * t2 }, data.ragWet ? 0.30 : 0.16);
                     }
                     data.stamina = Math.max(0, data.stamina - 0.25);
                 } else if (!s.lastUV && hasUV) { R.dryStamp(obj, uv, 0.2); }
             } else {
                 R.registerWetProp(obj);
                 ud.wetness = Math.max(0, (ud.wetness || 0) - moved * 3.5);
                 R.tintWetProp(obj, ud.wetness);
                 fresh = moved > 0.002 ? 1 : 0;
             }
             if (R.wetnessOf(obj) <= 0.02) {
                 this.showHintText("Насухо вытерто");
                 if (window.GameAudio) window.GameAudio.success();
                 this.endStroke(); return;
             }
         } else if (kind === "wet") {
             if (ud.type === "surface") {
                 var resW = s.lastUV && hasUV ? R.wetLine(obj, s.lastUV, uv, 0.16) : { fresh: R.wetStamp(obj, uv, 0.16).fresh, saturated: R.wetStamp(obj, uv, 0.001).saturated, dist: moved };
                 fresh = resW.fresh; sat = resW.saturated;
                 chargeUse = 0.0030 * Math.max(fresh, moved > 0.002 ? 1 : 0);
             } else {
                 R.registerWetProp(obj);
                 if (moved > 0.002) {
                     ud.wetness = Math.min(1.25, (ud.wetness || 0) + moved * 5.5);
                     R.tintWetProp(obj, ud.wetness);
                     fresh = 1;
                     chargeUse = 0.006;
                     if (ud.wetness >= 1) {
                         ud.wetness = 0.8;
                         R.growSpill(obj.position.x, obj.position.z, "water", 0.05);
                         R.spawnStrokeFX(hit.point, nrm, "water", 4);
                         if (!s.announced) { s.announced = true; this.showHintText("Перенасыщено — вода стекает на пол"); }
                     }
                 }
             }
             if (sat > 0) {
                 var px = hit.point.x, pz = hit.point.z;
                 if (ud.surfaceKind !== "floor") { px += nrm.x * 0.16; pz += nrm.z * 0.16; }
                 R.growSpill(px, pz, "water", 0.035 * sat);
                 R.spawnStrokeFX(hit.point, nrm, "water", Math.min(6, sat + 1));
                 if (!s.announced) { s.announced = true; this.showHintText("Поверхность насытилась — потекло на пол"); }
             }
             if (fresh > 0) R.spawnStrokeFX(hit.point, nrm, "water", 1);
         } else {
             if (s.lastUV && hasUV) { var res = R.strokeLine(obj, s.lastUV, uv, kind); fresh = res.cells; moved = res.dist; }
             else if (hasUV) { fresh = R.strokeStamp(obj, uv, kind); }
             if (fresh > 0) {
                 var info0 = this.STROKE_KINDS[kind] || { cost: 0, done: 1 };
                 R.spawnStrokeFX(hit.point, nrm, kind, Math.min(6, fresh));
                 if (kind === "tear") {
                     data.stamina = Math.max(0, data.stamina - info0.cost * fresh);
                     this.renderStamina();
                     if (data.stamina < this.staminaMinToWork) { this.showHintText("Нет сил — отдохни"); this.endStroke(); return; }
                 } else { chargeUse = info0.cost * fresh; }
                 s.cells += fresh;
             }
             var prog0 = R.strokeProgress(obj, kind);
             if (kind === "water" && prog0 >= 0.5) ud.wet = true;
             if (kind === "primer") ud.primed = prog0;
             if (kind === "glue") ud.glued = prog0;
             if (!s.announced && prog0 >= (this.STROKE_KINDS[kind] || { done: 1 }).done) {
                 s.announced = true;
                 var msg = { water: "Обои напитались водой — скребок пойдёт легче",
                     primer: "Грунтовка " + Math.round(prog0 * 100) + "% — можно клеить",
                     glue: "Клей нанесён по всей полосе", tear: "Полоса содрана полностью" }[kind];
                 this.showHintText(msg); data.addHistory(msg);
                 if (window.GameAudio) window.GameAudio.success();
             }
             R.spinRoller(this.rollerMesh(), moved * 26);
         }
         if (chargeUse > 0) {
             data.rollerCharge = Math.max(0, (data.rollerCharge || 0) - chargeUse);
             if (data.rollerCharge <= 0) {
                 this.showHintText("Валик высох — обмакни в ведро (R)");
                 if (window.GameAudio) window.GameAudio.fail();
                 this.endStroke(); return;
             }
         }
         s.lastUV = hasUV ? uv : null;
         s.speed = moved;
         R.setContactRing(hit.point, nrm, kind === "dry" ? "wipe" : kind, moved > 0.0006);
         R.camera.rotation.z = Math.max(-0.014, Math.min(0.014, (uv.x - 0.5) * 0.05 * (moved > 0.0006 ? 1 : 0)));
         if (window.GameAudio) window.GameAudio.setStroke(kind === "dry" ? "wipe" : kind, moved);
         this.renderStrokeHUD();
     },
     
     
    dabAtTarget: function () {
         var t = this.currentTarget();
         if (!t) { this.showHintText("Наведись на поверхность"); return; }
         var kind = this.strokeKindFor(t.ud);
         if (!kind) { this.primaryAction(); return; }
         var R = window.GameRenderer, data = window.GameData;
         var uv = (this.lastHit && this.lastHit.uv) ? this.lastHit.uv : null;
         if (kind === "wipe") { if (uv) R.wipeSpill(t.obj, uv, data.ragWet ? 1.2 : 0.6); this.showHintText("Зажми ЛКМ и веди мышью"); return; }
         if (kind === "dry") { if (uv && (t.ud.type === "surface" || t.ud.type === "wallpaper")) R.dryStamp(t.obj, uv, 0.25); else { R.registerWetProp(t.obj); t.ud.wetness = Math.max(0, (t.ud.wetness || 0) - 0.15); R.tintWetProp(t.obj, t.ud.wetness); } this.showHintText("Зажми ЛКМ и веди мышью — вытереть насухо"); return; }
         if (kind === "wet") {
             if (!(data.rollerCharge > 0)) { this.showHintText("Валик сухой — обмакни в ведро (R)"); return; }
             if (t.ud.type === "surface" && uv) { R.wetStamp(t.obj, uv, 0.2); data.rollerCharge = Math.max(0, data.rollerCharge - 0.01); }
             else { R.registerWetProp(t.obj); t.ud.wetness = Math.min(1.25, (t.ud.wetness || 0) + 0.18); R.tintWetProp(t.obj, t.ud.wetness); data.rollerCharge = Math.max(0, data.rollerCharge - 0.012); }
             this.showHintText("Влажность " + Math.round(R.wetnessOf(t.obj) * 100) + "% · зажми ЛКМ и ВЕДИ МЫШЬЮ");
             this.renderHeldItems(); return;
         }
         if (!uv) return;
         if (kind !== "tear" && !(data.rollerCharge > 0)) { this.showHintText("Валик сухой — обмакни в ведро (R)"); return; }
         var fresh = R.strokeStamp(t.obj, uv, kind);
         if (kind === "tear") { data.stamina = Math.max(0, data.stamina - 0.3 * Math.max(1, fresh)); this.renderStamina(); }
         else { data.rollerCharge = Math.max(0, data.rollerCharge - (this.STROKE_KINDS[kind] || { cost: 0 }).cost * Math.max(1, fresh)); }
         var prog = R.strokeProgress(t.obj, kind);
         if (kind === "primer") t.ud.primed = prog;
         if (kind === "glue") t.ud.glued = prog;
         if (kind === "water" && prog >= 0.5) t.ud.wet = true;
         if (window.GameAudio) window.GameAudio.blip(kind === "tear" ? 240 : 520, 0.06, "sawtooth");
         this.showHintText("Точечно: " + Math.round(prog * 100) + "% · зажми ЛКМ и ВЕДИ МЫШЬЮ");
         this.renderHeldItems();
     },
     
        // === D1: ЗАХВАТ КУРСОРА, ТРЕКЕР ЗАДАЧ, ОБРАТНАЯ СВЯЗЬ ===
    setLockMsg: function (text) {
        var el = document.getElementById("lock-msg");
        if (el) el.textContent = text || "";
    },
    requestLock: function () {
        var self = this;
        var canvas = window.GameRenderer.renderer.domElement;
        if (this.isLocked) return;
        var now = performance.now();
        if (now - (this._lockFailAt || -9999) < 1100) {
            this.setLockMsg("Браузер держит паузу после ESC — подожди секунду и кликни снова");
            return;
        }
        this.setLockMsg("");
        try {
            var p = canvas.requestPointerLock();
            if (p && typeof p.then === "function") {
                p.then(function () { self.setLockMsg(""); })
                 .catch(function () { self._lockFailAt = performance.now(); self.setLockMsg("Захват отклонён. Подожди 1 секунду и кликни снова."); });
            }
        } catch (e) {
            this._lockFailAt = now;
            this.setLockMsg("Кликни ещё раз через секунду");
        }
    },
    setOverlay: function (visible) {
        var el = document.getElementById("lock-overlay");
        if (!el) return;
        if (visible) el.classList.add("visible"); else el.classList.remove("visible");
    },
    taskState: function () {
        var data = window.GameData, R = window.GameRenderer;
        var maxWater = 0, maxPrime = 0, maxTear = 0, i, o;
        for (i = 0; i < R.interactableObjects.length; i++) {
            o = R.interactableObjects[i];
            if (!o.userData || o.userData.type !== "wallpaper") continue;
            maxWater = Math.max(maxWater, R.strokeProgress(o, "water"));
            maxPrime = Math.max(maxPrime, R.strokeProgress(o, "primer"));
            maxTear = Math.max(maxTear, R.strokeProgress(o, "tear"));
        }
        return [
            { t: "Взять валик (E по валику на полу)", done: !!data.handWith("roller") },
            { t: "Обмакнуть валик (E по ведру или R)", done: (data.rollerCharge || 0) > 0.05 },
            { t: "Размочить обои — ЛКМ + веди мышью", done: maxWater >= 0.5, pct: maxWater },
            { t: "Содрать обои скребком — ЛКМ + мышь", done: maxTear >= 0.35, pct: maxTear },
            { t: "Загрунтовать стену до 70%", done: maxPrime >= 0.7, pct: maxPrime },
            { t: "Отрезать полотно ножом и приклеить", done: R.gluedPieces.length > 0 }
        ];
    },
    renderTasks: function () {
        var el = document.getElementById("task-list");
        if (!el) return;
        var steps = this.taskState(), html = "", active = -1, i;
        for (i = 0; i < steps.length; i++) if (!steps[i].done) { active = i; break; }
        var sig = active + "|" + steps.map(function (s) { return (s.done ? 1 : 0) + (s.pct !== undefined ? Math.round(s.pct * 20) : ""); }).join(",");
        if (sig === this._taskSig) return;
        this._taskSig = sig;
        for (i = 0; i < steps.length; i++) {
            var s = steps[i];
            var cls = "task-row" + (s.done ? " done" : (i === active ? " active" : ""));
            var mark = s.done ? "✓" : (i === active ? "▶" : (i + 1));
            var pct = (!s.done && s.pct !== undefined && s.pct > 0.001) ? "<span class=\"task-pct\">" + Math.round(s.pct * 100) + "%</span>" : "";
            html += "<div class=\"" + cls + "\"><span class=\"task-mark\">" + mark + "</span><span class=\"task-text\">" + s.t + "</span>" + pct + "</div>";
        }
        el.innerHTML = html;
    },
    toggleTasks: function () {
        var el = document.getElementById("task-tracker");
        if (!el) return;
        el.classList.toggle("hidden");
        this.showHintText(el.classList.contains("hidden") ? "Задачи скрыты (H)" : "Задачи показаны (H)");
    },
        // === E1: ЛЕГЕНДА СОСТОЯНИЯ ОБЪЕКТА ===
    fmtTime: function (sec) {
        if (!isFinite(sec) || sec <= 0) return "сейчас";
        var m = Math.floor(sec / 60), s = Math.round(sec % 60);
        return m + ":" + (s < 10 ? "0" : "") + s;
    },
    describeTarget: function (obj, ud) {
        if (!ud) return "";
        var R = window.GameRenderer, wet = R.wetnessOf(obj), pct = Math.round(wet * 100);
        var t = ud.type;
        if (t === "wallpaper") {
            var parts = [];
            parts.push(wet >= 0.7 ? "мокрые " + pct + "%" : (wet >= 0.35 ? "сырые " + pct + "%" : (wet > 0.02 ? "влажные " + pct + "%" : "сухие")));
            var pr = R.strokeProgress(obj, "primer"), gl = R.strokeProgress(obj, "glue"), tr = R.strokeProgress(obj, "tear");
            if (pr > 0.01) parts.push("грунт " + Math.round(pr * 100) + "%");
            if (gl > 0.01) parts.push("клей " + Math.round(gl * 100) + "%");
            if (tr > 0.01) parts.push("содрано " + Math.round(tr * 100) + "%");
            return "Обои · " + parts.join(" · ");
        }
        if (t === "surface") {
            var mat = { wood: "дерево", concrete: "бетон", glass: "стекло" }[ud.surfaceMaterial] || ud.surfaceMaterial;
            var st = wet >= 0.7 ? "мокрый " + pct + "%" : (wet >= 0.3 ? "влажный " + pct + "%" : (wet > 0.02 ? "сырой " + pct + "%" : "сухой"));
            if (ud.surfaceKind !== "floor") st = st.replace("ый", "ая");
            return ud.name + " (" + mat + ") · " + st;
        }
        if (t === "spill") {
            var v = ud._volume || 0;
            var rate = ud.spillLiquid === "water" ? 0.013 : (ud.spillLiquid === "primer" ? 0.009 : 0.005);
            var liq = { water: "воды", glue: "клея", primer: "грунтовки" }[ud.spillLiquid] || "жидкости";
            return "Лужа " + liq + " · " + v.toFixed(2) + " л · высохнет ~" + this.fmtTime(v / rate);
        }
        if (t === "bucket") return "Ведро · " + (ud.volumeUsed || 0).toFixed(1) + "/" + (ud.volume || 10) + " л · " + (this.liquidName(ud.content)) + (wet > 0.05 ? " · мокрое " + pct + "%" : "");
        if (t === "glue_can" || t === "primer_can") return (t === "glue_can" ? "Канистра клея" : "Канистра грунтовки") + " · " + (ud.volume || 0).toFixed(1) + " л · " + (ud.open ? "открыта" : "закрыта") + (wet > 0.05 ? " · мокрая " + pct + "%" : "");
        if (t === "tray") return "Ванночка · " + (ud.fill || 0).toFixed(1) + "/" + (ud.capacity || 2) + " л · " + this.liquidName(ud.liquidType) + (wet > 0.05 ? " · мокрая" : "");
        if (t === "wallpaper_piece") return "Кусок обоев · " + (ud.flipped ? "подложкой вверх" : "лицевой вверх") + (ud.glued ? " · с клеем" : " · без клея") + (wet > 0.05 ? " · влажный " + pct + "%" : "");
        if (t === "wallpaper_roll") return "Рулон обоев · " + (ud.length || 0).toFixed(1) + " м · " + (ud.upright ? "стоит" : "лёжа") + (wet > 0.05 ? " · мокрый " + pct + "%" : "");
        if (t === "tap_valve") return "Кран · " + (ud.open ? "открыт, вода течёт" : "закрыт");
        if (t === "trashBag") return "Мешок · " + window.GameData.trashCount + "/" + window.GameData.maxTrash + (ud.isCarried ? " · в руке" : "");
        if (ud.name) return ud.name + (wet > 0.05 ? " · мокрый " + pct + "%" : "");
        return "";
    },
    showHintText: function (text) {
        window.GameData.ui.currentHint = text;
        window.GameData.ui.hintVisible = true;
        this.renderHint();
    },

    emptyDustpanIntoBag: function () {
        var data = window.GameData;
        if (data.trashCount >= data.maxTrash) {
            window.GameData.ui.currentHint = "Мешок полон! Вынеси сначала";
            window.GameData.ui.hintVisible = true;
            this.renderHint();
            return;
        }
        var transfer = Math.min(data.dustpanFill, data.maxTrash - data.trashCount);
        if (transfer <= 0) {
            window.GameData.ui.currentHint = "Мешок полон! Вынеси сначала";
            window.GameData.ui.hintVisible = true;
            this.renderHint();
            return;
        }
        data.trashCount += transfer;
        data.dustpanFill -= transfer;
        window.GameData.ui.currentHint = "Высыпано в мешок: " + transfer;
        window.GameData.ui.hintVisible = true;
        this.renderHint();
        data.addHistory("Совок высыпан в мешок: " + transfer + " кусков");
        this.renderTrash();
        this.renderHeldItems();
    },

    removeDebris: function (obj) {
        var renderer = window.GameRenderer;
        renderer.scene.remove(obj);
        var idx = renderer.debrisObjects.indexOf(obj);
        if (idx !== -1) renderer.debrisObjects.splice(idx, 1);
        var iIdx = renderer.interactableObjects.indexOf(obj);
        if (iIdx !== -1) renderer.interactableObjects.splice(iIdx, 1);
    },

    resolveInteractable: function (obj) {
        var node = obj;
        while (node) {
            if (node.userData && (node.userData.interactive || node.userData.isDebris)) return node;
            node = node.parent;
        }
        return obj;
    },

    isCarryingBag: function () {
         var renderer = window.GameRenderer;
         if (!renderer || !renderer.trashBag) return false;
         return !!renderer.trashBag.userData.isCarried;
     },

    pickUpBag: function () {
        var bag = window.GameRenderer.trashBag;
        if (!bag) return;
        var data = window.GameData;
        var side = data.giveItemToHand('trashBag');
        if (!side) {
            window.GameData.ui.currentHint = "Руки заняты, сначала освободи";
            window.GameData.ui.hintVisible = true;
            this.renderHint();
            return;
        }
        bag.userData.isCarried = true;
        bag.userData.carriedSide = side;
        data.trashBagPosition = null;
        this.removeFromInteractables(bag);
        data.addHistory("Мешок взят в " + (side === 'right' ? 'правую' : 'левую') + " руку");
        this.updateHandsUI();
    },

    dropBagHere: function () {
        var bag = window.GameRenderer.trashBag;
        if (bag && bag.userData.carriedSide) {
            window.GameData.freeHand(bag.userData.carriedSide);
            bag.userData.carriedSide = null;
        }
        window.GameRenderer.dropTrashBag();
        window.GameData.addHistory("Мешок поставлен на пол");
        this.updateHandsUI();
    },

    emptyBagAtExit: function () {
        var data = window.GameData;
        data.trashCount = 0;
        data.addHistory("Мусор вынесен в мешке");
        this.renderTrash();
        window.GameData.ui.currentHint = "Мусор вынесен!";
        window.GameData.ui.hintVisible = true;
        this.renderHint();
    },

    removeFromInteractables: function (obj) {
        var list = window.GameRenderer.interactableObjects;
        var idx = list.indexOf(obj);
        if (idx !== -1) list.splice(idx, 1);
    },

    isNearExit: function () {
        var exit = window.GameRenderer.exitZone;
        if (!exit) return false;
        var cam = window.GameRenderer.camera;
        var dx = cam.position.x - exit.position.x;
        var dz = cam.position.z - exit.position.z;
        return Math.hypot(dx, dz) <= 1.5;
    },

    renderHeldItems: function () {
         var data = window.GameData, R = window.GameRenderer;
         var icons = { scraper: "🖌️", roller: "🎨", broom: "🧹", dustpan: "🥄", bucket: "🪣", knife: "🔪", tape_measure: "📏", rag: "🧽", tray: "🟦", glue_can: "🟡", primer_can: "⚪", wallpaper_roll: "🧻", wallpaper_piece: "🧻", trashBag: "🗑️" };
         var names = { scraper: "скребок", roller: "валик", broom: "веник", dustpan: "совок", bucket: "ведро", knife: "нож", tape_measure: "рулетка", rag: "тряпка", tray: "ванночка", glue_can: "клей", primer_can: "грунтовка", wallpaper_roll: "рулон", wallpaper_piece: "кусок обоев", trashBag: "мешок" };
         function label(name) {
             if (!name) return "пусто";
             var s = (icons[name] ? icons[name] + " " : "") + (names[name] || name);
             if (name === "roller") s += data.rollerState ? " [" + ({ water: "вода", primer: "грунт", glue: "клей" }[data.rollerState] || data.rollerState) + " " + Math.round((data.rollerCharge || 0) * 100) + "%]" : " [сухой]";
             if (name === "rag") s += data.ragDirty ? " [грязная]" : (data.ragWet ? " [мокрая]" : " [сухая]");
             return s;
         }
         var bag = this.isCarryingBag();
         var text = "Правая: " + (bag && data.rightHand === "trashBag" ? "🗑️ мешок" : label(data.rightHand)) +
             "\nЛевая: " + (bag && data.leftHand === "trashBag" ? "🗑️ мешок" : label(data.leftHand));
         var bs = data.handWith("bucket");
         if (bs && R.heldToolMeshes[bs]) {
             var bu = R.heldToolMeshes[bs].userData;
             text += "\n🪣 Ведро: " + (bu.volumeUsed || 0).toFixed(1) + "/" + (bu.volume || 10) + " л · " + ({ water: "вода", primer: "грунтовка", glue: "клей" }[bu.content] || "пусто");
         }
         var cs = data.handWith("glue_can") || data.handWith("primer_can");
         if (cs && R.heldToolMeshes[cs]) {
             var cu = R.heldToolMeshes[cs].userData;
             text += "\n" + (cu.type === "glue_can" ? "🟡 Клей" : "⚪ Грунт") + ": " + (cu.volume || 0).toFixed(1) + " л · " + (cu.open ? "открыта" : "закрыта");
         }
         var ts = data.handWith("tray");
         if (ts && R.heldToolMeshes[ts]) text += "\n🟦 Ванночка: " + (R.heldToolMeshes[ts].userData.fill || 0).toFixed(1) + " л";
         if (data.handWith("dustpan")) text += "\n🥄 Совок: " + data.dustpanFill + "/" + data.dustpanMax;
         if (R.tapValve) text += "\n🚰 Кран: " + (R.tapValve.userData.open ? "открыт" : "закрыт");
         R.showHeldItem(text);
     },
     
     

    updateCarriedBag: function () {
        var bag = window.GameRenderer.trashBag;
        if (!bag || !bag.userData.isCarried) return;
        var cam = window.GameRenderer.camera;
        var forward = new THREE.Vector3();
        cam.getWorldDirection(forward);
        var right = new THREE.Vector3();
        right.crossVectors(forward, cam.up).normalize();
        bag.position.copy(cam.position).addScaledVector(forward, 0.75).addScaledVector(right, 0.35);
        bag.position.y -= 0.55;
        bag.rotation.y += 0.01;
    },

    kickNearbyTools: function (playerVelocity) {
        var cam = window.GameRenderer.camera;
        var list = window.GameRenderer.interactableObjects;
        for (var i = 0; i < list.length; i++) {
            var tool = list[i];
            if (!tool.userData || tool.userData.type !== 'tool') continue;
            if (tool.userData.isHeld) continue;
            var dx = cam.position.x - tool.position.x;
            var dz = cam.position.z - tool.position.z;
            if (Math.hypot(dx, dz) < 0.6) {
                window.GameRenderer.kickTool(playerVelocity, tool);
            }
        }
    },

    updateMovement: function (delta) {
         if (this.menu.open) return;
         var cam = window.GameRenderer.camera;
         var data = window.GameData;
         var forwardX = -Math.sin(this.yaw), forwardZ = -Math.cos(this.yaw);
         var rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
         var mx = 0, mz = 0;
         if (this.keys.w) { mx += forwardX; mz += forwardZ; }
         if (this.keys.s) { mx -= forwardX; mz -= forwardZ; }
         if (this.keys.d) { mx += rightX; mz += rightZ; }
         if (this.keys.a) { mx -= rightX; mz -= rightZ; }
         var len = Math.hypot(mx, mz);
         if (len > 0) {
             var step = data.player.speed * delta;
             mx = (mx / len) * step; mz = (mz / len) * step;
             var newX = cam.position.x + mx, newZ = cam.position.z + mz;
             var halfW = data.world.roomWidth / 2 - this.playerRadius;
             var halfD = data.world.roomDepth / 2 - this.playerRadius;
             cam.position.x = Math.max(-halfW, Math.min(halfW, newX));
             cam.position.z = Math.max(-halfD, Math.min(halfD, newZ));
             this.kickNearbyTools(new THREE.Vector3(mx / delta, 0, mz / delta));
         }
         cam.position.y = data.player.position.y;
         data.player.position.x = cam.position.x;
         data.player.position.z = cam.position.z;
     },
     

    updateRaycast: function () {
    if (this._raycastCooldown > 0) {
        this._raycastCooldown -= 16;
        return;
    }
    var cam = window.GameRenderer.camera;
    this.raycaster.setFromCamera(this.rayCenter, cam);
    var intersects = this.raycaster.intersectObjects(window.GameRenderer.interactableObjects, true);
    if (intersects.length > 0) {
        this.lastHit = intersects[0];
        var resolved = this.resolveInteractable(this.lastHit.object);
        var userData = resolved.userData || {};
        if (this.menu && this.menu.open) { this.renderHint(); return; }
        if (this.process) { this.renderHint(); return; }
        var hint = this.buildHint(userData);
        if (hint) {
            window.GameData.ui.currentHint = this.lastHit.distance > this.interactDistance ? "Подойди ближе" : hint;
            window.GameData.ui.hintVisible = true;
        } else {
            window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false;
        }
    } else {
        this.lastHit = null;
        if (!(this.menu && this.menu.open) && !this.process) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    }
    this.renderHint();
},
     

    renderHint: function () {
         if (!this.hintEl) return;
         var ui = window.GameData.ui;
         var obj = this.lastHit ? this.resolveInteractable(this.lastHit.object) : null;
         var state = obj ? this.describeTarget(obj, obj.userData || {}) : "";
         var act = (ui.hintVisible && ui.currentHint) ? ui.currentHint : "";
         if (!state && !act) { this.hintEl.classList.remove("visible"); return; }
         var sig = state + "|" + act;
         if (sig !== this._hintSig) {
             this._hintSig = sig;
             this.hintEl.innerHTML = (state ? "<span class=\"hint-state\">" + state + "</span>" : "") +
                 (act ? "<span class=\"hint-act\">" + act + "</span>" : "");
         }
         this.hintEl.classList.add("visible");
     },
     

    formatTool: function (tool) {
        return tool.icon ? tool.icon + " " + tool.label : tool.label;
    },

    updateHandsUI: function () {
        this.renderToolsPanel();
        this.renderBagStatus();
        this.renderHeldItems();
    },

    renderBagStatus: function () {
        if (!this.bagStatusEl) return;
        var data = window.GameData;
        var full = data.trashCount >= data.maxTrash;
        this.bagStatusEl.textContent = 'Мешок: ' + data.trashCount + '/' + data.maxTrash + (full ? ' (ПОЛОН)' : '');
        if (full) {
            this.bagStatusEl.classList.add('bag-full');
        } else {
            this.bagStatusEl.classList.remove('bag-full');
        }
    },

    renderStamina: function () {
        var data = window.GameData;
        var pct = Math.round((data.stamina / data.maxStamina) * 100);
        if (this.staminaFillEl) {
            this.staminaFillEl.style.width = pct + '%';
            if (pct > 60) this.staminaFillEl.style.background = '#4caf50';
            else if (pct > 25) this.staminaFillEl.style.background = '#ffc107';
            else this.staminaFillEl.style.background = '#f44336';
        }
        if (this.staminaTextEl) {
            this.staminaTextEl.textContent = Math.round(data.stamina) + '/' + data.maxStamina;
        }
    },

    renderTrash: function () {
        var data = window.GameData;
        if (this.trashEl) {
            this.trashEl.textContent = 'Мусор: ' + data.trashCount + '/' + data.maxTrash;
        }
        this.renderBagStatus();
    },

    renderToolsPanel: function () {
        if (!this.toolsPanelEl) return;
        var data = window.GameData;
        var parts = [];
        for (var key in this.tools) {
            if (!this.tools.hasOwnProperty(key)) continue;
            var text = this.formatTool(this.tools[key]);
            var inHands = (data.rightHand === key || data.leftHand === key);
            parts.push(inHands ? '<span class="tool-active">' + text + '</span>' : '<span class="tool-inactive">' + text + '</span>');
        }
        this.toolsPanelEl.innerHTML = parts.join(" | ") + '<br>E — взять/положить | Q — положить предмет | Tab — сменить руки';
    },

    updateStamina: function (delta) {
        var data = window.GameData;
        var moving = this.keys.w || this.keys.a || this.keys.s || this.keys.d;
        if (moving || this.sweeping) return;
        if (data.stamina >= data.maxStamina) return;
        data.stamina = Math.min(data.maxStamina, data.stamina + this.staminaRegenPerSec * delta);
        var rounded = Math.round(data.stamina);
        if (rounded !== this.lastRenderedStamina) {
            this.lastRenderedStamina = rounded;
            this.renderStamina();
        }
    },

    sweepWithBroom: function (delta) {
        if (!window.GameData.handWith('broom')) return;
        this.broomCooldown -= delta || 0;
        if (this.broomCooldown > 0) return;
        var renderer = window.GameRenderer;
        var data = window.GameData;
        var cam = renderer.camera;
        if (data.stamina < this.staminaMinToWork) return;
        if (!this.lastHit || !this.lastHit.object.userData.isDebris) return;
        if (this.lastHit.distance > this.interactDistance) return;
        var piece = this.lastHit.object;
        var vel = piece.userData.velocity;
        if (!vel) return;
        var dx = piece.position.x - cam.position.x;
        var dz = piece.position.z - cam.position.z;
        var len = Math.hypot(dx, dz);
        if (len < 0.001) return;
        vel.x += (dx / len) * 1.2;
        vel.z += (dz / len) * 1.2;
        vel.y += 0.4;
        if (renderer.debrisObjects.indexOf(piece) === -1) {
            renderer.debrisObjects.push(piece);
        }
        data.stamina = Math.max(0, data.stamina - 1);
        this.renderStamina();
        this.broomCooldown = 0.25;
    },

    sweepDustpanAtAim: function (delta) {
        this.dustpanCooldown -= delta || 0;
        if (this.dustpanCooldown > 0) return;
        var data = window.GameData;
        if (data.stamina < this.staminaMinToWork) return;
        if (!this.lastHit || !this.lastHit.object.userData.isDebris) return;
        if (this.lastHit.distance > this.interactDistance) return;
        if (this.sweepWithDustpan(this.lastHit.object.position)) {
            this.dustpanCooldown = 0.35;
        }
    },

    sweepWithDustpan: function (point) {
        var renderer = window.GameRenderer;
        var data = window.GameData;
        var found = [];
        var seen = [];
        function collectNear(list, point) {
            for (var i = list.length - 1; i >= 0; i--) {
                var piece = list[i];
                if (!piece.userData || !piece.userData.isDebris) continue;
                if (seen.indexOf(piece) !== -1) continue;
                if (piece.position.distanceTo(point) <= 1.0) {
                    seen.push(piece);
                    found.push(piece);
                }
            }
        }
        collectNear(renderer.debrisObjects, point);
        collectNear(renderer.interactableObjects, point);
        if (found.length < 3) return false;
        if (data.dustpanFill >= data.dustpanMax) {
            window.GameData.ui.currentHint = "Совок полон, вытряхни в мешок";
            window.GameData.ui.hintVisible = true;
            this.renderHint();
            return true;
        }
        var spaceInDustpan = data.dustpanMax - data.dustpanFill;
        var take = Math.min(spaceInDustpan, found.length);
        for (var j = 0; j < take; j++) {
            var piece = found[j];
            renderer.scene.remove(piece);
            var dIdx = renderer.debrisObjects.indexOf(piece);
            if (dIdx !== -1) renderer.debrisObjects.splice(dIdx, 1);
            var iIdx = renderer.interactableObjects.indexOf(piece);
            if (iIdx !== -1) renderer.interactableObjects.splice(iIdx, 1);
        }
        data.dustpanFill += take;
        var dustpanTool = this.tools.dustpan;
        var cost = dustpanTool ? (dustpanTool.staminaCost || 0) : 0;
        data.stamina = Math.max(0, data.stamina - cost);
        data.addHistory("Совком собрано кусков: " + take + ". Совок: " + data.dustpanFill + "/" + data.dustpanMax);
        this.renderTrash();
        this.renderStamina();
        this.renderHeldItems();
        return true;
    },

    loop: function () {
         requestAnimationFrame(function () { window.GameLogic.loop(); });
         var R = window.GameRenderer;
         var delta = R.clock.getDelta();
         if (delta > 0.1) delta = 0.1;
         this._lastYawDiff = this.yaw - (this._prevYaw === undefined ? this.yaw : this._prevYaw);
         this._lastPitchDiff = this.pitch - (this._prevPitch === undefined ? this.pitch : this._prevPitch);
         this._prevYaw = this.yaw; this._prevPitch = this.pitch;
         this.updateMovement(delta);
         this.updateStamina(delta);
         R.camera.rotation.y = this.yaw;
         R.camera.rotation.x = this.pitch;
         R.updateHeldTools();
         this.updateCarriedBag();
         this.updateRaycast();
         if (this.stroke) this.updateStroke(delta);
         else if (this.sweeping && !(this.menu && this.menu.open) && !this.process) {
             this.sweepWithBroom(delta);
             if (window.GameData.handWith("dustpan")) this.sweepDustpanAtAim(delta);
         }
         R.updateDebris(delta);
         R.applyGravityToTools(delta);
         R.applyTipping();
         R.separateItems();
         R.clampAllItems();
         R.updateBagVisual();
         R.updateGluedPieces(delta);
         if (R.updateFluids) R.updateFluids(delta);
         if (R.updateWetness) R.updateWetness(delta);
         if (R.updateStrokeFX) R.updateStrokeFX(delta);
         if (this.updateHoldMenu) this.updateHoldMenu();
         if (this.updateProcess) this.updateProcess(delta);
         if (this.renderTasks) this.renderTasks();
         R.render();
     },
     
     
     
     
};
window.GameLogic.init();
})();