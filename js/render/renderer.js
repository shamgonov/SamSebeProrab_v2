/* ==========================================
js/render/renderer.js
Слой графики: сцена, камера, рендерер, свет
и геометрия комнаты.
Не содержит игровой логики — только отрисовка.
========================================== */
(function () {
"use strict";
window.GameRenderer = {
    scene: null,
    camera: null,
    renderer: null,
    clock: null,
    interactableObjects: [],
    debrisObjects: [],
    gluedPieces: [],
    wallObjects: [],
    heldToolMeshes: { right: null, left: null },
    _tmpNormal: new THREE.Vector3(),
    _stickNormal: new THREE.Vector3(),
    handOffsets: {
        right: new THREE.Vector3(0.4, -0.3, -0.6),
        left: new THREE.Vector3(-0.4, -0.3, -0.6)
    },
    supportRay: new THREE.Raycaster(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -1, 0),
        0,
        2.0
    ),
    // --- пул векторов для покадровых методов ---
    // уровень 0 (наиболее вложенный — findSupport)
    _puRayO: new THREE.Vector3(),
    _puRayD: new THREE.Vector3(0, -1, 0),
    // уровень 1 (blocksMove → findSupport ×2)
    _puB1: new THREE.Vector3(), _puB2: new THREE.Vector3(),
    // уровень 2 (updatePlankPhysics)
    _puPlAxis: new THREE.Vector3(0, 1, 0),
    _puPlDir: new THREE.Vector3(),
    _puPlUp: new THREE.Vector3(0, 1, 0),
    _puPlxA: new THREE.Vector3(),
    _puPlQ1: new THREE.Quaternion(),
    _puPlQ2: new THREE.Quaternion(),
    _puPlM: new THREE.Matrix4(),
    // carried materials
    _puCfwd: new THREE.Vector3(),
    _puCright: new THREE.Vector3(),
    // getEffectiveUp (не в loop, но тяжёлый)
    _puGsz: new THREE.Vector3(),
    _puGup: new THREE.Vector3(0, 1, 0),
    _puGq: new THREE.Quaternion(),
    _puGqm: new THREE.Quaternion(),
    _puGa: new THREE.Vector3(), _puGb: new THREE.Vector3(), _puGc: new THREE.Vector3(),
    _puGe1: new THREE.Vector3(), _puGe2: new THREE.Vector3(),
    _puGnrm: new THREE.Vector3(), _puGtmp: new THREE.Vector3(),
    // getCOM / AABB
    _puCom: new THREE.Vector3(),
    _puBox: new THREE.Box3(),
    _puComOffset: new THREE.Vector3(),
    // solver / критерий опоры
    _puSbSelf: new THREE.Box3(),
    _puSbOther: new THREE.Box3(),
    _puBoxGrav: new THREE.Box3(),
    _puBoxClamp: new THREE.Box3(),
    _puBoxMove: new THREE.Box3(),
    _puLift: new THREE.Vector3(),
    // separateItems пул Box3 (0 аллокаций в покое)
    _puSepBoxes: [],
    _puSepN: 0,
    // applyTipping
    _puTipPiv: new THREE.Vector3(),
    _puTipBox: new THREE.Box3(),
    _puTipBoxSup: new THREE.Box3(),
    _puTipA: new THREE.Vector3(),
    _puTipB: new THREE.Quaternion(),
    // sleeping
    _puSleepDQ: new THREE.Quaternion(),
    init: function () {
        var data = window.GameData;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x9fc9e8);
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
        this.camera.position.set(data.player.position.x, data.player.position.y, data.player.position.z);
        this.camera.rotation.order = 'YXZ';
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        document.body.appendChild(this.renderer.domElement);
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
        var dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(5, 10, 5);
        this.scene.add(dirLight);
        this.createRoom();
        this.addTestCube();
        this.addTrashInteractables();
        this.addLooseTools();
        this.addWorkProps();
        this.furnitureColliders = [];
        this.furnitureColliders.push({ x: window.GameData.world.roomWidth / 2 - 0.4, z: -0.6, r: 0.4 });
        this.furnitureColliders.push({ x: 0, z: 0, r: 0, dyn: 'testCube' });
        this.furnitureColliders.push({ x: 0, z: 0, r: 0, dyn: 'trashBag' });
        this.initFluidFixtures();
         this.clock = new THREE.Clock();
        window.addEventListener('resize', function () { window.GameRenderer.onWindowResize(); }, false);
    },
    createRoom: function () {
         var W = window.GameData.world.roomWidth, H = window.GameData.world.roomHeight, D = window.GameData.world.roomDepth;
         var self = this;
         function noiseTex(base, grain, lines, lineColor) {
             var S = 512, cv = document.createElement("canvas"); cv.width = cv.height = S;
             var x = cv.getContext("2d");
             x.fillStyle = base; x.fillRect(0, 0, S, S);
             for (var i = 0; i < grain; i++) {
                 x.fillStyle = "rgba(0,0,0," + (Math.random() * 0.06).toFixed(3) + ")";
                 x.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 5, 2 + Math.random() * 5);
             }
             if (lines) {
                 x.strokeStyle = lineColor; x.lineWidth = 2;
                 for (var k = 1; k < lines; k++) {
                     x.beginPath(); x.moveTo(0, k * S / lines); x.lineTo(S, k * S / lines); x.stroke();
                 }
             }
             var t = new THREE.CanvasTexture(cv);
             t.wrapS = t.wrapT = THREE.RepeatWrapping;
             t.anisotropy = 4;
             return t;
         }
         var floorTex = noiseTex("#8a5a2b", 2600, 8, "rgba(50,30,12,0.55)");
         floorTex.repeat.set(2, 2);
         var wallTex = noiseTex("#8d8d8d", 3200, 0, null);
         wallTex.repeat.set(2, 1);
         var matFloor = new THREE.MeshLambertMaterial({ map: floorTex, side: THREE.DoubleSide });
         var matWall = new THREE.MeshLambertMaterial({ map: wallTex, side: THREE.DoubleSide });
         var matCeil = new THREE.MeshLambertMaterial({ color: 0xf2f2f0, side: THREE.DoubleSide });
         function reg(mesh, kind, name, mat) {
             mesh.userData = { interactive: true, type: "surface", surfaceKind: kind,
                 surfaceMaterial: mat, name: name };
             self.interactableObjects.push(mesh);
             return mesh;
         }
         var floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), matFloor);
         floor.rotation.x = -Math.PI / 2;
         this.scene.add(floor);
         reg(floor, "floor", "Пол", "wood");
         var ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), matCeil);
         ceiling.position.y = H; ceiling.rotation.x = Math.PI / 2;
         this.scene.add(ceiling);
         reg(ceiling, "ceiling", "Потолок", "concrete");
         var frontWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), matWall);
         frontWall.position.set(0, H / 2, D / 2); frontWall.rotation.y = Math.PI;
         this.scene.add(frontWall); this.wallObjects.push(frontWall);
         reg(frontWall, "wall", "Стена", "concrete");
         this.createWallpaperWall(matWall);
         var rightWall = new THREE.Mesh(new THREE.PlaneGeometry(D, H), matWall);
         rightWall.position.set(W / 2, H / 2, 0); rightWall.rotation.y = -Math.PI / 2;
         this.scene.add(rightWall); this.wallObjects.push(rightWall);
         reg(rightWall, "wall", "Стена", "concrete");
         var winW = 1.5, winH = 1.4, winBottom = 0.9, winTop = winBottom + winH, sideW = (W - winW) / 2;
         var pieces = [
             [sideW, H, -(winW / 2 + sideW / 2), H / 2],
             [sideW, H, winW / 2 + sideW / 2, H / 2],
             [winW, winBottom, 0, winBottom / 2],
             [winW, H - winTop, 0, winTop + (H - winTop) / 2]
         ];
         for (var i = 0; i < pieces.length; i++) {
             var p = pieces[i];
             var m = new THREE.Mesh(new THREE.PlaneGeometry(p[0], p[1]), matWall);
             m.position.set(p[2], p[3], -D / 2);
             this.scene.add(m); this.wallObjects.push(m);
             reg(m, "wall", "Стена", "concrete");
         }
     },
     
    createWallpaperWall: function (concreteMat) {
        var W = window.GameData.world.roomWidth;
        var H = window.GameData.world.roomHeight;
        var D = window.GameData.world.roomDepth;
        var STRIP_W = 1.0;
        var STRIP_COUNT = Math.floor(D / STRIP_W);
        var wallX = -W / 2;
        var offsetFromWall = 0.01;
        var concrete = new THREE.Mesh(new THREE.PlaneGeometry(D, H), concreteMat);
        concrete.position.set(wallX, H / 2, 0);
        concrete.rotation.y = Math.PI / 2;
        this.scene.add(concrete);
        this.wallObjects.push(concrete);
         concrete.userData = { interactive: true, type: "surface", surfaceKind: "wall", surfaceMaterial: "concrete", name: "Бетонная стена" };
         this.interactableObjects.push(concrete);
        var startX = -D / 2 + STRIP_W / 2;
        for (var i = 0; i < STRIP_COUNT; i++) {
            var texture = this.createWallpaperTexture(i);
            var mat = new THREE.MeshLambertMaterial({ map: texture, transparent: true, alphaTest: 0.5 });
            var strip = new THREE.Mesh(new THREE.PlaneGeometry(STRIP_W, H), mat);
            strip.position.set(wallX + offsetFromWall, H / 2, startX + i * STRIP_W);
            strip.rotation.y = Math.PI / 2;
            strip.userData = {
                interactive: true, name: "Старые обои", type: "wallpaper",
                wet: false, tornPieces: 0, primed: 0, glued: 0, gluedPieces: []
            };
            this.scene.add(strip);
            this.interactableObjects.push(strip);
        }
    },
    createWallpaperTexture: function (index) {
        var SIZE = 512;
        var canvas = document.createElement('canvas');
        canvas.width = SIZE; canvas.height = SIZE;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#663399';
        ctx.fillRect(0, 0, SIZE, SIZE);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
        ctx.fillRect(0, 0, 6, SIZE);
        ctx.fillRect(SIZE - 6, 0, 6, SIZE);
        var step = 64;
        var shiftY = (index * 22) % step;
        ctx.fillStyle = 'rgba(220, 190, 255, 0.55)';
        for (var y = -step; y < SIZE + step; y += step) {
            for (var x = step / 2; x < SIZE; x += step) {
                ctx.beginPath();
                ctx.arc(x, y + shiftY, 9, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        var grad = ctx.createLinearGradient(0, SIZE * 0.6, 0, SIZE);
        grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, SIZE, SIZE);
        var texture = new THREE.CanvasTexture(canvas);
        texture.anisotropy = 4;
        return texture;
    },
    showHeldItem: function (text) {
        var el = document.getElementById('held-item');
        if (!el) return;
        if (text) { el.textContent = text; el.classList.add('visible'); }
        else { el.textContent = ''; el.classList.remove('visible'); }
    },
    dropTrashBag: function () {
        var bag = this.trashBag;
        if (!bag) return;
        var cam = this.camera;
        var forward = new THREE.Vector3();
        cam.getWorldDirection(forward);
        bag.position.copy(cam.position).addScaledVector(forward, 1.5);
        bag.position.y = 0.35;
        var halfW = window.GameData.world.roomWidth / 2 - 0.3;
        var halfD = window.GameData.world.roomDepth / 2 - 0.3;
        bag.position.x = Math.max(-halfW, Math.min(halfW, bag.position.x));
        bag.position.z = Math.max(-halfD, Math.min(halfD, bag.position.z));
        bag.userData.isCarried = false;
        bag.rotation.set(0, 0, 0);
        // 2.5: пробуждение при постановке мешка
        this.wakeItem(bag);
        if (this.interactableObjects.indexOf(bag) === -1) this.interactableObjects.push(bag);
        window.GameData.trashBagPosition = { x: bag.position.x, y: bag.position.y, z: bag.position.z };
        this.showHeldItem(null);
    },
    addTrashInteractables: function () {
        var W = window.GameData.world.roomWidth;
        var D = window.GameData.world.roomDepth;
        var bag = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.7, 12), new THREE.MeshLambertMaterial({ color: 0x1a1a1a }));
        bag.position.set(W / 2 - 0.5, 0.35, D / 2 - 0.4);
        bag.userData = { interactive: true, name: "Мешок для мусора", type: "trashBag", isCarried: false, restY: 0.35, homePosition: bag.position.clone() };
        this.scene.add(bag);
        this.interactableObjects.push(bag);
        this.trashBag = bag;
        var exitZone = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.3), new THREE.MeshLambertMaterial({ color: 0x2ecc71, transparent: true, opacity: 0.35 }));
        exitZone.position.set(W / 2 - 1.6, 0.9, D / 2 - 0.25);
        exitZone.userData = { interactive: true, name: "Выход (Вынести мусор)", type: "exit" };
        this.scene.add(exitZone);
        this.interactableObjects.push(exitZone);
        this.exitZone = exitZone;
    },
    addProp: function (mesh, userData) {
        mesh.userData = userData;
        this.scene.add(mesh);
        this.interactableObjects.push(mesh);
        return mesh;
    },
    addWorkProps: function () {
        var W = window.GameData.world.roomWidth;
        var D = window.GameData.world.roomDepth;
        var sink = new THREE.Group();
        var basin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.4), new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }));
        basin.position.y = 0.125; sink.add(basin);
        var tap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), new THREE.MeshLambertMaterial({ color: 0xb0b0b0 }));
        tap.position.set(0, 0.4, -0.15); sink.add(tap);
        var spout = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.15, 8), new THREE.MeshLambertMaterial({ color: 0xb0b0b0 }));
        spout.rotation.x = Math.PI / 2; spout.position.set(0, 0.53, -0.07); sink.add(spout);
        sink.position.set(W / 2 - 0.4, 0, -0.6);
        this.addProp(sink, { interactive: true, type: 'sink', name: 'Умывальник' });
        var bucket = new THREE.Group();
         var bWall = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 20, 1, true), new THREE.MeshLambertMaterial({ color: 0x9a9a9a, side: THREE.DoubleSide }));
         bucket.add(bWall);
         var bBot = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), new THREE.MeshLambertMaterial({ color: 0x808080, side: THREE.DoubleSide }));
         bBot.rotation.x = -Math.PI / 2; bBot.position.y = -0.145; bucket.add(bBot);
        bucket.position.set(W / 2 - 0.9, 0.15, -0.6);
        this.addProp(bucket, { interactive: true, type: 'bucket', toolName: 'bucket', name: 'Ведро', volume: 10, volumeUsed: 0, content: null, isHeld: false, isFlat: false, upright: true, restY: 0.15 });
        this.addCanister(-1.2, 0.2, 'primer_can', 'Грунтовка', 0xffffff, 0x2c5aa0);
        this.addTray(-0.9, -0.35);
        this.addCanister(-1.2, 0.0, 'primer_can', 'Грунтовка', 0xffffff, 0x2c5aa0);
        this.addCanister(-0.9, 0.2, 'glue_can', 'Клей', 0xf5d76e, 0xd4a017);
        this.addCanister(-0.9, 0.0, 'glue_can', 'Клей', 0xf5d76e, 0xd4a017);
        var rollTexture = this.createWallpaperTexture(0);
        this.addWallpaperRoll(-0.5, 0.3, rollTexture);
        this.addWallpaperRoll(-0.5, 0.0, this.createWallpaperTexture(1));
        var knife = new THREE.Group();
        var knifeBody = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.03), new THREE.MeshLambertMaterial({ color: 0xffc107 }));
        knife.add(knifeBody);
        var blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.01), new THREE.MeshLambertMaterial({ color: 0xd0d0d0 }));
        blade.position.set(0.1, 0.01, 0); knife.add(blade);
        knife.position.set(-0.7, 0.02, 0.6); knife.rotation.x = Math.PI / 2;
        this.addProp(knife, { interactive: true, type: 'knife', toolName: 'knife', name: 'Нож', isHeld: false, isFlat: true, restY: 0.02, velocity: new THREE.Vector3(0, 0, 0) });
        var tape = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), new THREE.MeshLambertMaterial({ color: 0xf1c40f }));
        tape.position.set(0.4, 0.02, 0.8);
        this.addProp(tape, { interactive: true, type: 'tape_measure', toolName: 'tape_measure', name: 'Рулетка', isHeld: false, isFlat: true, restY: 0.02, velocity: new THREE.Vector3(0, 0, 0) });
    },
    createCutWallpaperPiece: function (x, z, len) {
        var texture = this.createWallpaperTexture(2);
        var piece = new THREE.Mesh(new THREE.PlaneGeometry(1.0, len || 2.7), new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide }));
        piece.position.set(x + 0.9, 0.02, z);
        piece.rotation.set(-Math.PI / 2, 0, 0);
        var backMat = new THREE.MeshLambertMaterial({ color: 0xbfb5a3, side: THREE.DoubleSide });
        this.addProp(piece, { interactive: true, type: 'wallpaper_piece', name: 'Кусок обоев', isHeld: false, isFlat: true, restY: 0.02, ready: false, flipped: false, faceMat: piece.material, backMat: backMat, velocity: new THREE.Vector3(0, 0, 0) });
        return piece;
    },
    addTray: function (x, z) {
        var tray = new THREE.Group();
        var trayColor = 0x2b6cb0;
        var base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.35), new THREE.MeshLambertMaterial({ color: trayColor }));
        base.position.y = 0.025; tray.add(base);
        var w1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.03), new THREE.MeshLambertMaterial({ color: trayColor }));
        w1.position.set(0, 0.075, 0.16); tray.add(w1);
        var w2 = w1.clone(); w2.position.z = -0.16; tray.add(w2);
        var w3 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.29), new THREE.MeshLambertMaterial({ color: trayColor }));
        w3.position.set(0.235, 0.075, 0); tray.add(w3);
        var w4 = w3.clone(); w4.position.x = -0.235; tray.add(w4);
        var liquid = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.29), new THREE.MeshLambertMaterial({ color: 0xf5d76e, transparent: true, opacity: 0 }));
        liquid.rotation.x = -Math.PI / 2; liquid.position.y = 0.056; tray.add(liquid);
        tray.position.set(x, 0, z);
        this.addProp(tray, { interactive: true, type: 'tray', name: 'Ванночка', fill: 0, liquidType: null, liquidName: null, capacity: 2, isHeld: false, isCarried: false, isFlat: true, restY: 0, velocity: new THREE.Vector3(0, 0, 0) });
        tray.userData._liquidMesh = liquid;
        return tray;
    },
    updateTrayVisual: function (tray) {
        if (!tray || !tray.userData) return;
        var ud = tray.userData;
        // Visual refresh alone must not wake a resting container.
        var currentFill = ud.fill || 0;
        var currentKind = ud.liquidType || null;
        if (ud._trayVisualFill !== currentFill ||
            ud._trayVisualKind !== currentKind) {
            ud._trayVisualFill = currentFill;
            ud._trayVisualKind = currentKind;
            this.wakeItem(tray);
        }
        // 3.2: объём жидкости меняет ЦМ — пересчитываем независимо от наличия визуала
        this.updateComOffset(tray);
        var liq = ud._liquidMesh;
        if (!liq) return;
        if (!(ud.fill > 0)) { liq.material.opacity = 0; return; }
        var colors = { glue: 0xf5d76e, primer: 0x9fc9e8 };
        liq.material.color.setHex(colors[ud.liquidType] || 0xcccccc);
        liq.material.opacity = Math.min(0.85, 0.25 + 0.3 * (ud.fill / (ud.capacity || 2)));
    },
    spillCanister: function (can, ud) {
        var type = ud.type === 'primer_can' ? 'primer' : 'glue';
        ud.volume = 0;
        // 3.2: канистра опустела — ЦМ возвращается в геометрический центр
        this.updateComOffset(can);
        if (type === 'glue') window.GameData.glueLiters = 0; else window.GameData.primerLiters = 0;
        var colors = { glue: 0xd4a017, primer: 0x9fc9e8 };
        var decal = new THREE.Mesh(new THREE.CircleGeometry(0.35 + Math.random() * 0.15, 20), new THREE.MeshLambertMaterial({ color: colors[type] || 0xcccccc, transparent: true, opacity: 0.7 }));
        decal.rotation.x = -Math.PI / 2;
        decal.position.set(can.position.x, 0.012, can.position.z);
        this.scene.add(decal);
        if (this.spillDecals === undefined) this.spillDecals = [];
        this.spillDecals.push(decal);
        this.interactableObjects.push(decal);
        decal.userData = { type: 'spill', spillLiquid: type, spillName: type === 'glue' ? 'клей' : 'грунтовка', dried: false };
    },
    addCanister: function (x, z, type, label, bodyColor, labelColor) {
        var can = new THREE.Group();
        var body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), new THREE.MeshLambertMaterial({ color: bodyColor }));
        body.position.y = 0.2; can.add(body);
        var labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshLambertMaterial({ color: labelColor }));
        labelMesh.position.set(0, 0.22, 0.151); can.add(labelMesh);
        can.position.set(x, 0.15, z); can.rotation.x = Math.PI / 2;
        this.addProp(can, { interactive: true, type: type, toolName: type === 'glue_can' ? 'glue_can' : null, name: label, volume: 5, isHeld: false, isCarried: false, isFlat: true, restY: 0.15, velocity: new THREE.Vector3(0, 0, 0) });
        return can;
    },
    addWallpaperRoll: function (x, z, texture) {
        var roll = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 16), new THREE.MeshLambertMaterial({ map: texture }));
        roll.position.set(x, 0.15, z);
        roll.rotation.z = Math.PI / 2;
        this.addProp(roll, { interactive: true, type: 'wallpaper_roll', toolName: 'wallpaper_roll', name: 'Рулон обоев', length: 10, width: 1.0, isHeld: false, isCarried: false, isFlat: true, restY: 0.15, velocity: new THREE.Vector3(0, 0, 0) });
        return roll;
    },
    addLooseTools: function () {
        var W = window.GameData.world.roomWidth;
        var D = window.GameData.world.roomDepth;
        this.createToolMesh('scraper', 'Скребок', -W / 2 + 0.7, -0.8);
        this.createToolMesh('roller', 'Валик', -W / 2 + 0.7, -0.2);
        this.createToolMesh('rag', 'Тряпка', -W / 2 + 0.7, 0.4);
        this.createToolMesh('broom', 'Веник', W / 2 - 1.1, D / 2 - 0.7);
        this.createToolMesh('dustpan', 'Совок', W / 2 - 1.35, D / 2 - 0.9);
    },
    createToolMesh: function (toolName, label, x, z) {
        var mesh;
        var isFlat = (toolName === 'scraper' || toolName === 'dustpan' || toolName === 'roller' || toolName === 'rag');
        var groundY = isFlat ? 0.05 : 0;
        if (toolName === 'scraper') {
            mesh = new THREE.Group();
            var sh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), new THREE.MeshLambertMaterial({ color: 0x8b5a2b }));
            sh.position.y = 0.1; mesh.add(sh);
            var blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.06), new THREE.MeshLambertMaterial({ color: 0xb0b0b0 }));
            mesh.add(blade);
        } else if (toolName === 'roller') {
            mesh = new THREE.Group();
            var rh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8), new THREE.MeshLambertMaterial({ color: 0x8b5a2b }));
            rh.position.y = 0.12; mesh.add(rh);
            var roll = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 12), new THREE.MeshLambertMaterial({ color: 0x3498db }));
            roll.rotation.z = Math.PI / 2; roll.position.y = 0.24; mesh.add(roll);
        } else if (toolName === 'broom') {
            mesh = new THREE.Group();
            var bh = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 8), new THREE.MeshLambertMaterial({ color: 0xc49a6c }));
            bh.position.y = 0.25; mesh.add(bh);
            var brush = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.05), new THREE.MeshLambertMaterial({ color: 0xd4a017 }));
            mesh.add(brush);
        } else if (toolName === 'dustpan') {
            mesh = new THREE.Group();
            var dh = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 8), new THREE.MeshLambertMaterial({ color: 0x2f4f4f }));
            dh.position.y = 0.14; dh.rotation.z = 0.3; mesh.add(dh);
            var tray = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.16), new THREE.MeshLambertMaterial({ color: 0x3a5f5f }));
            tray.position.y = 0.02; mesh.add(tray);
        } else if (toolName === 'rag') {
            mesh = new THREE.Group();
            var rc1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.12), new THREE.MeshLambertMaterial({ color: 0xd8d4c8 }));
            mesh.add(rc1);
            var rc2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.1), new THREE.MeshLambertMaterial({ color: 0xcfcabc }));
            rc2.position.set(0.05, 0.025, 0.03); rc2.rotation.y = 0.5; mesh.add(rc2);
        } else {
            mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.12), new THREE.MeshLambertMaterial({ color: 0x999999 }));
        }
        mesh.position.set(x, groundY, z);
        if (isFlat) mesh.rotation.x = Math.PI / 2;
        mesh.userData = { interactive: true, type: 'tool', toolName: toolName, name: label, isHeld: false, isFlat: isFlat, restY: groundY, velocity: new THREE.Vector3(0, 0, 0), homePosition: mesh.position.clone() };
        this.scene.add(mesh);
        this.interactableObjects.push(mesh);
        return mesh;
    },
    attachToolToHand: function (mesh, side) {
        if (!mesh) return;
        mesh.userData.isHeld = true;
        this.wakeItem(mesh);
        this.heldToolMeshes[side] = mesh;
        this.scene.remove(mesh);
        var idx = this.interactableObjects.indexOf(mesh);
        if (idx !== -1) this.interactableObjects.splice(idx, 1);
    },
    detachToolToGround: function (side) {
        var mesh = this.heldToolMeshes[side];
        if (!mesh) return null;
        var cam = this.camera;
        var forward = this._puRayO;
        cam.getWorldDirection(forward);
        mesh.position.copy(cam.position).addScaledVector(forward, 0.8);
        var halfW = window.GameData.world.roomWidth / 2 - 0.3;
        var halfD = window.GameData.world.roomDepth / 2 - 0.3;
        mesh.position.x = Math.max(-halfW, Math.min(halfW, mesh.position.x));
        mesh.position.z = Math.max(-halfD, Math.min(halfD, mesh.position.z));
        mesh.userData.isHeld = false;
        this.wakeItem(mesh);
        if (mesh.userData.isFlat) mesh.rotation.set(Math.PI / 2, 0, 0);
        else mesh.rotation.set(0, 0, 0);
        if (mesh.userData.velocity) mesh.userData.velocity.set(0, 0, 0);
        // 2.1: предмет пришёл из руки — опора не выше камеры; посадка по фактическому низу AABB
        var support = this.findSupport(mesh.position.x, mesh.position.z, cam.position.y + 0.5, mesh, 2.0, cam.position.y);
        var mb = this._puBoxMove.setFromObject(mesh);
        var baseY = mesh.position.y - mb.min.y;
        if (support.y > 2.5) mesh.position.y = baseY;
        else mesh.position.y = support.y + baseY;
        this.scene.add(mesh);
        if (this.interactableObjects.indexOf(mesh) === -1) this.interactableObjects.push(mesh);
        this.heldToolMeshes[side] = null;
        return mesh;
    },
    updateHeldTools: function () {
         var cam = this.camera;
         var stroking = !!(window.GameLogic && window.GameLogic.stroke);
         var fwd = this._heldFwd || (this._heldFwd = new THREE.Vector3());
         if (stroking) cam.getWorldDirection(fwd);
         for (var side in this.heldToolMeshes) {
             if (!this.heldToolMeshes.hasOwnProperty(side)) continue;
             var mesh = this.heldToolMeshes[side];
             if (!mesh) continue;
             var world = this._puCfwd.copy(this.handOffsets[side]);
             world.applyQuaternion(cam.quaternion);
             mesh.position.copy(cam.position).add(world);
             var press = stroking ? 0.16 : 0;
             if (press) mesh.position.addScaledVector(fwd, press);
             mesh.rotation.set(stroking ? -0.22 : 0, cam.rotation.y, 0);
         }
     },
     
    applyGravityToTools: function (delta) {
        var cam = this.camera;
        for (var i = 0; i < this.interactableObjects.length; i++) {
            var tool = this.interactableObjects[i];
            if (!tool.userData) continue;
            var ud = tool.userData;
            // --- sleeping ---
            if (!ud._sleep) ud._sleep = { still: 0, asleep: false };
            // A sleeping body must wake when its recorded support changes.
            if (ud._sleep.asleep && ud._sleep.supportTracked) {
                var sl = ud._sleep;
                var base = sl.supportObject;
                var changed = false;

                if (base) {
                    var bu = base.userData || {};
                    changed = this.interactableObjects.indexOf(base) === -1 ||
                        !base.parent || bu.isHeld || bu.isCarried ||
                        (bu._sleep && !bu._sleep.asleep) ||
                        Math.abs(base.position.x - sl.spx) > 1e-5 ||
                        Math.abs(base.position.y - sl.spy) > 1e-5 ||
                        Math.abs(base.position.z - sl.spz) > 1e-5 ||
                        Math.abs(base.quaternion.x - sl.sqx) > 1e-5 ||
                        Math.abs(base.quaternion.y - sl.sqy) > 1e-5 ||
                        Math.abs(base.quaternion.z - sl.sqz) > 1e-5 ||
                        Math.abs(base.quaternion.w - sl.sqw) > 1e-5 ||
                        Math.abs(base.scale.x - sl.ssx) > 1e-5 ||
                        Math.abs(base.scale.y - sl.ssy) > 1e-5 ||
                        Math.abs(base.scale.z - sl.ssz) > 1e-5;
                }

                if (changed) this.wakeItem(tool);
            }
            if (ud._sleep.asleep) {
                // 2.3: спящий пропускаем физику; будим только при реальном провале низа AABB под пол
                if (ud._aabb && ud._aabb.min.y < -1e-3) {
                    tool.position.y -= ud._aabb.min.y;
                    ud._sleep.asleep = false; ud._sleep.still = 0; ud._aabb = null;
                }
                continue;
            }
            // --- end sleeping ---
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
            if (!this.isPhysicalType(tool.userData.type)) {
                // 2.2: опорные предметы тоже должны засыпать и кэшировать AABB
                if (ud.type === 'testCube' || ud.type === 'trashBag') this._updateSleep(tool, ud);
                continue;
            }
            if (tool.userData.isHeld || tool.userData.isCarried) continue;
            if (tool.userData.type === 'wallpaper_roll' || tool.userData.type === 'wallpaper_piece') {
                this.updatePlankPhysics(tool, delta);
                this._updateSleep(tool, ud);
                continue;
            }
            var vel = tool.userData.velocity;
            if (!vel) vel = tool.userData.velocity = new THREE.Vector3(0, 0, 0);
            var restY = tool.userData.restY || 0;
            // 2.1: опора не выше низа предмета
            var gbox = this._puBoxGrav.setFromObject(tool);
            // 2.3: высота центра над низом AABB — согласовано с solver'ом (restY может расходиться с геометрией)
            var baseY = tool.position.y - gbox.min.y;
            var support = this.findSupport(tool.position.x, tool.position.z, tool.position.y + 0.1, tool, undefined, gbox.min.y + 0.02);
            if (tool.position.y > support.y + baseY + 1e-4) vel.y -= 9.8 * delta;
            vel.multiplyScalar(0.95);
            var nextX = tool.position.x + vel.x * delta;
            var nextY = tool.position.y + vel.y * delta;
            var nextZ = tool.position.z + vel.z * delta;
            var hitWall = this.wallAhead(tool, vel, 0.3);
            if (!hitWall && !this.blocksMove(tool, nextX, nextZ)) {
                tool.position.x = nextX;
                tool.position.z = nextZ;
            } else {
                vel.x = 0; vel.z = 0;
            }
            tool.position.y = nextY;
            gbox = this._puBoxGrav.setFromObject(tool);
            baseY = tool.position.y - gbox.min.y;
            support = this.findSupport(tool.position.x, tool.position.z, tool.position.y + 0.1, tool, undefined, gbox.min.y + 0.02);
            var onGround = tool.position.y <= support.y + baseY + 0.001;
            var damping = onGround ? 6.0 : 0.4;
            var k = Math.max(0, 1 - damping * delta);
            vel.x *= k; vel.z *= k;
            if (onGround && !support.isFloor) { vel.x *= 0.8; vel.z *= 0.8; }
            if (!onGround && tool.userData.type === 'tool') tool.rotation.z += 3 * delta;
            if (tool.position.y <= support.y + baseY) {
                tool.position.y = support.y + baseY;
                if (vel.y < 0) vel.y = 0;
            }
            /* floor-clamp: низ AABB не ниже пола */ if (tool.position.y < baseY) { tool.position.y = baseY; if (vel.y < 0) vel.y = 0; }
            var mWall = Math.max(0.25, this.getGeom(tool.userData.type).radius + 0.05);
            var halfW = window.GameData.world.roomWidth / 2 - mWall;
            var halfD = window.GameData.world.roomDepth / 2 - mWall;
            if (tool.position.x < -halfW) { tool.position.x = -halfW; vel.x = Math.abs(vel.x) * 0.3; }
            if (tool.position.x > halfW) { tool.position.x = halfW; vel.x = -Math.abs(vel.x) * 0.3; }
            if (tool.position.z < -halfD) { tool.position.z = -halfD; vel.z = Math.abs(vel.z) * 0.3; }
            if (tool.position.z > halfD) { tool.position.z = halfD; vel.z = -Math.abs(vel.z) * 0.3; }
            if (onGround && Math.abs(vel.x) < 0.01 && Math.abs(vel.z) < 0.01) vel.set(0, 0, 0);
            // 2.1: ограничение потолком вместо жёсткого 2.8
            var ceil = (window.GameData.world.roomHeight || 3) - 0.02;
            var gbox2 = this._puBoxGrav.setFromObject(tool);
            if (gbox2.max.y > ceil) {
                tool.position.y -= (gbox2.max.y - ceil);
                if (vel.y > 0) vel.y = 0;
            }
            this._updateSleep(tool, ud);
        }
    },
    _updateSleep: function (tool, ud) {
        var s = ud._sleep;
        if (!s) { s = ud._sleep = { still: 0, asleep: false }; }
        if (s.asleep) return;
        var p = tool.position, q = tool.quaternion;
        if (s.px === undefined) { s.px = p.x; s.py = p.y; s.pz = p.z; s.qx = q.x; s.qy = q.y; s.qz = q.z; s.qw = q.w; s.still = 0; return; }
        var dp = Math.abs(p.x - s.px) + Math.abs(p.y - s.py) + Math.abs(p.z - s.pz);
        var dq = Math.abs(q.x - s.qx) + Math.abs(q.y - s.qy) + Math.abs(q.z - s.qz) + Math.abs(q.w - s.qw);
        if (dp < 1e-4 && dq < 1e-4) {
            s.still++;
            if (s.still > 30) {
                s.asleep = true;
                tool.updateMatrixWorld();
                // 2.6: переиспользуем пул, затем копируем значения в собственный Box3 предмета
                var sb = this._puBox.setFromObject(tool);
                ud._aabb = ud._aabb || new THREE.Box3();
                ud._aabb.copy(sb);

                // Record support once when entering sleep, not every frame.
                var sleepSupport = this.findSupport(
                    tool.position.x, tool.position.z,
                    ud._aabb.max.y + 0.05, tool, 5,
                    ud._aabb.min.y + 0.02
                );
                var supportObject = sleepSupport.hitObject
                    ? this.ownerItem(sleepSupport.hitObject) : null;

                s.supportTracked = true;
                s.supportObject = supportObject;

                if (supportObject) {
                    var bp = supportObject.position;
                    var bq = supportObject.quaternion;
                    var bs = supportObject.scale;
                    s.spx = bp.x; s.spy = bp.y; s.spz = bp.z;
                    s.sqx = bq.x; s.sqy = bq.y;
                    s.sqz = bq.z; s.sqw = bq.w;
                    s.ssx = bs.x; s.ssy = bs.y; s.ssz = bs.z;
                }
            }
        } else {
            s.still = 0;
        }
        s.px = p.x; s.py = p.y; s.pz = p.z;
        s.qx = q.x; s.qy = q.y; s.qz = q.z; s.qw = q.w;
    },
    wakeItem: function (tool) {
        if (!tool || !tool.userData) return;
        var s = tool.userData._sleep;
        if (s) { s.asleep = false; s.still = 0; }
        tool.userData._aabb = null;
    },
    kickTool: function (playerVelocity, tool) {
        if (!tool || !tool.userData || tool.userData.isHeld) return;
        var vel = tool.userData.velocity;
        if (!vel) return;
        if (vel.lengthSq() > 1.0) return;
        this.wakeItem(tool);
        vel.x = playerVelocity.x * 0.5;
        vel.z = playerVelocity.z * 0.5;
        vel.y = 1.5;
        var data = window.GameData;
        var margin = 0.1;
        var halfW = data.world.roomWidth / 2 - margin;
        var halfD = data.world.roomDepth / 2 - margin;
        if ((tool.position.x <= -halfW && vel.x < 0) || (tool.position.x >= halfW && vel.x > 0)) vel.x = 0;
        if ((tool.position.z <= -halfD && vel.z < 0) || (tool.position.z >= halfD && vel.z > 0)) vel.z = 0;
        var support = this.findSupport(tool.position.x, tool.position.z, tool.position.y + 0.1, tool);
        tool.position.y = support.y + (tool.userData.restY || 0) + 0.01;
    },
    wallAhead: function (tool, vel, dist) {
        if (!this.wallObjects.length) return false;
        var len = Math.hypot(vel.x, vel.z);
        if (len < 0.001) return false;
        var dir = this._puB1.set(vel.x / len, 0, vel.z / len);
        var origin = this._puB2.set(tool.position.x, tool.position.y + (tool.userData.restY || 0) * 0.5 + 0.05, tool.position.z);
        this.supportRay.set(origin, dir);
        this.supportRay.far = dist;
        var hits = this.supportRay.intersectObjects(this.wallObjects, false);
        return hits.length > 0;
    },
    blocksMove: function (tool, x, z) {
        // 2.1: опора не выше текущего низа предмета (по AABB, не по restY)
        var mb = this._puBoxMove.setFromObject(tool);
        var maxY = mb.min.y + 0.02;
        var supportHere = this.findSupport(tool.position.x, tool.position.z, tool.position.y + 0.1, tool, undefined, maxY);
        var supportNext = this.findSupport(x, z, tool.position.y + 0.1, tool, undefined, maxY);
        if (supportHere.isFloor === false && supportNext.isFloor) return false;
        var step = supportNext.y - supportHere.y;
        if (step > 0.25) return true;
        var midY = mb.max.y + 0.05;
        if (!supportNext.isFloor && supportNext.y > midY) return true;
        return false;
    },
    updateUprightRoll: function (tool, delta) {
        var p = tool.position;
        var ud = tool.userData;
        if (ud.topple) {
            var tp = ud.topple;
            tp.t += delta * 2.2;
            var k = Math.min(1, tp.t);
            var cur = k * Math.PI / 2;
            var s = Math.sin(cur);
            tool.quaternion.setFromAxisAngle(this._puB1.set(tp.dir.z, 0, -tp.dir.x), cur);
            p.x = tp.ox + tp.dir.x * 0.3 * s;
            p.z = tp.oz + tp.dir.z * 0.3 * s;
            p.y = tp.oy + 0.4 - 0.25 * s;
            if (k >= 1) {
                ud.upright = false; ud.tilt = 0; delete ud.topple;
                p.y = ud.restY || 0.15;
                if (!ud.velocity) ud.velocity = new THREE.Vector3();
                ud.velocity.set(tp.dir.x * 0.4, 0, tp.dir.z * 0.4);
            }
            return;
        }
        var sup = this.findSupport(p.x, p.z, p.y + 0.2, tool).y;
        if (sup < p.y - 0.48) {
            var dir = this._puB2.set(1, 0, 0);
            if (ud.velocity && (Math.abs(ud.velocity.x) + Math.abs(ud.velocity.z)) > 0.05) {
                dir.set(ud.velocity.x, 0, ud.velocity.z).normalize();
            }
            ud.topple = { t: 0, dir: dir.clone(), ox: p.x, oy: sup, oz: p.z };
            return;
        }
        tool.rotation.set(0, ud.yaw || 0, 0);
    },
    updateFlatPiecePhysics: function (tool, delta) {
        var vel = tool.userData.velocity;
        if (!vel) vel = tool.userData.velocity = new THREE.Vector3(0, 0, 0);
        var restY = tool.userData.restY || 0;
        var sup = this.findSupport(tool.position.x, tool.position.z, tool.position.y + 0.1, tool);
        if (tool.position.y > sup.y + restY + 0.001) vel.y -= 9.8 * delta;
        var damp = Math.max(0, 1 - 5 * delta);
        vel.x *= damp; vel.z *= damp;
        var nx = tool.position.x + vel.x * delta, nz = tool.position.z + vel.z * delta;
        if (!this.wallAhead(tool, vel, 0.3) && !this.blocksMove(tool, nx, nz)) {
            tool.position.x = nx; tool.position.z = nz;
        } else {
            vel.x = 0; vel.z = 0;
        }
        sup = this.findSupport(tool.position.x, tool.position.z, tool.position.y + 0.1, tool);
        tool.position.y += vel.y * delta;
        if (tool.position.y <= sup.y + restY) {
            tool.position.y = sup.y + restY;
            if (vel.y < 0) vel.y = 0;
        }
    },
    updatePlankPhysics: function (tool, delta) {
        if (tool.userData.type === "wallpaper_piece") { this.updateFlatPiecePhysics(tool, delta); return; }
        if (tool.userData.upright) { this.updateUprightRoll(tool, delta); return; }
        var vel = tool.userData.velocity;
        if (!vel) vel = tool.userData.velocity = new THREE.Vector3(0, 0, 0);
        var restY = tool.userData.restY || 0;
        var L = tool.userData.type === 'wallpaper_roll' ? 0.8 : ((tool.geometry && tool.geometry.parameters && tool.geometry.parameters.height) || 2.7);
        var halfL = L / 2;
        var p = tool.position;
        var axis3 = this._puPlAxis.set(0, 1, 0).applyQuaternion(tool.quaternion);
        var dir = this._puPlDir.set(axis3.x, 0, axis3.z);
        if (dir.lengthSq() < 0.04) dir.set(1, 0, 0);
        dir.normalize();
        var e1x = p.x + dir.x * halfL, e1z = p.z + dir.z * halfL, e1y = p.y + axis3.y * halfL;
        var e2x = p.x - dir.x * halfL, e2z = p.z - dir.z * halfL, e2y = p.y - axis3.y * halfL;
        var h1 = this.findSupport(e1x, e1z, e1y + 0.3, tool).y;
        var h2 = this.findSupport(e2x, e2z, e2y + 0.3, tool).y;
        var hc = this.findSupport(p.x, p.z, p.y + 0.3, tool).y;
        var air1 = (e1y - restY) - h1 > 0.15;
        var air2 = (e2y - restY) - h2 > 0.15;
        var yT, tiltT = 0, slide = 0;
        if (air1 || air2) {
            var s1 = this.findSupport(p.x + dir.x * 0.12, p.z + dir.z * 0.12, p.y + 0.3, tool).y;
            var s2 = this.findSupport(p.x - dir.x * 0.12, p.z - dir.z * 0.12, p.y + 0.3, tool).y;
            var narrow = (hc - s1 > 0.1) && (hc - s2 > 0.1);
            if ((p.y - restY) - hc < 0.15 && hc > 0.05 && !narrow) {
                yT = hc + restY; tiltT = 0;
                if (air1 !== air2 && L < 0.5) { slide = air1 ? 1 : -1; tiltT = slide * 0.3; }
            } else {
                var lowDir = air1 ? 1 : -1;
                slide = lowDir; yT = restY; tiltT = lowDir * 0.6;
            }
        } else if (hc > (h1 + h2) / 2 + 0.02) {
            var hLow = Math.min(h1, h2);
            yT = (hc + hLow) / 2 + restY;
            tiltT = (h1 < h2 ? 1 : -1) * Math.min(0.6, Math.atan2(hc - hLow, halfL));
        } else {
            yT = (h1 + h2) / 2 + restY;
            tiltT = Math.atan2(h2 - h1, L);
            if (Math.abs(h2 - h1) > 0.15) slide = (h2 < h1) ? -1 : 1;
        }
        if (p.y > yT + 0.03) {
            vel.y -= 9.8 * delta; p.y += vel.y * delta;
            if (p.y <= yT) { p.y = yT; if (vel.y < 0) vel.y = 0; }
        } else {
            p.y = yT; if (vel.y < 0) vel.y = 0;
        }
        if (tool.userData.type === 'wallpaper_roll') slide = 0;
        if (slide !== 0) {
            vel.x += dir.x * slide * 2.0 * delta;
            vel.z += dir.z * slide * 2.0 * delta;
        }
        var k = Math.max(0, 1 - 4 * delta);
        vel.x *= k; vel.z *= k;
        var nx = p.x + vel.x * delta, nz = p.z + vel.z * delta;
        if (!this.wallAhead(tool, vel, 0.3) && !this.blocksMove(tool, nx, nz)) {
            p.x = nx; p.z = nz;
        } else {
            vel.x = 0; vel.z = 0;
        }
        var cur = tool.userData.tilt || 0;
        var dTilt = Math.abs(tiltT - cur);
        // 4.2: снапшот cur → tiltT при малом расхождении (иначе экспоненциальное сглаживание
        // никогда не даст dTilt < 1e-6, quaternion пересчитывается каждый кадр, _updateSleep не спит)
        if (dTilt < 1e-4) {
            cur = tiltT;
            // страж ориентации: фиксируем стабильный кватернион, чтобы applyTipping не конфликтовал
            if (tool.userData._watchQ) { tool.userData._watchQ.copy(tool.quaternion); }
            else { tool.userData._watchQ = tool.quaternion.clone(); }
            tool.userData._watchT = performance.now();
        } else {
            cur += (tiltT - cur) * Math.min(1, 8 * delta);
        }
        tool.userData.tilt = cur;
        // 4.2: пересчитывать quaternion только при реальном изменении tilt
        var dTiltNow = Math.abs(tiltT - cur);
        if (dTiltNow > 1e-6) {
            var up = this._puPlUp.set(0, 1, 0);
            var xA = this._puPlxA.crossVectors(dir, up).normalize();
            var m = this._puPlM.makeBasis(xA, dir, up);
            var qBase = this._puPlQ1.setFromRotationMatrix(m);
            var qTilt = this._puPlQ2.setFromAxisAngle(this._puPlDir.set(dir.z, 0, -dir.x), cur);
            tool.quaternion.copy(qTilt.multiply(qBase));
        }
    },
    findSupport: function (x, z, startY, self, maxDist, maxY) {
        var dist = maxDist || 0.5;
        this.supportRay.far = dist;
        this._puRayO.set(x, startY, z);
        this.supportRay.set(this._puRayO, this._puRayD);
        this.supportRay.params.Line = { threshold: 0 };
        var hits = this.supportRay.intersectObjects(this.scene.children, true);
        var selfBox = null;
        for (var i = 0; i < hits.length; i++) {
            var obj = hits[i].object;
            if (this.isSelfOrChild(obj, self)) continue;
            var ud = obj.userData;
            if (ud && (ud.isGhost || ud.isDebris || ud.isWetLayer || ud.isFX || ud.type === 'exit' || ud.type === 'spill' || ud.tmLine)) continue;
             if (obj.isPoints) continue;
            if (obj.isLine) continue;
            if (ud && (ud.isCarried || ud.isHeld)) continue;
            if (this.isPlane(obj)) continue;
            if (hits[i].point.y > startY) continue;
            // 2.1: критерий опоры — поверхность не выше заданной границы (низа предмета)
            if (maxY !== undefined && maxY !== null && hits[i].point.y > maxY) continue;
            // 2.1: проникновение AABB кандидата в AABB self — не опора, а пересечение
            if (self) {
                var owner = this.ownerItem(obj);
                if (owner && owner !== self) {
                    var su = self.userData;
                    if (!selfBox) selfBox = (su && su._sleep && su._sleep.asleep && su._aabb) ? su._aabb : this._puSbSelf.setFromObject(self);
                    var ou = owner.userData;
                    var other = (ou && ou._sleep && ou._sleep.asleep && ou._aabb) ? ou._aabb : this._puSbOther.setFromObject(owner);
                    if (other.max.x > selfBox.min.x + 0.005 && other.min.x < selfBox.max.x - 0.005 &&
                        other.max.z > selfBox.min.z + 0.005 && other.min.z < selfBox.max.z - 0.005 &&
                        other.max.y > selfBox.min.y + 0.005 && other.min.y < selfBox.max.y - 0.005) {
                        continue;
                    }
                }
            }
            return { y: hits[i].point.y, isFloor: false, hitObject: obj };
        }
        return { y: 0, isFloor: true, hitObject: null };
    },
    ownerItem: function (obj) {
        var n = obj;
        while (n) {
            if (n.userData && n.userData.interactive) return n;
            n = n.parent;
        }
        return null;
    },
    isSelfOrChild: function (obj, self) {
        if (!self) return false;
        var node = obj;
        while (node) {
            if (node === self) return true;
            node = node.parent;
        }
        return false;
    },
    isPlane: function (obj) {
        return !!(obj.geometry && obj.geometry.type === 'PlaneGeometry');
    },
    updateBagVisual: function () {
        var bag = this.trashBag;
        if (!bag) return;
        var data = window.GameData;
        var fill = data.maxTrash > 0 ? data.trashCount / data.maxTrash : 0;
        if (fill > 1) fill = 1;
        if (fill < 0) fill = 0;
        bag.scale.y = 1.0 + fill * 0.3;
        if (!bag.userData.isCarried) bag.position.y = 0.35 * bag.scale.y;
    },
    tearWallpaper: function (strip, hitPoint, uv) {
        var map = strip.material.map;
        if (!map || !map.image) return;
        var canvas = map.image;
        var ctx = canvas.getContext('2d');
        var SIZE = canvas.width;
        var px = uv.x * SIZE;
        var py = (1 - uv.y) * SIZE;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(px, py, 40, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        map.needsUpdate = true;
        var pieceCanvas = document.createElement('canvas');
        pieceCanvas.width = SIZE; pieceCanvas.height = SIZE;
        pieceCanvas.getContext('2d').drawImage(canvas, 0, 0);
        var pieceTexture = new THREE.CanvasTexture(pieceCanvas);
        var piece = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.4), new THREE.MeshLambertMaterial({ map: pieceTexture, side: THREE.DoubleSide, transparent: true, alphaTest: 0.5 }));
        piece.position.copy(hitPoint);
        piece.position.x += 0.03;
        piece.rotation.set(0, Math.PI / 2, 0);
        piece.userData = {
            isDebris: true,
            velocity: new THREE.Vector3(1.0 + Math.random() * 0.8, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 1.2),
            rotSpeed: (Math.random() - 0.5) * 4
        };
        this.scene.add(piece);
        this.debrisObjects.push(piece);
        strip.userData._alphaDirty = true;
         window.GameData.addHistory("Оторван кусок обоев");
    },
    updateDebris: function (delta) {
        for (var i = this.debrisObjects.length - 1; i >= 0; i--) {
            var piece = this.debrisObjects[i];
            var vel = piece.userData.velocity;
            vel.y -= 9.8 * delta;
            piece.position.x += vel.x * delta;
            piece.position.y += vel.y * delta;
            piece.position.z += vel.z * delta;
            piece.rotation.y += piece.userData.rotSpeed * delta;
            if (piece.position.y <= 0.02) {
                piece.position.y = 0.02;
                piece.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
                piece.userData.velocity.set(0, 0, 0);
                piece.userData.rotSpeed = 0;
                if (this.interactableObjects.indexOf(piece) === -1) this.interactableObjects.push(piece);
                this.debrisObjects.splice(i, 1);
            }
        }
    },
    primerWall: function (strip, hitPoint, uv) {
        this.paintArea(strip, uv, '#cccccc', 46, 'Загрунтован участок стены');
        strip.userData.primed = Math.min(1, (strip.userData.primed || 0) + 0.15);
    },
    glueWall: function (strip, hitPoint, uv) {
        this.paintArea(strip, uv, 'rgba(255, 235, 150, 0.55)', 40, 'Нанесён клей на полотно');
        strip.userData.glued = true;
    },
    stickWallpaperPiece: function (piece, wall, hitPoint, hitNormal) {
        var geo = piece.geometry.clone();
        var mat = piece.material.clone();
        var newMesh = new THREE.Mesh(geo, mat);
        newMesh.position.copy(hitPoint).addScaledVector(hitNormal, 0.02);
        newMesh.quaternion.setFromUnitVectors(this._tmpNormal.set(0, 0, 1), hitNormal);
        var fallsAt = null;
        if ((wall.userData.primed || 0) < 0.7) {
            fallsAt = Date.now() + (15000 + Math.random() * 15000);
        }
        newMesh.userData = { type: 'glued_wallpaper', interactive: false, parentStrip: wall, fallsAt: fallsAt, originalPiece: piece.userData };
        this.gluedPieces.push(newMesh);
        this.scene.add(newMesh);
        return true;
    },
    removeGluedPiece: function (mesh) {
        var idx = this.gluedPieces.indexOf(mesh);
        if (idx !== -1) this.gluedPieces.splice(idx, 1);
        this.scene.remove(mesh);
    },
    updateGluedPieces: function (delta) {
        if (!this._gluedTimer) this._gluedTimer = 0;
        this._gluedTimer += delta;
        if (this._gluedTimer < 1.0) return;
        this._gluedTimer = 0;
        var now = Date.now();
        for (var i = this.gluedPieces.length - 1; i >= 0; i--) {
            var g = this.gluedPieces[i];
            if (!g.userData || !g.userData.fallsAt) continue;
            if (now < g.userData.fallsAt) continue;
            if (Math.random() < 0.5) this._dropGluedPiece(g);
        }
    },
    _dropGluedPiece: function (mesh) {
        var data = window.GameData;
        var ud = mesh.userData.originalPiece || {};
        var wallUd = mesh.userData.parentStrip && mesh.userData.parentStrip.userData;
        var reason = wallUd && wallUd.primed < 0.7 ? 'слабая грунтовка' : 'клей потерял свойства';
        data.addHistory('Обои отслоились: ' + reason);
        window.GameLogic.showHintText('Обои отслоились от стены! (' + reason + ')');
        this.scene.remove(mesh);
        var dropGeo = mesh.geometry.clone();
        var dropMat = mesh.material.clone();
        var dropMesh = new THREE.Mesh(dropGeo, dropMat);
        dropMesh.position.set(mesh.position.x, 0.02, mesh.position.z);
        dropMesh.rotation.set(-Math.PI / 2, 0, 0);
        dropMesh.userData = {
            interactive: true, type: 'wallpaper_piece', name: 'Кусок обоев (отпавший)',
            isHeld: false, isCarried: false, isFlat: true, restY: 0.02, flipped: ud.flipped || false,
            glued: false, faceMat: ud.faceMat || dropMat,
            backMat: ud.backMat || new THREE.MeshLambertMaterial({ color: 0xbfb5a3, side: THREE.DoubleSide }),
            crumpled: ud.crumpled || false, velocity: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.3, (Math.random() - 0.5) * 0.5)
        };
        this.scene.add(dropMesh);
        if (this.interactableObjects.indexOf(dropMesh) === -1) this.interactableObjects.push(dropMesh);
        if (this.debrisObjects.indexOf(dropMesh) === -1) this.debrisObjects.push(dropMesh);
        this.removeGluedPiece(mesh);
    },
    paintArea: function (strip, uv, color, radius, logText) {
        var map = strip.material.map;
        if (!map || !map.image) return;
        var canvas = map.image;
        var ctx = canvas.getContext('2d');
        var SIZE = canvas.width;
        var px = uv.x * SIZE;
        var py = (1 - uv.y) * SIZE;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
        map.needsUpdate = true;
        window.GameData.addHistory(logText);
    },
    paintWall: function (strip, hitPoint, uv) {
        this.paintArea(strip, uv, '#3498db', 40, 'Покрашен участок обоев');
    },
    addTestCube: function () {
        var geometry = new THREE.BoxGeometry(0.5, 0.5, 0.5);
        var material = new THREE.MeshLambertMaterial({ color: 0x00ff00 });
        var cube = new THREE.Mesh(geometry, material);
        cube.position.set(0, 0.25, 0);
        cube.userData = {
            interactive: true, type: 'testCube', restY: 0.25, velocity: new THREE.Vector3(0, 0, 0),
            name: "Осмотреть",
            interact: function (mesh) {
                mesh.material.color.setHex(Math.floor(Math.random() * 0xffffff));
                window.GameData.addHistory("Осмотр куба: цвет изменён");
            }
        };
        this.scene.add(cube);
        this.interactableObjects.push(cube);
    },
    /**
     * Переносимые материалы (рулоны, канистры) следуют за камерой
     */
    updateCarriedMaterials: function () {
        var data = window.GameData;
        var cam = this.camera;
        ['right', 'left'].forEach(function (side) {
            var handItem = data[side + 'Hand'];
            if (handItem === 'wallpaper_piece') return;
            if (!handItem) return;
            for (var i = 0; i < this.interactableObjects.length; i++) {
                var obj = this.interactableObjects[i];
                if (obj.userData && obj.userData.type === handItem && obj.userData.isCarried) {
                    var forward = this._puCfwd;
                    cam.getWorldDirection(forward);
                    var right = this._puCright.crossVectors(forward, cam.up).normalize();
                    var offset = side === 'right' ? 0.35 : -0.35;
                    obj.position.copy(cam.position).addScaledVector(forward, 0.75).addScaledVector(right, offset);
                    obj.position.y -= 0.4;
                }
            }
        }.bind(this));
    },
    physicalTypes: ['tool', 'bucket', 'wallpaper_roll', 'glue_can', 'primer_can', 'wallpaper_piece', 'tray', 'knife', 'tape_measure'],
    stackableTypes: ['testCube', 'trashBag', 'wallpaper_roll', 'glue_can', 'primer_can'],
    geoms: {
        tool: { radius: 0.26, topY: 0.3 }, bucket: { radius: 0.18, topY: 0.3 },
        wallpaper_roll: { radius: 0.45, topY: 0.3 }, glue_can: { radius: 0.27, topY: 0.3 },
        primer_can: { radius: 0.27, topY: 0.3 }, tray: { radius: 0.3, topY: 0.12 },
        wallpaper_piece: { radius: 0.15, topY: 0.03 }, trashBag: { radius: 0.3, topY: 0.7 },
        testCube: { radius: 0.44, topY: 0.5 },
        knife: { radius: 0.12, topY: 0.05 }, tape_measure: { radius: 0.08, topY: 0.1 }
    },
    furnitureColliders: [],
    // LEGACY (v1): не используется. Актуальная реализация —
    // js/systems/placement.js. Удалить при разделении renderer.js.
    ghost: { active: false, side: null, mesh: null, angle: 0, valid: false, pos: null },
    clampAllItems: function () {
        var listAll = this.interactableObjects;
        var halfW = window.GameData.world.roomWidth / 2;
        var halfD = window.GameData.world.roomDepth / 2;
        for (var ci = 0; ci < listAll.length; ci++) {
            var co = listAll[ci];
            if (!co || !co.userData || co.userData.isGhost) continue;
            var st = co.userData.type;
            if (st === 'wallpaper' || st === 'exit' || st === 'sink' || st === 'tap_valve' || st === 'spill' || st === 'surface') continue;
            if (co.userData.isCarried || co.userData.isHeld) continue;
            var box = this._puBoxClamp.setFromObject(co);
            var px = co.position.x, pz = co.position.z;
            var minX = -halfW + (px - box.min.x), maxX = halfW - (box.max.x - px);
            var minZ = -halfD + (pz - box.min.z), maxZ = halfD - (box.max.z - pz);
            if (minX > maxX) { minX = maxX = (minX + maxX) / 2; }
            if (minZ > maxZ) { minZ = maxZ = (minZ + maxZ) / 2; }
            var nx = Math.max(minX, Math.min(maxX, px));
            var nz = Math.max(minZ, Math.min(maxZ, pz));
            if (nx !== px || nz !== pz) {
                co.position.x = nx; co.position.z = nz;
                box = this._puBoxClamp.setFromObject(co);
                px = nx; pz = nz;
            }
            // 2.1: опора не выше низа предмета
            var sup = this.findSupport(px, pz, box.max.y + 0.1, co, 1.0, box.min.y + 0.02);
            if (box.min.y < sup.y - 1e-4) {
                var lift = sup.y - box.min.y;
                co.position.y += lift;
                if (lift > 0.002) this.wakeItem(co);
                var v = co.userData.velocity;
                if (v && v.y < 0) v.y = 0;
            }
        }
    },
    rotateObjectYClamped: function (obj, dir) {
        if (!obj) return;
        var oldRot = obj.rotation.y;
        this.rotateObjectY(obj, dir);
        obj.updateMatrixWorld();
        var W = window.GameData.world;
        var halfW = W.roomWidth / 2, halfD = W.roomDepth / 2;
        var box = new THREE.Box3().setFromObject(obj);
        if (box.min.x < -halfW || box.max.x > halfW || box.min.z < -halfD || box.max.z > halfD) {
            obj.rotation.y = oldRot;
            obj.updateMatrixWorld();
        }
        if (obj.userData && obj.userData._watchQ) {
            obj.userData._watchQ = obj.quaternion.clone();
            obj.userData._watchT = performance.now();
        }
    },
    // 2.3: solver по трём осям с массами и осью минимума
    STATIC_TYPES: { wallpaper: 1, exit: 1, sink: 1, surface: 1, tap_valve: 1, spill: 1 },
    separateItems: function () {
        var list = this.interactableObjects;
        var items = [];
        var i, o, ud;
        this._puSepN = 0;
        for (i = 0; i < list.length; i++) {
            o = list[i];
            if (!o || !o.userData) continue;
            ud = o.userData;
            if (ud.isGhost || ud.isCarried || ud.isHeld) continue;
            if (ud.type === 'tap_valve' || ud.type === 'spill' || ud.type === 'surface') continue;
            var box;
            var asleep = !!(ud._sleep && ud._sleep.asleep && ud._aabb);
            if (asleep) {
                // кэш спящего: ссылка без клонирования (0 аллокаций в покое)
                box = ud._aabb;
            } else {
                // 2.6: пул Box3 — 0 аллокаций на кадр
                var pool = this._puSepBoxes;
                if (this._puSepN >= pool.length) pool.push(new THREE.Box3());
                box = pool[this._puSepN++];
                o.updateMatrixWorld();
                box.setFromObject(o);
            }
            items.push({
                o: o, box: box, asleep: asleep,
                mass: this.STATIC_TYPES[ud.type] ? Infinity : this.getMass(o),
                movable: !ud.isCarried && !ud.isHeld && !this.STATIC_TYPES[ud.type]
            });
        }
        var n = items.length;
        if (n < 2) return;
        for (var pass = 0; pass < 6; pass++) {
            var totalPen = 0;
            for (var a = 0; a < n; a++) {
                var A = items[a];
                for (var b = a + 1; b < n; b++) {
                    var B = items[b];
                    if (!A.movable && !B.movable) continue;
                    var ox = Math.min(A.box.max.x, B.box.max.x) - Math.max(A.box.min.x, B.box.min.x);
                    if (ox <= 1e-4) continue;
                    var oy = Math.min(A.box.max.y, B.box.max.y) - Math.max(A.box.min.y, B.box.min.y);
                    if (oy <= 1e-4) continue;
                    var oz = Math.min(A.box.max.z, B.box.max.z) - Math.max(A.box.min.z, B.box.min.z);
                    if (oz <= 1e-4) continue;
                    totalPen += ox + oy + oz;
                    // доли по массе: лёгкий двигается больше, статика (Infinity) — не двигается
                    var sA, sB;
                    var mA = A.mass, mB = B.mass;
                    if (mA === Infinity && mB === Infinity) { sA = 0; sB = 0; }
                    else if (mA === Infinity) { sA = 0; sB = 1; }
                    else if (mB === Infinity) { sA = 1; sB = 0; }
                    else { var ms = mA + mB; sA = mB / ms; sB = mA / ms; }
                    if (!A.movable) sA = 0;
                    if (!B.movable) sB = 0;
                    if (sA === 0 && sB === 0) continue;
                    var ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
                    var useY = (oy <= ox && oy <= oz);
                    if (useY) {
                        var aTop = (A.box.min.y + A.box.max.y) >= (B.box.min.y + B.box.max.y);
                        var top = aTop ? A : B, bot = aTop ? B : A;
                        // Тяжёлый (или равный по массе) на лёгком не висит: если нижний на полу — разводим по XZ
                        if (bot.box.min.y <= 0.02 && top.mass >= bot.mass) useY = false;
                    }
                    if (useY) {
                        // ось минимума Y: верхний садится на нижний, вниз не проваливаемся
                        var aTop2 = (A.box.min.y + A.box.max.y) >= (B.box.min.y + B.box.max.y);
                        var top2 = aTop2 ? A : B, bot2 = aTop2 ? B : A;
                        var sTop = aTop2 ? sA : sB, sBot = aTop2 ? sB : sA;
                        if (bot2.box.min.y <= 0.02) {
                            // нижний на полу — верхний берёт всё проникновение
                            if (aTop2) ay = oy; else by = oy;
                        } else {
                            var topMove = oy * sTop, botMove = oy * sBot;
                            if (aTop2) { ay = topMove; by = -botMove; } else { by = topMove; ay = -botMove; }
                        }
                    } else if (ox <= oz) {
                        var sx = (B.o.position.x >= A.o.position.x) ? 1 : -1;
                        ax = -sx * ox * sA; bx = sx * ox * sB;
                    } else {
                        var sz = (B.o.position.z >= A.o.position.z) ? 1 : -1;
                        az = -sz * oz * sA; bz = sz * oz * sB;
                    }
                    if (ax || ay || az) {
                        A.o.position.x += ax; A.o.position.y += ay; A.o.position.z += az;
                        A.box.min.x += ax; A.box.max.x += ax;
                        A.box.min.y += ay; A.box.max.y += ay;
                        A.box.min.z += az; A.box.max.z += az;
                    }
                    if (bx || by || bz) {
                        B.o.position.x += bx; B.o.position.y += by; B.o.position.z += bz;
                        B.box.min.x += bx; B.box.max.x += bx;
                        B.box.min.y += by; B.box.max.y += by;
                        B.box.min.z += bz; B.box.max.z += bz;
                    }
                    if (Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 1e-4) this.wakeItem(A.o);
                    if (Math.abs(bx) + Math.abs(by) + Math.abs(bz) > 1e-4) this.wakeItem(B.o);
                }
            }
            if (totalPen < 1e-3) break;
        }
    },
    getEffectiveUp: function (o) {
        var ud = o.userData || {};
        var c = ud._effUp;
        var q = o.quaternion;
        if (c && !ud._effUpDirty &&
            c.qx === q.x && c.qy === q.y && c.qz === q.z && c.qw === q.w) {
            return c;
        }
        var best = null, bestVol = 0;
        var sz = this._puGsz;
        o.traverse(function (n) {
            if (!n.isMesh || !n.geometry || !n.geometry.attributes || !n.geometry.attributes.position) return;
            if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
            n.geometry.boundingBox.getSize(sz);
            var vol = sz.x * sz.y * sz.z;
            if (vol > bestVol) { bestVol = vol; best = n; }
        });
        var out = { up: new THREE.Vector3(0, 1, 0), q: new THREE.Quaternion(), baked: false };
        var qw = o.getWorldQuaternion(this._puGq);
        if (!best) { out.q.copy(qw); out.qx = q.x; out.qy = q.y; out.qz = q.z; out.qw = q.w; ud._effUp = out; ud._effUpDirty = false; return out; }
        var qm = best.getWorldQuaternion(this._puGqm);
        out.q.copy(qm);
        var pos = best.geometry.attributes.position;
        if (!best.geometry.boundingBox) best.geometry.computeBoundingBox();
        var maxY = best.geometry.boundingBox.max.y;
        var minY = best.geometry.boundingBox.min.y;
        var eps = (maxY - minY) * 0.02 + 1e-4;
        var a = this._puGa, b = this._puGb, c3 = this._puGc;
        var e1 = this._puGe1, e2 = this._puGe2;
        var nrm = this._puGnrm.set(0, 0, 0), tmp = this._puGtmp;
        var cnt = 0, t, i0, i1, i2;
        if (best.geometry.index) {
            var idx = best.geometry.index;
            for (t = 0; t + 2 < idx.count; t += 3) {
                i0 = idx.getX(t); i1 = idx.getX(t + 1); i2 = idx.getX(t + 2);
                a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c3.fromBufferAttribute(pos, i2);
                if (a.y >= maxY - eps && b.y >= maxY - eps && c3.y >= maxY - eps) {
                    e1.subVectors(b, a); e2.subVectors(c3, a);
                    tmp.crossVectors(e1, e2); nrm.add(tmp); cnt++;
                }
            }
        } else {
            for (t = 0; t + 2 < pos.count; t += 3) {
                a.fromBufferAttribute(pos, t); b.fromBufferAttribute(pos, t + 1); c3.fromBufferAttribute(pos, t + 2);
                if (a.y >= maxY - eps && b.y >= maxY - eps && c3.y >= maxY - eps) {
                    e1.subVectors(b, a); e2.subVectors(c3, a);
                    tmp.crossVectors(e1, e2); nrm.add(tmp); cnt++;
                }
            }
        }
        if (cnt > 0 && nrm.lengthSq() > 1e-10) {
            nrm.normalize();
            out.baked = nrm.y < 0.978;
            out.up.copy(nrm).applyQuaternion(qm);
        } else {
            out.up.set(0, 1, 0).applyQuaternion(qm);
        }
        out.qx = q.x; out.qy = q.y; out.qz = q.z; out.qw = q.w;
        ud._effUp = out; ud._effUpDirty = false;
        return out;
    },
    MASS_TABLE: {
        testCube: 4.0, trashBag: 8.0, bucket: 10.0, primer_can: 15.0, glue_can: 14.0,
        knife: 0.2, tape_measure: 0.4, tool: 1.0, wallpaper_roll: 9.0, wallpaper_piece: 2.0, wallpaper: 3.0
    },
    // Explicit gameplay parameters, not measured asset properties.
    BUCKET_WATER_MASS: { dryKg: 1.0, waterKgPerLitre: 1.0 },
    getMass: function (o) {
        var ud = o.userData || {};
        var t = ud.type;
        var film = ud._waterFilmLitres || 0;
        if (t === 'bucket' && !ud.cut) {
            var litres = ud.volumeUsed === undefined ? 0 : ud.volumeUsed;
            if (Number.isFinite(litres) && litres >= 0 &&
                (litres === 0 || ud.content === 'water')) {
                return this.BUCKET_WATER_MASS.dryKg +
                    (litres + film) * this.BUCKET_WATER_MASS.waterKgPerLitre;
            }
        }
        var legacyMass = (t && this.MASS_TABLE[t]) || 2.0;
        return legacyMass + (t === 'bucket' && !ud.cut
            ? film * this.BUCKET_WATER_MASS.waterKgPerLitre : 0);
    },
    // 3.2: доля заполнения тары 0..1 (ведро: volumeUsed/volume, ванночка: fill/capacity, канистра: volume/capacity)
    fillRatio: function (ud) {
        if (!ud) return 0;
        var cur, cap;
        if (ud.volumeUsed !== undefined) { cur = ud.volumeUsed || 0; cap = ud.volume || ud.capacity || 1; }
        else if (ud.fill !== undefined) { cur = ud.fill || 0; cap = ud.capacity || ud.volume || 1; }
        else if (ud.type === 'glue_can' || ud.type === 'primer_can') { cur = ud.volume || 0; cap = ud.capacity || 5; }
        else return 0;
        if (!(cap > 0)) return 0;
        if (cur <= 0) return 0;
        return Math.max(0, Math.min(1, cur / cap));
    },
    // 3.2: ЦМ тары смещается вниз по заполнению — полная устойчивее пустой
    updateComOffset: function (o) {
        var ud = o && o.userData;
        if (!ud) return;
        var fill = this.fillRatio(ud);
        if (fill <= 0) { ud.comOffset = null; }
        else {
            var h = (this.geoms[ud.type] && this.geoms[ud.type].topY) || 0.3;
            ud.comOffset = ud.comOffset || new THREE.Vector3();
            ud.comOffset.y = -(h * 0.25) * fill;
        }
        ud._comFill = fill;
    },
    getCOM: function (o) {
        var ud = o.userData;
        var distribution = window.BucketWaterDistribution;
        var properties = window.ContentMassProperties;
        var film = ud && ud._waterFilmLitres || 0;
        var litres = ud && ud.volumeUsed === undefined ? 0 : (ud && ud.volumeUsed);
        if (ud && ud.type === 'bucket' && !ud.cut &&
            distribution && properties &&
            Number.isFinite(litres) && litres >= 0 &&
            (litres === 0 || ud.content === 'water')) {
            var capacity = ud.volume || 10;
            if (litres > capacity) throw new Error('Bucket overcapacity');
            o.updateWorldMatrix(true, false);
            var e = o.matrixWorld.elements;
            var length = Math.hypot(e[1], e[5], e[9]);
            if (!(length > 0)) throw new Error('Invalid bucket transform');
            var nx = e[1] / length, ny = e[5] / length, nz = e[9] / length;
            var config = this.BUCKET_WATER_MASS;
            var key = [litres, film, capacity, nx, ny, nz,
                config.dryKg, config.waterKgPerLitre].join('|');
            var cache = ud._bucketWaterCOM;
            if (!cache || cache.key !== key) {
                // Explicit approximation: dry shell COM at local origin.
                var parts = [{massKg: config.dryKg,
                    centroid: {x: 0, y: 0, z: 0}}];
                if (film > 0) {
                    // Approximation: coating centroid at shell origin.
                    parts.push({massKg: film * config.waterKgPerLitre,
                        centroid: {x: 0, y: 0, z: 0}});
                }
                if (litres > 0) {
                    var water = distribution.solve(litres, capacity, nx, ny, nz);
                    parts.push({massKg: litres * config.waterKgPerLitre,
                        centroid: water.centroid});
                }
                cache = ud._bucketWaterCOM = {
                    key: key, result: properties.combine(parts),
                    water: litres > 0 ? water : null
                };
            }
            var local = cache.result.centroid;
            return this._puCom.set(local.x, local.y, local.z)
                .applyMatrix4(o.matrixWorld);
        }
        // 3.2: пересчёт только при изменении объёма (не каждый кадр)
        if (ud && this.fillRatio(ud) !== ud._comFill) this.updateComOffset(o);
        var box = this._puBox.setFromObject(o);
        var c = box.getCenter(this._puCom);
        if (ud && ud.comOffset) {
            this._puComOffset = this._puComOffset || new THREE.Vector3();
            this._puComOffset.copy(ud.comOffset).applyQuaternion(o.quaternion);
            c.add(this._puComOffset);
        }
        return c;
    },
    getFootPoints: function (o, supportY) {
        var body = null, bestVol = 0;
        var sz = this._puGsz;
        o.traverse(function (n) {
            if (!n.isMesh || !n.geometry || !n.geometry.attributes || !n.geometry.attributes.position) return;
            if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
            n.geometry.boundingBox.getSize(sz);
            var vol = sz.x * sz.y * sz.z;
            if (vol > bestVol) { bestVol = vol; body = n; }
        });
        if (!body) return [];
        var g = body.geometry;
        var pos = g.attributes.position;
        var idx = g.index;
        var total = idx ? idx.count : pos.count;
        var step = total > 4000 ? Math.ceil(total / 4000) : 1;
        var mw = body.matrixWorld;
        var a = this._puGa;
        var minY = Infinity, lowX = 0, lowZ = 0, k;
        for (k = 0; k < total; k += step) {
            a.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(mw);
            if (a.y < minY) { minY = a.y; lowX = a.x; lowZ = a.z; }
        }
        var band = supportY + 0.05;
        if (minY > band) {
            var fv = o.userData.velocity;
            var calm = !fv || (fv.x * fv.x + fv.y * fv.y + fv.z * fv.z) < 0.01;
            var probed = false;
            if (calm) {
                var s2 = this.findSupport(lowX, lowZ, minY + 0.5, o, 0.6);
                if (Math.abs(s2.y - minY) < 0.09) { band = minY + 0.05; probed = true; }
            }
            if (!probed) return [];
        }
        if (minY > band) return [];
        var pts = [];
        for (k = 0; k < total; k += step) {
            a.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(mw);
            if (a.y <= band) pts.push({ x: a.x, z: a.z, y: a.y });
        }
        return pts;
    },
    convexHull2D: function (pts) {
        if (pts.length < 3) return pts.slice();
        var s = pts.slice().sort(function (a, b) { return a.x - b.x || a.z - b.z; });
        var cr = function (o, a, b) { return (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x); };
        var lo = [], hi = [], i;
        for (i = 0; i < s.length; i++) {
            while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], s[i]) <= 0) lo.pop();
            lo.push(s[i]);
        }
        for (i = s.length - 1; i >= 0; i--) {
            while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], s[i]) <= 0) hi.pop();
            hi.push(s[i]);
        }
        lo.pop(); hi.pop();
        return lo.concat(hi);
    },
    pointInHull: function (px, pz, hull) {
        var i, j, cross, len;
        if (hull.length < 3) {
            var d = Infinity;
            if (hull.length === 2) {
                var ax = hull[0].x, az = hull[0].z, bx = hull[1].x, bz = hull[1].z;
                var abx = bx - ax, abz = bz - az;
                var t = ((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz || 1);
                t = Math.max(0, Math.min(1, t));
                d = Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
            } else if (hull.length === 1) {
                d = Math.hypot(px - hull[0].x, pz - hull[0].z);
            }
            return d <= 0.05;
        }
        for (i = 0, j = hull.length - 1; i < hull.length; j = i++) {
            var p1 = hull[j], p2 = hull[i];
            cross = (p2.x - p1.x) * (pz - p1.z) - (p2.z - p1.z) * (px - p1.x);
            len = Math.sqrt((p2.x - p1.x) * (p2.x - p1.x) + (p2.z - p1.z) * (p2.z - p1.z)) || 1;
            if (cross / len < -0.03) return false;
        }
        return true;
    },
    nearestHullPoint: function (px, pz, hull) {
        // 3.4: ближайшая точка на ГРАНИЦЕ пятна (проекция на ребро), а не только вершина
        var best = { x: hull[0].x, z: hull[0].z, y: hull[0].y || 0 }, bd = Infinity;
        var n = hull.length;
        if (n < 2) return best;
        for (var i = 0; i < n; i++) {
            var a = hull[i], b = hull[(i + 1) % n];
            var abx = b.x - a.x, abz = b.z - a.z;
            var len2 = abx * abx + abz * abz;
            var t = len2 > 1e-12 ? ((px - a.x) * abx + (pz - a.z) * abz) / len2 : 0;
            t = t < 0 ? 0 : (t > 1 ? 1 : t);
            var qx = a.x + abx * t, qz = a.z + abz * t;
            var d = (qx - px) * (qx - px) + (qz - pz) * (qz - pz);
            if (d < bd) { bd = d; best = { x: qx, z: qz, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * t }; }
        }
        return best;
    },
    // 3.1: полигон против полуплоскости n·pt >= c
    clipHalfPlane: function (poly, nx, nz, c) {
        var out = [];
        var n = poly.length;
        for (var i = 0; i < n; i++) {
            var a = poly[i], b = poly[(i + 1) % n];
            var da = nx * a.x + nz * a.z - c;
            var db = nx * b.x + nz * b.z - c;
            if (da >= 0) out.push({ x: a.x, z: a.z, y: a.y || 0 });
            if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
                var t = da / (da - db);
                out.push({
                    x: a.x + (b.x - a.x) * t,
                    z: a.z + (b.z - a.z) * t,
                    y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * t
                });
            }
        }
        return out;
    },
    // 3.1: обрезка контура предмета AABB опоры по 4 полуплоскостям (Сазерленд–Ходгман)
    clipHullToBox: function (poly, minX, maxX, minZ, maxZ) {
        var p = this.clipHalfPlane(poly, 1, 0, minX);
        if (p.length < 3) return p;
        p = this.clipHalfPlane(p, -1, 0, -maxX);
        if (p.length < 3) return p;
        p = this.clipHalfPlane(p, 0, 1, minZ);
        if (p.length < 3) return p;
        return this.clipHalfPlane(p, 0, -1, -maxZ);
    },
    hullArea2D: function (poly) {
        var n = poly.length;
        if (n < 3) return 0;
        var a = 0;
        for (var i = 0; i < n; i++) {
            var p1 = poly[i], p2 = poly[(i + 1) % n];
            a += p1.x * p2.z - p2.x * p1.z;
        }
        return Math.abs(a) / 2;
    },
    // 3.4: знаковое расстояние от точки до границы пятна (>0 внутри, <0 вне)
    hullEdgeDist: function (px, pz, poly) {
        var n = poly.length;
        if (n < 3) return -1;
        var worst = Infinity;
        for (var i = 0; i < n; i++) {
            var p1 = poly[i], p2 = poly[(i + 1) % n];
            var ex = p2.x - p1.x, ez = p2.z - p1.z;
            var len = Math.sqrt(ex * ex + ez * ez) || 1;
            var d = (ex * (pz - p1.z) - ez * (px - p1.x)) / len;
            if (d < worst) worst = d;
        }
        return worst;
    },
    // 3.1: реальное пятно соприкосновения — контур предмета, обрезанный по опоре
    // 4.1: ЕДИНАЯ модель опоры. margin >= 0 <=> предмет устойчив.
    // Один и тот же расчёт в динамике (applyTipping) и в статике (тест K).
    // patch.length >= 3: запас ЦМ до края пятна (зазор 0.02).
    // patch.length == 2 (ребро): КРАЕВАЯ модель — ось = ребро,
    //   устойчив если проекция ЦМ внутри сегмента с запасом >= 0.02 И поперёк <= 0.02.
    supportMargin: function (cm, patch) {
        var n = patch.length;
        if (n >= 3) return this.hullEdgeDist(cm.x, cm.z, patch) - 0.02;
        if (n === 2) {
            var a = patch[0], b = patch[1];
            var ex = b.x - a.x, ez = b.z - a.z;
            var L = Math.sqrt(ex * ex + ez * ez) || 1e-6;
            var ux = ex / L, uz = ez / L;
            var vx = cm.x - a.x, vz = cm.z - a.z;
            var t = vx * ux + vz * uz;            // вдоль ребра
            var dperp = vx * uz - vz * ux;        // поперёк ребра (знак не важен)
            var along = Math.min(t, L - t);       // запас до ближайшего конца
            return Math.min(along - 0.02, 0.02 - Math.abs(dperp));
        }
        return -1;
    },
    getContactPatch: function (o, supportY, sup) {
        var pts = this.getFootPoints(o, supportY);
        if (!pts.length) return [];
        var hull = this.convexHull2D(pts);
        // опора — пол: пятно = весь контур предмета
        if (!sup || sup.isFloor || !sup.hitObject) return hull;
        var owner = this.ownerItem(sup.hitObject);
        if (!owner || owner === o) return hull;
        var oud = owner.userData;
        var ab = (oud && oud._sleep && oud._sleep.asleep && oud._aabb)
            ? oud._aabb : this._puTipBoxSup.setFromObject(owner);
        return this.clipHullToBox(hull, ab.min.x, ab.max.x, ab.min.z, ab.max.z);
    },
    applyTipping: function () {
        var now = performance.now();
        var dt = Math.min(0.05, (now - (this._tipTime || now)) / 1000);
        this._tipTime = now;
        var halfW = window.GameData.world.roomWidth / 2;
        var halfD = window.GameData.world.roomDepth / 2;
        var list = this.interactableObjects;
        for (var i = 0; i < list.length; i++) {
            var o = list[i];
            if (!o || !o.userData) continue;
            var ud = o.userData;
            // 3.3: спящему страж не нужен — он и так не двигается
            if (ud._sleep && ud._sleep.asleep) continue;
            var tip = ud._tip;
            if (tip) {
                if (ud.isGhost || ud.isCarried || ud.isHeld) { ud._tip = null; continue; }
                // 3.4: поворот по дуге вокруг ребра, ось строго горизонтальна
                var k = Math.min(1, (now - tip.t0) / tip.dur);
                this._puTipA.set(tip.ax, 0, tip.az);
                this._puTipB.setFromAxisAngle(this._puTipA, tip.phi * k);
                o.quaternion.copy(tip.q0).premultiply(this._puTipB);
                this._puTipA.set(tip.p0x - tip.px, tip.p0y - tip.py, tip.p0z - tip.pz).applyQuaternion(this._puTipB);
                o.position.set(tip.px + this._puTipA.x, tip.py + this._puTipA.y, tip.pz + this._puTipA.z);
                if (k >= 1) {
                    ud._tip = null;
                    ud._tipCool = now + 800;
                    // 3.3: поза после падения становится эталоном стража
                    if (ud._watchQ) ud._watchQ.copy(o.quaternion); else ud._watchQ = o.quaternion.clone();
                    ud._watchT = now;
                    o.updateMatrixWorld();
                    if (ud.velocity) ud.velocity.set(0, 0, 0);
                    this.wakeItem(o);
                }
                continue;
            }
            if ((ud._tipCool || 0) > now) continue;
            if (ud.isGhost || ud.isCarried || ud.isHeld) continue;
            var st = ud.type;
            // 3.3: страж ориентации — только бодрствующий предмет БЕЗ активного _tip
            if (st === 'wallpaper_roll' || st === 'wallpaper' || st === 'exit' || st === 'sink' || st === 'tool' || st === 'tap_valve' || st === 'surface' || st === 'spill') {
                if (ud.upright) continue;
                if (ud.isCarried || ud.isHeld) {
                    ud._watchQ = o.quaternion.clone();
                    ud._watchT = now;
                } else {
                    if (!ud._watchQ) ud._watchQ = o.quaternion.clone();
                    var wt = ud._watchT || 0;
                    if (now - wt > 500) {
                        var wq = ud._watchQ;
                        if (Math.abs(o.quaternion.x - wq.x) > 1e-4 || Math.abs(o.quaternion.y - wq.y) > 1e-4 ||
                            Math.abs(o.quaternion.z - wq.z) > 1e-4 || Math.abs(o.quaternion.w - wq.w) > 1e-4) {
                            o.quaternion.copy(wq);
                            o.updateMatrixWorld();
                        }
                    }
                }
                continue;
            }
            o.updateMatrixWorld();
            var box = this._puTipBox.setFromObject(o);
            var vel = ud.velocity;
            var calm2 = !vel || (vel.x * vel.x + vel.y * vel.y + vel.z * vel.z) < 0.01;
            if (calm2) {
                var below = this.findSupport(o.position.x, o.position.z, box.min.y + 0.01, o, 2.5);
                var gap = box.min.y - below.y;
                if (gap > 0.06) {
                    o.position.y -= Math.min(2.5 * dt, gap);
                    o.updateMatrixWorld();
                    continue;
                }
            }
            // 3.1: пятно контакта = контур предмета, обрезанный AABB опоры
            var sup = this.findSupport(o.position.x, o.position.z, box.max.y, o, 2.0, box.min.y + 0.02);
            var supportY = sup.y;
            var patch = this.getContactPatch(o, supportY, sup);
            // No contact means no pivot: leave translation to gravity.
            if (!patch.length) continue;
            var cm = this.getCOM(o);
            var area = this.hullArea2D(patch);
            // 3.1: пятно вырождено (< 3 точек или < 0.002 м²) — предмет не удержится
            var degenerate = patch.length < 3 || area < 0.002;
            // 4.1: единый margin (краевая модель для ребра, запас пятна для полигона)
            var margin = this.supportMargin(cm, patch);
            // 3.4: ЦМ внутри пятна с запасом — устойчив
            if (margin >= 0) continue;
            // ЦМ всё ещё над невырожденным пятном — не падаем
            if (!degenerate && this.hullEdgeDist(cm.x, cm.z, patch) > 0) continue;
            var np = patch.length === 2 ? this.nearestHullPoint(cm.x, cm.z, patch)
                : (degenerate ? { x: cm.x, z: cm.z, y: supportY } : this.nearestHullPoint(cm.x, cm.z, patch));
            var dx = cm.x - np.x, dz = cm.z - np.z;
            var dl = Math.sqrt(dx * dx + dz * dz);
            var effUp = this.getEffectiveUp(o).up;
            if (dl < 0.02) {
                dx = effUp.x; dz = effUp.z;
                dl = Math.sqrt(dx * dx + dz * dz);
            }
            if (dl < 1e-4) { dx = 1; dz = 0; dl = 1; }
            dx /= dl; dz /= dl;
            // 3.4: стена держит прислонённое
            var leanWall = (dx > 0.3 && box.max.x > halfW - 0.02) || (dx < -0.3 && box.min.x < -halfW + 0.02) || (dz > 0.3 && box.max.z > halfD - 0.02) || (dz < -0.3 && box.min.z < -halfD + 0.02);
            if (leanWall) continue;
            var w = this.getMass(o);
            var uA = effUp.x * dx + effUp.z * dz;
            var phi = Math.atan2(effUp.y, uA);
            // Elevated overhang: allow the next face to tip.
            // Limited fallback within the existing animated tipping model.
            if (phi < 0.05 && !sup.isFloor && sup.hitObject &&
                patch.length >= 3 &&
                this.hullEdgeDist(cm.x, cm.z, patch) < -0.005) {
                phi = Math.PI / 2;
            }
            if (phi < 0.05 || phi > Math.PI - 0.05) continue;
            // 3.4: ось вращения строго горизонтальна: (dz, 0, -dx) — компоненты Y нет
            var ax = dz, az = -dx;
            this._puTipB.setFromAxisAngle(this._puTipA.set(ax, 0, az), phi);
            this._puTipPiv.set(np.x, (np.y !== undefined ? np.y : supportY), np.z);
            this._puTipA.set(o.position.x - this._puTipPiv.x, o.position.y - this._puTipPiv.y, o.position.z - this._puTipPiv.z)
                .applyQuaternion(this._puTipB);
            ud._tip = {
                q0: o.quaternion.clone(), phi: phi, ax: ax, az: az,
                px: this._puTipPiv.x, py: this._puTipPiv.y, pz: this._puTipPiv.z,
                p0x: o.position.x, p0y: o.position.y, p0z: o.position.z,
                t0: now, dur: 350 + Math.min(250, w * 12)
            };
            // журнал осей падения (аллоцируется только при старте падения, не в покое)
            if (!ud._tipAxes) ud._tipAxes = [];
            if (ud._tipAxes.length < 12) ud._tipAxes.push({ x: ax, y: 0, z: az });
            if (vel) vel.set(0, 0, 0);
        }
    },
    getGeom: function (type) { return this.geoms[type] || { radius: 0.2, topY: 0.3 }; },
    isPhysicalType: function (type) { return this.physicalTypes.indexOf(type) !== -1; },
    isStackableType: function (type) { return this.stackableTypes.indexOf(type) !== -1; },
    clampToRoom: function (o) {
        var W = window.GameData.world.roomWidth, D = window.GameData.world.roomDepth;
        var r = (o.userData && o.userData.type) ? this.getGeom(o.userData.type).radius : 0.2;
        var m = Math.max(0.27, r + 0.01);
        var hw = W / 2 - m, hd = D / 2 - m;
        o.position.x = Math.max(-hw, Math.min(hw, o.position.x));
        o.position.z = Math.max(-hd, Math.min(hd, o.position.z));
    },
    updateDynamicColliders: function () {
        var list = this.interactableObjects;
        for (var f = 0; f < this.furnitureColliders.length; f++) {
            var fc = this.furnitureColliders[f];
            if (!fc.dyn) continue;
            fc.r = 0;
            for (var i = 0; i < list.length; i++) {
                var m = list[i];
                if (!m.userData || m.userData.type !== fc.dyn) continue;
                if (m.userData.isCarried || m.userData.isHeld) continue;
                this.clampToRoom(m);
                fc.x = m.position.x; fc.z = m.position.z;
                fc.r = this.getGeom(fc.dyn).radius;
                break;
            }
        }
    },
    isFloorBody: function (o) {
        if (!o || !o.userData) return false;
        var ud = o.userData;
        if (ud.isHeld || ud.isCarried || ud.isDebris || ud.isGhost) return false;
        if (!this.isPhysicalType(ud.type)) return false;
        return o.position.y <= (ud.restY || 0) + 0.02;
    },
    resolveCollisionsXZ: function () {
        var list = this.interactableObjects;
        var stack = [];
        for (var s = 0; s < list.length; s++) {
            var so = list[s];
            if (so && so.userData && this.isStackableType(so.userData.type) && !this.isPhysicalType(so.userData.type) && !so.userData.isCarried && !so.userData.isHeld) stack.push(so);
        }
        for (var i = 0; i < list.length; i++) {
            var a = list[i];
            var aMoves = this.isFloorBody(a);
            if (!aMoves && stack.indexOf(a) === -1) continue;
            for (var j = i + 1; j < list.length; j++) {
                var b = list[j];
                var bMoves = this.isFloorBody(b);
                if (!bMoves && stack.indexOf(b) === -1) continue;
                if (!aMoves && !bMoves) continue;
                var ra = this.getGeom(a.userData.type).radius;
                var rb = this.getGeom(b.userData.type).radius;
                var dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
                var rr = ra + rb, d2 = dx * dx + dz * dz;
                if (d2 >= rr * rr || d2 < 1e-6) continue;
                var d = Math.sqrt(d2);
                var nx = dx / d, nz = dz / d;
                if (aMoves && bMoves) {
                    var push = (rr - d) / 2 + 0.002;
                    a.position.x -= nx * push; a.position.z -= nz * push;
                    b.position.x += nx * push; b.position.z += nz * push;
                } else {
                    var push2 = rr - d + 0.002;
                    if (aMoves) { a.position.x -= nx * push2; a.position.z -= nz * push2; }
                    else { b.position.x += nx * push2; b.position.z += nz * push2; }
                }
                this.clampToRoom(a); this.clampToRoom(b);
            }
        }
    },
    resolveFurnitureXZ: function () {
        this.updateDynamicColliders();
        var list = this.interactableObjects;
        for (var i = 0; i < list.length; i++) {
            var o = list[i];
            if (!this.isFloorBody(o)) continue;
            var r = this.getGeom(o.userData.type).radius;
            for (var f = 0; f < this.furnitureColliders.length; f++) {
                var fc = this.furnitureColliders[f];
                var dx = o.position.x - fc.x, dz = o.position.z - fc.z;
                var rr = r + fc.r, d2 = dx * dx + dz * dz;
                if (d2 >= rr * rr || d2 < 1e-6) continue;
                var d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
                o.position.x = fc.x + nx * (rr + 0.002);
                o.position.z = fc.z + nz * (rr + 0.002);
                this.clampToRoom(o);
            }
        }
    },
    resolveHit: function (obj) {
        var node = obj;
        while (node) {
            if (node.userData && node.userData.interactive) return node;
            node = node.parent;
        }
        return null;
    },
    findCarriedMesh: function (side) {
        var data = window.GameData;
        var name = data[side + 'Hand'];
        var found = null;
        this.scene.traverse(function (node) {
            if (found || !node.userData || !node.userData.isCarried) return;
            if (node.userData.carriedSide === side && node.userData.type === name) found = node;
        });
        return found;
    },
    startGhost: function (side, target) {
        if (this.ghost.active) return;
        var mesh = this.findCarriedMesh(side);
        if (!mesh) return;
        var isRoll = mesh.userData.type === 'wallpaper_roll';
        var geo = isRoll ? new THREE.CylinderGeometry(0.15, 0.15, 0.8, 12) : new THREE.BoxGeometry(0.3, 0.4, 0.3);
        this.ghost = {
            active: true, side: side, angle: 0, valid: false, upright: false,
            mesh: new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x00ff88, transparent: true, opacity: 0.4, depthWrite: false })),
            pos: new THREE.Vector3()
        };
        this.ghost.mesh.userData = { isGhost: true };
        if (isRoll) this.ghost.mesh.rotation.z = Math.PI / 2;
        this.ghost.mesh.visible = false;
        this.scene.add(this.ghost.mesh);
    },
    updateGhost: function () {
        var g = this.ghost;
        if (!g.active || !g.mesh) return;
        var carried = this.findCarriedMesh(g.side);
        if (!carried) { this.cancelGhost(); return; }
        if (!this.ghostRay) this.ghostRay = new THREE.Raycaster();
        this.ghostRay.setFromCamera(new THREE.Vector2(0, 0), this.camera);
        this.ghostRay.far = 2.8;
        var hits = this.ghostRay.intersectObjects(this.interactableObjects, false);
        var target = null;
        for (var i = 0; i < hits.length; i++) {
            var o = this.resolveHit(hits[i].object);
            if (o && o.userData && this.isStackableType(o.userData.type) && o !== carried) { target = o; break; }
        }
        if (!target) { g.mesh.visible = false; return; }
        g.mesh.visible = true;
        var isRollG = carried.userData.type === 'wallpaper_roll';
        if (isRollG) {
            if (g.upright) g.mesh.rotation.set(0, g.angle, 0);
            else g.mesh.rotation.set(0, g.angle, Math.PI / 2);
        }
        var rUnder = this.getGeom(target.userData.type).radius;
        var rOver = this.getGeom(carried.userData.type).radius;
        var dist = Math.max(0, rUnder - rOver);
        var px = target.position.x + Math.cos(g.angle) * dist;
        var pz = target.position.z + Math.sin(g.angle) * dist;
        var W = window.GameData.world.roomWidth, D = window.GameData.world.roomDepth;
        px = Math.max(-W / 2 + 0.3, Math.min(W / 2 - 0.3, px));
        pz = Math.max(-D / 2 + 0.3, Math.min(D / 2 - 0.3, pz));
        var support = this.findSupport(px, pz, this.camera.position.y + 0.3, carried, 2.5);
        var restG = (g.upright && isRollG) ? 0.4 : (carried.userData.restY || 0.05);
        g.pos.set(px, support.y + restG, pz);
        g.mesh.position.copy(g.pos);
        var valid = true;
        var list = this.interactableObjects;
        for (var k = 0; k < list.length && valid; k++) {
            var o2 = list[k];
            if (o2 === carried || o2 === target) continue;
            if (!this.isFloorBody(o2)) continue;
            var dx2 = o2.position.x - px, dz2 = o2.position.z - pz;
            var rr2 = rOver + this.getGeom(o2.userData.type).radius;
            if (dx2 * dx2 + dz2 * dz2 < rr2 * rr2) valid = false;
        }
        for (var f = 0; f < this.furnitureColliders.length && valid; f++) {
            var fc = this.furnitureColliders[f];
            var fx = fc.x - px, fz = fc.z - pz;
            var fr = rOver + fc.r;
            if (fx * fx + fz * fz < fr * fr) valid = false;
        }
        g.valid = valid;
        g.mesh.material.color.setHex(valid ? 0x00ff88 : 0xff3344);
    },
    commitGhost: function () {
        var g = this.ghost;
        if (!g.active) return;
        var carried = this.findCarriedMesh(g.side);
        if (!carried) { this.cancelGhost(); return; }
        if (!g.valid || !g.mesh.visible) {
            window.GameLogic.showHintText("Не помещается — покрути колесо мыши");
            this.cancelGhost();
            return;
        }
        if (carried.userData.type === 'wallpaper_roll') {
            carried.userData.upright = !!g.upright;
            carried.userData.yaw = g.angle;
            carried.userData.tilt = 0;
            delete carried.userData.topple;
            if (carried.userData.velocity) carried.userData.velocity.set(0, 0, 0);
            carried.rotation.set(0, g.angle, g.upright ? 0 : Math.PI / 2);
        }
        window.GameLogic.placeMaterialAt(carried, g.pos.x, g.pos.y, g.pos.z);
        this.cancelGhost();
    },
    cancelGhost: function () {
        var g = this.ghost;
        if (g && g.mesh) { this.scene.remove(g.mesh); g.mesh = null; }
        this.ghost = { active: false, side: null, mesh: null, angle: 0, valid: false, pos: null };
    },
    toggleGhostUpright: function () {
        if (!this.ghost.active) return;
        var carried = this.findCarriedMesh(this.ghost.side);
        if (!carried || carried.userData.type !== 'wallpaper_roll') {
            window.GameLogic.showHintText('На торец ставится только рулон');
            return;
        }
        this.ghost.upright = !this.ghost.upright;
        window.GameLogic.showHintText(this.ghost.upright ? 'Поставить: стоя' : 'Поставить: лёжа');
    },
    toggleRollOrientation: function (target) {
        var roll = target || null;
        if (!roll) {
            var ray = this.ghostRay || (this.ghostRay = new THREE.Raycaster());
            ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
            ray.far = 3.0;
            var hits = ray.intersectObjects(this.interactableObjects, false);
            for (var i = 0; i < hits.length; i++) {
                var o = this.resolveHit(hits[i].object);
                if (o && o.userData && o.userData.type === 'wallpaper_roll' && !o.userData.isCarried) { roll = o; break; }
            }
            if (!roll) { window.GameLogic.showHintText('Наведись на рулон обоев и нажми F'); return; }
        }
        var ud = roll.userData;
        var sup = this.findSupport(roll.position.x, roll.position.z, roll.position.y + 1.2, roll).y;
        if (ud.upright) {
            ud.upright = false;
            if ((ud.type === 'glue_can' || ud.type === 'primer_can') && ud.open && (ud.volume || 0) > 0 && Math.random() < 0.4) { this.spillCanister(roll, ud); ud._justSpilled = true; }
            ud.tilt = 0; delete ud.topple;
            roll.rotation.set(0, ud.yaw || 0, Math.PI / 2);
            roll.position.y = sup + (ud.restY || 0.15);
            if (ud.velocity) ud.velocity.set(0, 0, 0);
            window.GameLogic.showHintText('Рулон: лёжа');
        } else {
            var axis3 = new THREE.Vector3(0, 1, 0).applyQuaternion(roll.quaternion);
            var dir = new THREE.Vector3(axis3.x, 0, axis3.z);
            if (dir.lengthSq() < 0.04) dir.set(1, 0, 0);
            if (ud.type === "wallpaper_piece" && ud.crumpled) { window.GameLogic.showHintText("Комок не переворачивается"); return; }
            if (ud.type === "wallpaper_piece") {
                if (ud.velocity) ud.velocity.set(0, 0, 0);
                ud.flipped = !ud.flipped;
                if (!ud.isCarried) roll.rotation.set(ud.flipped ? Math.PI / 2 : -Math.PI / 2, 0, 0);
                if (!ud.faceMat || !ud.backMat) { ud.faceMat = ud.faceMat || roll.material; ud.backMat = ud.backMat || new THREE.MeshLambertMaterial({ color: 0xbfb5a3, side: THREE.DoubleSide }); }
                if (ud.faceMat && ud.backMat) roll.material = ud.flipped ? ud.backMat : ud.faceMat;
                window.GameLogic.showHintText(ud.flipped ? "Кусок обоев: подложкой вверх — это сторона для клея" : "Кусок обоев: лицевой стороной вверх");
                return;
            }
            dir.normalize();
            ud.yaw = Math.atan2(dir.x, dir.z);
            ud.upright = true; ud.tilt = 0; delete ud.topple;
            roll.rotation.set(0, ud.yaw, 0);
            roll.position.y = sup + 0.4;
            if (ud.velocity) ud.velocity.set(0, 0, 0);
            window.GameLogic.showHintText('Рулон: стоя');
        }
    },
    rotateObjectY: function (obj, dir) {
        if (obj.userData.upright) { obj.userData.yaw = (obj.userData.yaw || 0) + dir * Math.PI / 12; return; }
        var q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dir * Math.PI / 12);
        obj.quaternion.premultiply(q);
    },
    toggleRestPose: function (obj) {
        if (!obj || !obj.userData) return;
        // 2.5: пробуждение при смене позы
        this.wakeItem(obj);
        var ud = obj.userData;
        if (ud.type === 'wallpaper_roll') {
            ud._watchQ = null; ud._watchT = performance.now();
            this.toggleRollOrientation(obj); return;
        }
        if (ud.type === 'bucket' || ud.type === 'glue_can' || ud.type === 'primer_can') {
            var sup = this.findSupport(obj.position.x, obj.position.z, obj.position.y + 1.2, obj).y;
            if (ud.velocity) ud.velocity.set(0, 0, 0);
            if (ud.upright) {
                if ((ud.type === 'glue_can' || ud.type === 'primer_can') && ud.open && (ud.volume || 0) > 0 && Math.random() < 0.4) { this.spillCanister(obj, ud); ud._justSpilled = true; }
                ud.upright = false; ud.tilt = 0;
                if (ud.type === 'bucket') { obj.rotation.set(0, 0, Math.PI / 2); obj.position.y = sup + 0.16; ud.restY = 0.16; window.GameLogic.showHintText('Ведро: на боку'); }
                else { obj.rotation.set(Math.PI / 2, 0, 0); obj.position.y = sup + 0.15; ud.restY = 0.15; window.GameLogic.showHintText(ud.name + ': на боку'); }
            } else {
                ud.upright = true; ud.tilt = 0;
                if (ud.type === 'bucket') { obj.rotation.set(0, 0, 0); obj.position.y = sup + 0.15; ud.restY = 0.15; window.GameLogic.showHintText('Ведро: стоит'); }
                else { obj.rotation.set(0, 0, 0); obj.position.y = sup; ud.restY = 0; window.GameLogic.showHintText(ud.name + ': на дне'); }
            }
            return;
        }
        window.GameLogic.showHintText('Этот предмет крутится колесом мыши');
    },
    tapeMeasure: { a: null, b: null, aWall: false, line: null, marks: [] },
    tapeHintText: function () {
        var tmPre = this.tapeMeasure;
        if (tmPre.a && !tmPre.b) {
            var hPre = this.tmCast();
            if (hPre && this.tmSegmentBlocked(tmPre.a, hPre.point)) return 'Рулетка: путь замера пересекает предмет — отодвините его или измените угол';
        }
        var tm = this.tapeMeasure;
        var hit = this.tmCast();
        if (tm.a && tm.b) return 'Замер: ' + tm.a.distanceTo(tm.b).toFixed(2) + ' м · ЛКМ — новый замер';
        if (tm.a && hit) return 'Рулетка: от точки А ' + tm.a.distanceTo(hit.point).toFixed(2) + ' м · ЛКМ — зафиксировать · ПКМ — сброс';
        return 'Рулетка: до цели ' + (hit ? hit.distance.toFixed(2) + ' м' : '—') + ' · ЛКМ — точка А · ПКМ — сброс';
    },
    tmCast: function () {
        if (!this.tmRay) { this.tmRay = new THREE.Raycaster(); this.tmRay.far = 6; }
        this.tmRay.setFromCamera(new THREE.Vector2(0, 0), this.camera);
        var hits = this.tmRay.intersectObjects(this.scene.children, true);
        for (var i = 0; i < hits.length; i++) {
            if (hits[i].distance < 0.15) continue;
            var skip = false;
            for (var n = hits[i].object; n; n = n.parent) {
                if (n === this.heldToolMeshes.left || n === this.heldToolMeshes.right) { skip = true; break; }
                if (n.userData && (n.userData.isHeld || n.userData.isCarried || n.userData.tmMark || n.userData.tmLine)) { skip = true; break; }
            }
            if (!skip) return hits[i];
        }
        return null;
    },
    tmSegmentBlocked: function (from, to) {
        var dir = new THREE.Vector3().subVectors(to, from);
        var dist = dir.length();
        if (dist < 0.05) return false;
        dir.normalize();
        if (!this.tmBlockRay) { this.tmBlockRay = new THREE.Raycaster(); this.tmBlockRay.params.Line = { threshold: 0 }; }
        this.tmBlockRay.set(from, dir);
        this.tmBlockRay.far = dist - 0.05;
        var hits = this.tmBlockRay.intersectObjects(this.interactableObjects, true);
        for (var i = 0; i < hits.length; i++) {
            var node = this.resolveHit(hits[i].object);
            if (!node || node === this.tapeMeasure.aObj) continue;
            var ud = node.userData;
            if (!ud) continue;
            if (ud.tmMark || ud.isHeld || ud.isCarried || ud.isGhost || ud.isDebris) continue;
            if (ud.type === 'wallpaper' || ud.type === 'wallpaper_piece') continue;
            return true;
        }
        return false;
    },
    addTapeMark: function (p, color) {
        var m = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: color }));
        m.position.copy(p);
        m.userData = { tmMark: true };
        this.scene.add(m);
        this.tapeMeasure.marks.push(m);
    },
    tapMeasureClick: function () {
        var hit = this.tmCast();
        if (!hit) { window.GameLogic.showHintText('Рулетка: наведись на поверхность'); return; }
        var tm = this.tapeMeasure;
        var p = hit.point.clone();
        if (!tm.a || tm.b) {
            this.clearTapeMeasure();
            tm.a = p; tm.aObj = this.resolveHit(hit.object);
            tm.aWall = !!(hit.object.userData && hit.object.userData.type === 'wallpaper');
            this.addTapeMark(p, 0xe74c3c);
        } else {
            if (this.tmSegmentBlocked(tm.a, p)) { window.GameLogic.showHintText('Рулетка: путь замера пересекает предмет — отодвините его или измените угол'); return; }
            tm.b = p;
            this.addTapeMark(p, 0x2ecc71);
            if (tm.line) { this.scene.remove(tm.line); tm.line.geometry.dispose(); }
            tm.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([tm.a, tm.b]), new THREE.LineBasicMaterial({ color: 0xf1c40f }));
            tm.line.userData = { tmLine: true };
            this.scene.add(tm.line);
            var d = tm.a.distanceTo(tm.b);
            var msg = 'Замер: ' + d.toFixed(2) + ' м';
            if (tm.aWall && hit.object.userData && hit.object.userData.type === 'wallpaper') msg += ' ≈ ' + Math.max(1, Math.ceil(d / 1.0)) + ' рул. (ширина 1 м)';
            window.GameLogic.showHintText(msg);
            if (window.GameData.addHistory) window.GameData.addHistory('Замер рулеткой: ' + d.toFixed(2) + ' м');
        }
    },
    updateTapeMeasure: function () {
        var data = window.GameData;
        if (!data.handWith || !data.handWith('tape_measure')) { this.clearTapeMeasure(); return; }
        var tm = this.tapeMeasure;
        if (!tm.a || tm.b) return;
        var hit = this.tmCast();
        if (!hit) return;
        if (tm.line) { this.scene.remove(tm.line); tm.line.geometry.dispose(); }
        tm.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([tm.a.clone(), hit.point.clone()]), new THREE.LineBasicMaterial({ color: this.tmSegmentBlocked(tm.a, hit.point) ? 0xe74c3c : 0xf1c40f }));
        tm.line.userData = { tmLine: true };
        this.scene.add(tm.line);
    },
    clearTapeMeasure: function () {
        var tm = this.tapeMeasure;
        if (tm.line) { this.scene.remove(tm.line); tm.line.geometry.dispose(); tm.line = null; }
        for (var i = 0; i < tm.marks.length; i++) this.scene.remove(tm.marks[i]);
        tm.marks = []; tm.a = null; tm.b = null; tm.aWall = false; tm.aObj = null;
    },
    rotateGhost: function (dir) {
        if (!this.ghost.active) return;
        this.ghost.angle += dir * 0.35;
    },
        // === B1: КРАН, СТРУЯ, КРЫШКИ КАНИСТР, ЛУЖИ ===
    initFluidFixtures: function () {
        var sink = null, i, o;
        for (i = 0; i < this.interactableObjects.length; i++) {
            o = this.interactableObjects[i];
            if (o.userData && o.userData.type === "sink") { sink = o; break; }
        }
        if (sink && !this.tapValve) {
            var valve = new THREE.Group();
            var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.07, 8),
                new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }));
            stem.position.y = 0.035; valve.add(stem);
            var lever = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.024),
                new THREE.MeshLambertMaterial({ color: 0xd93025 }));
            lever.position.y = 0.075; valve.add(lever);
            valve.position.set(0, 0.55, -0.15);
            valve.userData = { interactive: true, type: "tap_valve", name: "Кран", open: false, _lever: lever };
            sink.add(valve);
            this.interactableObjects.push(valve);
            this.tapValve = valve;
            var stream = new THREE.Mesh(
                new THREE.CylinderGeometry(0.013, 0.019, 0.34, 10, 1, true),
                new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
            stream.position.set(0, 0.35, 0.0);
            stream.visible = false;
            stream.userData = { isStream: true };
            sink.add(stream);
            this.tapStream = stream;
            this.sinkObj = sink;
        }
        for (i = 0; i < this.interactableObjects.length; i++) {
            o = this.interactableObjects[i];
            if (!o.userData) continue;
            var t = o.userData.type;
            if (t === "glue_can" || t === "primer_can") {
                if (o.userData.open === undefined) o.userData.open = false;
                if (!o.userData.toolName) o.userData.toolName = t;
                if (!o.userData._cap) {
                    var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10),
                        new THREE.MeshLambertMaterial({ color: t === "glue_can" ? 0xd4a017 : 0x2c5aa0 }));
                    cap.position.set(0.08, 0.43, 0);
                    o.add(cap);
                    o.userData._cap = cap;
                    o.userData._capHome = cap.position.clone();
                }
            }
            if (t === "tray" && !o.userData.toolName) o.userData.toolName = "tray";
        }
    },
    setTapOpen: function (open) {
        if (!this.tapValve) return;
        this.tapValve.userData.open = !!open;
        if (this.tapStream) this.tapStream.visible = !!open;
        var lever = this.tapValve.userData._lever;
        if (lever) lever.rotation.y = open ? Math.PI / 2 : 0;
        if (window.GameAudio) { window.GameAudio.setWater(open); window.GameAudio.click(); }
    },
    setCanisterOpen: function (can, open) {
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
    },
    makeSpill: function (x, z, type, radius) {
         var R = radius || 0.4, S = 128;
         var cv = document.createElement("canvas"); cv.width = S; cv.height = S;
         var cx = cv.getContext("2d");
         var colors = { glue: "#e0b93f", primer: "#f4f6f8", water: "#cfe6f2" };
         cx.fillStyle = colors[type] || "#cccccc";
         cx.beginPath();
         for (var a = 0; a <= 36; a++) {
             var ang = a / 36 * Math.PI * 2, rr = S * 0.40 * (0.72 + Math.random() * 0.34);
             var px = S / 2 + Math.cos(ang) * rr, py = S / 2 + Math.sin(ang) * rr;
             if (a === 0) cx.moveTo(px, py); else cx.lineTo(px, py);
         }
         cx.closePath(); cx.fill();
         var decal = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2),
             new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.82, depthWrite: false }));
         decal.rotation.x = -Math.PI / 2;
         decal.position.set(x, 0.0003, z);
         decal.userData = { interactive: true, type: "spill", spillLiquid: type,
             name: type === "water" ? "Лужа воды" : (type === "glue" ? "Лужа клея" : "Лужа грунтовки"),
             bornAt: Date.now(), _wipe: 0, _volume: 0.35 };
         this.scene.add(decal);
         this.interactableObjects.push(decal);
         if (!this.spillDecals) this.spillDecals = [];
         this.spillDecals.push(decal);
         this.applySpillVolume(decal);
         return decal;
     },
     
     
    removeSpill: function (decal) {
        if (!decal) return;
        this.scene.remove(decal);
        var a = this.interactableObjects.indexOf(decal); if (a !== -1) this.interactableObjects.splice(a, 1);
        if (this.spillDecals) { var b = this.spillDecals.indexOf(decal); if (b !== -1) this.spillDecals.splice(b, 1); }
    },
    updateFluids: function (delta) {
         if (this.tapStream && this.tapStream.visible) {
             this._streamT = (this._streamT || 0) + delta;
             var s = 1 + Math.sin(this._streamT * 22) * 0.07;
             this.tapStream.scale.set(s, 1, s);
             this.tapStream.material.opacity = 0.45 + Math.sin(this._streamT * 17) * 0.12;
             this._tapAcc = (this._tapAcc || 0) + delta;
             if (this._tapAcc > 1.6 && this.sinkObj) {
                 this._tapAcc = 0;
                 this.growSpill(this.sinkObj.position.x - 0.35, this.sinkObj.position.z + 0.1, "water", 0.02);
             }
         }
         if (!this.spillDecals || !this.spillDecals.length) return;
         for (var i = this.spillDecals.length - 1; i >= 0; i--) {
             var d = this.spillDecals[i];
             if (!d.userData) continue;
             var rate = d.userData.spillLiquid === "water" ? 0.013 : (d.userData.spillLiquid === "primer" ? 0.009 : 0.005);
             d.userData._volume = Math.max(0, (d.userData._volume || 0) - rate * delta * (1 + d.scale.x * 0.5));
             if (d.userData._volume <= 0.004) { this.removeSpill(d); continue; }
             this.applySpillVolume(d);
         }
     },
     
        // === C1: РУЧНЫЕ ПРОХОДЫ — покрытие растёт только от движения ===
    STROKE_N: 32,
    _spinAxis: new THREE.Vector3(0, 1, 0),
    strokeGrid: function (strip, kind) {
        var ud = strip.userData;
        if (!ud._grids) ud._grids = {};
        if (!ud._grids[kind]) ud._grids[kind] = new Uint8Array(this.STROKE_N * this.STROKE_N);
        return ud._grids[kind];
    },
    alphaGrid: function (strip) {
        var ud = strip.userData, N = this.STROKE_N, i;
        if (ud._alphaGrid && !ud._alphaDirty) return ud._alphaGrid;
        var arr = new Uint8Array(N * N);
        var map = strip.material && strip.material.map;
        if (map && map.image && map.image.width) {
            try {
                var c = map.image, ctx = c.getContext("2d");
                var img = ctx.getImageData(0, 0, c.width, c.height).data;
                for (var gy = 0; gy < N; gy++) for (var gx = 0; gx < N; gx++) {
                    var px = Math.floor((gx + 0.5) / N * c.width);
                    var py = Math.floor((gy + 0.5) / N * c.height);
                    arr[gy * N + gx] = img[(py * c.width + px) * 4 + 3] > 100 ? 1 : 0;
                }
            } catch (e) { for (i = 0; i < arr.length; i++) arr[i] = 1; }
        } else { for (i = 0; i < arr.length; i++) arr[i] = 1; }
        ud._alphaGrid = arr; ud._alphaDirty = false;
        return arr;
    },
    strokeProgress: function (strip, kind) {
        if (!strip || !strip.userData) return 0;
        var g = this.strokeGrid(strip, kind), total = 0, done = 0, i;
        if (kind === "water") {
            var a = this.alphaGrid(strip);
            for (i = 0; i < g.length; i++) if (a[i]) { total++; if (g[i]) done++; }
            if (!total) return 1;
        } else {
            total = g.length;
            for (i = 0; i < g.length; i++) if (g[i]) done++;
        }
        return done / total;
    },
    strokeStamp: function (strip, uv, kind) {
         if (kind === "water") return this.wetStamp(strip, uv, 0.17).fresh;
         var map = strip.material && strip.material.map;
         if (!map || !map.image || !map.image.width) return 0;
         var c = map.image, ctx = c.getContext("2d");
         var W = c.width, H = c.height, N = this.STROKE_N;
         var rx = (kind === "tear" ? 0.070 : 0.085) * W;
         var ry = (kind === "tear" ? 0.040 : 0.050) * H;
         var px = uv.x * W, py = (1 - uv.y) * H;
         var colors = { primer: "rgba(206,206,206,0.96)", glue: "rgba(246,214,108,0.42)" };
         ctx.save();
         if (kind === "tear") { ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "#000"; }
         else { ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = colors[kind] || "#ffffff"; }
         ctx.beginPath();
         if (ctx.ellipse) ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
         else ctx.arc(px, py, Math.min(rx, ry), 0, Math.PI * 2);
         ctx.fill(); ctx.restore();
         map.needsUpdate = true;
         var grid = this.strokeGrid(strip, kind), alpha = this.alphaGrid(strip), fresh = 0;
         var gx0 = Math.max(0, Math.floor((px - rx) / W * N)), gx1 = Math.min(N - 1, Math.floor((px + rx) / W * N));
         var gy0 = Math.max(0, Math.floor((py - ry) / H * N)), gy1 = Math.min(N - 1, Math.floor((py + ry) / H * N));
         for (var gy = gy0; gy <= gy1; gy++) for (var gx = gx0; gx <= gx1; gx++) {
             var cx = (gx + 0.5) / N * W, cy = (gy + 0.5) / N * H;
             var dx = (cx - px) / rx, dy = (cy - py) / ry;
             if (dx * dx + dy * dy > 1) continue;
             var idx = gy * N + gx;
             if (kind === "tear" && !alpha[idx]) continue;
             if (!grid[idx]) { grid[idx] = 1; fresh++; }
         }
         if (kind === "tear") strip.userData._alphaDirty = true;
         return fresh;
     },
     
    strokeLine: function (strip, from, to, kind) {
        var dx = to.x - from.x, dy = to.y - from.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var steps = Math.min(28, Math.max(1, Math.ceil(dist / 0.030)));
        var fresh = 0;
        for (var i = 1; i <= steps; i++) {
            var t = i / steps;
            fresh += this.strokeStamp(strip, { x: from.x + dx * t, y: from.y + dy * t }, kind);
        }
        return { cells: fresh, dist: dist };
    },
    spinRoller: function (mesh, amount) {
        if (!mesh) return;
        var self = this;
        mesh.traverse(function (n) {
            if (n.isMesh && n.geometry && n.geometry.type === "CylinderGeometry" &&
                n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) n.rotateOnAxis(self._spinAxis, amount);
        });
    },
    wipeSpill: function (decal, uv, power) {
         var map = decal.material && decal.material.map;
         if (!map || !map.image) return 0;
         var c = map.image, ctx = c.getContext("2d");
         ctx.globalCompositeOperation = "destination-out";
         ctx.beginPath(); ctx.arc(uv.x * c.width, (1 - uv.y) * c.height, 15 * power, 0, Math.PI * 2); ctx.fill();
         ctx.globalCompositeOperation = "source-over";
         map.needsUpdate = true;
         decal.userData._volume = Math.max(0, (decal.userData._volume || 0) - 0.05 * power);
         decal.userData._wipe = Math.min(1, (decal.userData._wipe || 0) + power * 0.05);
         this.applySpillVolume(decal);
         return decal.userData._wipe;
     },
     
        // === D1: ОБРАТНАЯ СВЯЗЬ ПРОХОДА ===
    FX_N: 260,
    initStrokeFX: function () {
        if (this.fxPoints) return;
        var N = this.FX_N;
        var geo = new THREE.BufferGeometry();
        var pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
        for (var i = 0; i < N; i++) pos[i * 3 + 1] = -100;
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
        var mat = new THREE.PointsMaterial({ size: 0.038, vertexColors: true, transparent: true,
            opacity: 0.95, depthWrite: false, sizeAttenuation: true });
        this.fxPoints = new THREE.Points(geo, mat);
        this.fxPoints.frustumCulled = false;
        this.scene.add(this.fxPoints);
        this.fxPool = [];
        for (var k = 0; k < N; k++) this.fxPool.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 });
        this.fxCursor = 0;
        var ring = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.085, 28),
            new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
        ring.visible = false;
        ring.userData = { isFX: true };
        this.scene.add(ring);
        this.fxRing = ring;
        this._fxN = new THREE.Vector3();
        this._fxQ = new THREE.Quaternion();
        this._fxZ = new THREE.Vector3(0, 0, 1);
    },
    spawnStrokeFX: function (point, normal, kind, amount) {
        /* fx-bounds */ if (!point || !isFinite(point.x) || Math.abs(point.x) > 2.6 || Math.abs(point.z) > 2.1 || point.y < 0.02 || point.y > 2.9) return;
        this.initStrokeFX();
        var pal = { water: [0.80, 0.91, 0.97], primer: [0.96, 0.97, 0.98], glue: [0.90, 0.74, 0.28],
            tear: [0.55, 0.32, 0.72], wipe: [0.62, 0.78, 0.9] }[kind] || [1, 1, 1];
        var n = Math.max(1, Math.min(6, amount));
        var pos = this.fxPoints.geometry.attributes.position.array;
        var col = this.fxPoints.geometry.attributes.color.array;
        for (var i = 0; i < n; i++) {
            var idx = this.fxCursor; this.fxCursor = (this.fxCursor + 1) % this.FX_N;
            var p = this.fxPool[idx];
            p.max = p.life = kind === "tear" ? 1.1 : 0.55;
            p.vx = normal.x * 0.5 + (Math.random() - 0.5) * 0.7;
            p.vy = 0.4 + Math.random() * 0.7;
            p.vz = normal.z * 0.5 + (Math.random() - 0.5) * 0.7;
            p.r = pal[0]; p.g = pal[1]; p.b = pal[2];
            pos[idx * 3] = point.x + normal.x * 0.02;
            pos[idx * 3 + 1] = point.y;
            pos[idx * 3 + 2] = point.z + normal.z * 0.02;
            col[idx * 3] = p.r; col[idx * 3 + 1] = p.g; col[idx * 3 + 2] = p.b;
        }
        this.fxPoints.geometry.attributes.position.needsUpdate = true;
        this.fxPoints.geometry.attributes.color.needsUpdate = true;
    },
    setContactRing: function (point, normal, kind, moving) {
        this.initStrokeFX();
        if (!point) { this.fxRing.visible = false; return; }
        this.fxRing.visible = true;
        this.fxRing.position.copy(point).addScaledVector(normal, 0.006);
        this._fxQ.setFromUnitVectors(this._fxZ, normal);
        this.fxRing.quaternion.copy(this._fxQ);
        var t = performance.now() * 0.006;
        var s = moving ? 1 + Math.sin(t) * 0.12 : 0.8;
        this.fxRing.scale.set(s, s, s);
        this.fxRing.material.color.setHex(kind === "tear" ? 0xff5252 : (kind === "glue" ? 0xf5d76e : (kind === "primer" ? 0xdfe6ee : 0x4fc3f7)));
        this.fxRing.material.opacity = moving ? 0.9 : 0.4;
    },
    updateStrokeFX: function (delta) {
        if (!this.fxPoints) return;
        var pos = this.fxPoints.geometry.attributes.position.array;
        var col = this.fxPoints.geometry.attributes.color.array;
        var dirty = false;
        for (var i = 0; i < this.FX_N; i++) {
            var p = this.fxPool[i];
            if (p.life <= 0) continue;
            p.life -= delta;
            dirty = true;
            if (p.life <= 0) { pos[i * 3 + 1] = -100; continue; }
            p.vy -= 3.4 * delta;
            pos[i * 3] += p.vx * delta;
            pos[i * 3 + 1] += p.vy * delta;
            pos[i * 3 + 2] += p.vz * delta;
            if (pos[i * 3 + 1] < 0.012) { pos[i * 3 + 1] = 0.012; p.vy = 0; p.vx *= 0.7; p.vz *= 0.7; }
            if (Math.abs(pos[i * 3]) > 2.7 || Math.abs(pos[i * 3 + 2]) > 2.2 || pos[i * 3 + 1] > 3.1) { p.life = 0; pos[i * 3 + 1] = -100; }
            var f = Math.max(0, p.life / p.max);
            col[i * 3] = p.r * f; col[i * 3 + 1] = p.g * f; col[i * 3 + 2] = p.b * f;
        }
        if (dirty) {
            this.fxPoints.geometry.attributes.position.needsUpdate = true;
            this.fxPoints.geometry.attributes.color.needsUpdate = true;
        }
    },
    seedStartState: function () {
        if (this._seeded) return;
        this._seeded = true;
        this.initStrokeFX();
        for (var i = 0; i < this.interactableObjects.length; i++) {
            var o = this.interactableObjects[i];
            if (o.userData && o.userData.type === "bucket" && !(o.userData.volumeUsed > 0)) {
                o.userData.volumeUsed = 4; o.userData.content = "water";
            }
        }
    },
        // === E1: ВЛАЖНОСТЬ ПОВЕРХНОСТЕЙ — насыщение, стекание, высыхание ===
    WET_N: 48,
    wetRegistry: [],
    wetProps: [],
    WET_RATE: { paper: 0.021, concrete: 0.011, wood: 0.015, metal: 0.055, plastic: 0.05, fabric: 0.03, ceramic: 0.04, glass: 0.045 },
    wetMaterialOf: function (ud) {
        if (!ud) return "concrete";
        if (ud.type === "wallpaper" || ud.type === "wallpaper_piece" || ud.type === "wallpaper_roll") return "paper";
        if (ud.surfaceMaterial) return ud.surfaceMaterial;
        // Инструменты: материал по виду, иначе тряпка сохнет как металл
        if (ud.type === "tool") {
            if (ud.toolName === "rag") return "fabric";
            if (ud.toolName === "roller" || ud.toolName === "broom") return "wood";
            return "metal";
        }
        if (ud.type === "bucket" || ud.type === "sink" || ud.type === "knife") return "metal";
        if (ud.type === "glue_can" || ud.type === "primer_can" || ud.type === "tray") return "plastic";
        if (ud.type === "trashBag" || ud.type === "rag") return "fabric";
        return "concrete";
    },
    ensureWetLayer: function (obj) {
        var ud = obj.userData;
        if (ud._wetLayer) return ud._wetLayer;
        if (!obj.geometry || obj.geometry.type !== "PlaneGeometry") return null;
        var S = 256;
        var cv = document.createElement("canvas"); cv.width = S; cv.height = S;
        var tex = new THREE.CanvasTexture(cv);
        var layer = new THREE.Mesh(obj.geometry.clone(), new THREE.MeshBasicMaterial({
            map: tex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
        layer.position.copy(obj.position);
        layer.quaternion.copy(obj.quaternion);
        var n = new THREE.Vector3(0, 0, 1).applyQuaternion(obj.quaternion);
        layer.position.addScaledVector(n, 0.004);
        layer.userData = { isWetLayer: true };
        layer.visible = false;
        this.scene.add(layer);
        ud._wetLayer = layer; ud._wetCanvas = cv; ud._wetTex = tex;
        ud._wetGrid = new Float32Array(this.WET_N * this.WET_N);
        ud._wetMax = 0;
        this.wetRegistry.push(obj);
        return layer;
    },
    registerWetProp: function (obj) {
        var ud = obj.userData;
        if (ud._wetProp) return;
        ud._wetProp = true;
        ud.wetness = ud.wetness || 0;
        this.wetProps.push(obj);
    },
    tintWetProp: function (obj, wet) {
        var f = 1 - Math.min(0.34, wet * 0.34);
        var oid = obj.id;
        obj.traverse(function (n) {
            if (!n.isMesh || !n.material || !n.material.color) return;
            // Всегда клонируем, если материал ещё не закреплён за этим объектом —
            // иначе изменится цвет у всех объектов, использующих тот же материал
            if (!n.material.userData || n.material.userData._wetOwner !== oid) {
                n.material = n.material.clone();
                if (n.material.userData) n.material.userData._wetOwner = oid;
            }
            if (n.userData._bc === undefined) n.userData._bc = n.material.color.getHex();
            var c = n.userData._bc;
            var rr = ((c >> 16) & 255) * f, gg = ((c >> 8) & 255) * f, bb = (c & 255) * f;
            n.material.color.setRGB(rr / 255, gg / 255, bb / 255);
        });
    },
    wetStamp: function (obj, uv, amount) {
        var ud = obj.userData, N = this.WET_N;
        var layer = this.ensureWetLayer(obj);
        if (!layer) return { fresh: 0, saturated: 0 };
        var grid = ud._wetGrid;
        var rx = 0.085, ry = 0.05, saturated = 0, fresh = 0, maxV = ud._wetMax || 0;
        var gx0 = Math.max(0, Math.floor((uv.x - rx) * N)), gx1 = Math.min(N - 1, Math.floor((uv.x + rx) * N));
        var gy0 = Math.max(0, Math.floor((1 - uv.y - ry) * N)), gy1 = Math.min(N - 1, Math.floor((1 - uv.y + ry) * N));
        var sg = ud.type === "wallpaper" ? this.strokeGrid(obj, "water") : null;
        var alpha = ud.type === "wallpaper" ? this.alphaGrid(obj) : null;
        for (var gy = gy0; gy <= gy1; gy++) for (var gx = gx0; gx <= gx1; gx++) {
            var dx = ((gx + 0.5) / N - uv.x) / rx, dy = ((gy + 0.5) / N - (1 - uv.y)) / ry;
            if (dx * dx + dy * dy > 1) continue;
            var idx = gy * N + gx;
            if (alpha) {
                var ai = Math.floor(gy / N * this.STROKE_N) * this.STROKE_N + Math.floor(gx / N * this.STROKE_N);
                if (!alpha[ai]) continue;
            }
            var v = grid[idx] + amount;
            if (v >= 1) { saturated++; v = 0.74; }
            if (grid[idx] < 0.35 && v >= 0.35) fresh++;
            grid[idx] = v;
            if (v > maxV) maxV = v;
            if (sg) {
                var si = Math.floor(gy / N * this.STROKE_N) * this.STROKE_N + Math.floor(gx / N * this.STROKE_N);
                sg[si] = 1;
            }
        }
        var ctx = ud._wetCanvas.getContext("2d"), S = ud._wetCanvas.width;
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "rgba(16,14,22," + Math.min(0.45, amount * 1.5).toFixed(3) + ")";
        ctx.beginPath();
        if (ctx.ellipse) ctx.ellipse(uv.x * S, (1 - uv.y) * S, rx * S, ry * S, 0, 0, Math.PI * 2);
        else ctx.arc(uv.x * S, (1 - uv.y) * S, rx * S, 0, Math.PI * 2);
        ctx.fill();
        if (ud.type === "wallpaper" && obj.material.map && obj.material.map.image) {
            ctx.globalCompositeOperation = "destination-in";
            ctx.drawImage(obj.material.map.image, 0, 0, S, S);
            ctx.globalCompositeOperation = "source-over";
        }
        ud._wetTex.needsUpdate = true;
        ud._wetMax = maxV;
        layer.material.opacity = Math.min(0.9, maxV * 0.9);
        layer.visible = layer.material.opacity > 0.01;
        if (ud.type === "wallpaper") ud.wet = maxV >= 0.35;
        return { fresh: fresh, saturated: saturated };
    },
    wetLine: function (obj, from, to, amount) {
        var dx = to.x - from.x, dy = to.y - from.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var steps = Math.min(24, Math.max(1, Math.ceil(dist / 0.03)));
        var fresh = 0, sat = 0;
        for (var i = 1; i <= steps; i++) {
            var t = i / steps;
            var res = this.wetStamp(obj, { x: from.x + dx * t, y: from.y + dy * t }, amount);
            fresh += res.fresh; sat += res.saturated;
        }
        return { fresh: fresh, saturated: sat, dist: dist };
    },
    dryStamp: function (obj, uv, power) {
        var ud = obj.userData;
        if (!ud._wetLayer) return 0;
        var N = this.WET_N, grid = ud._wetGrid, removed = 0;
        var rx = 0.09, ry = 0.055;
        var gx0 = Math.max(0, Math.floor((uv.x - rx) * N)), gx1 = Math.min(N - 1, Math.floor((uv.x + rx) * N));
        var gy0 = Math.max(0, Math.floor((1 - uv.y - ry) * N)), gy1 = Math.min(N - 1, Math.floor((1 - uv.y + ry) * N));
        for (var gy = gy0; gy <= gy1; gy++) for (var gx = gx0; gx <= gx1; gx++) {
            var dx = ((gx + 0.5) / N - uv.x) / rx, dy = ((gy + 0.5) / N - (1 - uv.y)) / ry;
            if (dx * dx + dy * dy > 1) continue;
            var idx = gy * N + gx;
            var before = grid[idx];
            grid[idx] = Math.max(0, before - power);
            removed += before - grid[idx];
        }
        var ctx = ud._wetCanvas.getContext("2d"), S = ud._wetCanvas.width;
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        if (ctx.ellipse) ctx.ellipse(uv.x * S, (1 - uv.y) * S, rx * S, ry * S, 0, 0, Math.PI * 2);
        else ctx.arc(uv.x * S, (1 - uv.y) * S, rx * S, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0,0,0," + Math.min(1, power * 2.2).toFixed(3) + ")";
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        ud._wetTex.needsUpdate = true;
        return removed;
    },
    wetnessOf: function (obj) {
        if (!obj || !obj.userData) return 0;
        return obj.userData._wetMax || obj.userData.wetness || 0;
    },
    growSpill: function (x, z, type, amount) {
        if (!this.spillDecals) this.spillDecals = [];
        var best = null, bd = 0.42;
        for (var i = 0; i < this.spillDecals.length; i++) {
            var d = this.spillDecals[i];
            if (!d.userData || d.userData.spillLiquid !== type) continue;
            var dist = Math.hypot(d.position.x - x, d.position.z - z);
            if (dist < bd) { bd = dist; best = d; }
        }
        if (!best) { best = this.makeSpill(x, z, type, 0.22); best.userData._volume = 0; }
        best.userData._volume = (best.userData._volume || 0) + amount;
        best.userData.bornAt = Date.now();
        this.applySpillVolume(best);
        return best;
    },
    applySpillVolume: function (d) {
        var v = d.userData._volume || 0;
        var s = Math.max(0.3, Math.min(3.2, 0.45 + Math.sqrt(v) * 1.5));
        d.scale.set(s, s, 1);
        var lim = d.userData.spillLiquid === "water" ? 0.40 : (d.userData.spillLiquid === "primer" ? 0.78 : 0.86);
        d.material.opacity = Math.max(0.08, Math.min(lim, 0.14 + v * 0.8));
    },
    updateWetness: function (delta) {
        this._wetAcc = (this._wetAcc || 0) + delta;
        if (this._wetAcc < 0.25) return;
        var dt = this._wetAcc; this._wetAcc = 0;
        var i, j, obj, ud, rate, maxV;
        for (i = this.wetRegistry.length - 1; i >= 0; i--) {
            obj = this.wetRegistry[i]; ud = obj.userData;
            if (!ud._wetGrid) continue;
            rate = this.WET_RATE[this.wetMaterialOf(ud)] || 0.015;
            maxV = 0;
            for (j = 0; j < ud._wetGrid.length; j++) {
                var v = ud._wetGrid[j];
                if (v <= 0) continue;
                v = Math.max(0, v - rate * dt);
                ud._wetGrid[j] = v;
                if (v > maxV) maxV = v;
            }
            ud._wetMax = maxV;
            var layer = ud._wetLayer;
            if (layer) {
                layer.material.opacity = Math.min(0.9, maxV * 0.9);
                layer.visible = layer.material.opacity > 0.01;
                if (ud.type === "wallpaper") {
                    ud.wet = maxV >= 0.35;
                    if (layer.visible && obj.material.map && obj.material.map.image) {
                        var cx = ud._wetCanvas.getContext("2d"), S = ud._wetCanvas.width;
                        cx.globalCompositeOperation = "destination-in";
                        cx.drawImage(obj.material.map.image, 0, 0, S, S);
                        cx.globalCompositeOperation = "source-over";
                        ud._wetTex.needsUpdate = true;
                    }
                }
                if (maxV <= 0.01) {
                    var c2 = ud._wetCanvas.getContext("2d");
                    c2.clearRect(0, 0, ud._wetCanvas.width, ud._wetCanvas.height);
                    ud._wetTex.needsUpdate = true;
                    ud._wetGrid.fill(0);
                    if (ud._grids) ud._grids.water = null;
                }
            }
        }
        // Предметы (wetProps) сушит systems/itemstate.js — единый источник истины по влаге.
        // Здесь оставлена только посуда/поверхности с UV-сеткой (wetRegistry), которую умеет только renderer.
    },
    render: function () {
        this.renderer.render(this.scene, this.camera);
    },
    softPlace: function (side) {
    var mesh = this.heldToolMeshes[side];
    if (!mesh) return null;
    var cam = this.camera;
    var forward = new THREE.Vector3();
    cam.getWorldDirection(forward);
    var pos = cam.position.clone().addScaledVector(forward, 1.0);
    var support = this.findSupport(pos.x, pos.z, cam.position.y + 0.5, mesh, 2.0);
    var restY = mesh.userData.restY || 0;
    pos.y = Math.max(0.05, support.y + restY);
    var halfW = window.GameData.world.roomWidth / 2 - 0.3;
    var halfD = window.GameData.world.roomDepth / 2 - 0.3;
    pos.x = Math.max(-halfW, Math.min(halfW, pos.x));
    pos.z = Math.max(-halfD, Math.min(halfD, pos.z));
    mesh.position.copy(pos);
    mesh.userData.isHeld = false;
    // 2.5: пробуждение при постановке
    this.wakeItem(mesh);
    if (mesh.userData.isFlat) mesh.rotation.set(Math.PI / 2, 0, 0);
    else mesh.rotation.set(0, 0, 0);
    if (mesh.userData.velocity) mesh.userData.velocity.set(0, 0, 0);
    this.scene.add(mesh);
    if (this.interactableObjects.indexOf(mesh) === -1) this.interactableObjects.push(mesh);
    this.heldToolMeshes[side] = null;
    return mesh;
},
    onWindowResize: function () {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
};
window.GameRenderer.init();
})();