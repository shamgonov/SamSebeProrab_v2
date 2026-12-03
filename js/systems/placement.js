/* js/systems/placement.js — точная постановка переносимого материала через призрак.
   Валидация и посадка — по AABB (в v2 solver по AABB, круговые коллайдеры запрещены).
   Состояние режима принадлежит модулю (P), поле R.ghost — legacy, не трогается. */
(function () {
"use strict";

var R = window.GameRenderer;
var GD = window.GameData;
var GL = window.GameLogic;

// ─── Состояние режима ───
var P = {
    active: false,
    side: null,
    ghost: null,
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    angle: 0,
    upright: false,
    valid: false,
    target: null,
    isRoll: false,
    baseSize: new THREE.Vector3(),   // габарит предмета в канонической ориентации
    baseCenter: new THREE.Vector3()  // центр AABB относительно origin предмета (origin канистры — дно)
};

// ─── Пулы (0 аллокаций в покадровом цикле) ───
var _ray = new THREE.Raycaster();
var _rayNdc = new THREE.Vector2(0, 0);
var _box = new THREE.Box3();
var _box2 = new THREE.Box3();
var _v1 = new THREE.Vector3();
var _v2 = new THREE.Vector3();
var _euler = new THREE.Euler(0, 0, 0, 'YXZ');
var _qZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
var _commitPos = new THREE.Vector3();
var _commitQuat = new THREE.Quaternion();

var ROT_STEP = Math.PI / 12; // 15°
var GREEN = 0x00ff88;
var RED = 0xff3344;
var PLACEABLE = { wallpaper_roll: 1, glue_can: 1, primer_can: 1, tray: 1, wallpaper_piece: 1, bucket: 1, testCube: 1 };
var NOT_SUPPORT = { surface: 1, wallpaper: 1, spill: 1, sink: 1, tap_valve: 1, glued_wallpaper: 1, exit: 1 };

function carriedMesh(side) {
    return (R.heldToolMeshes && R.heldToolMeshes[side]) || null;
}
function carriedSideNow() {
    return R.heldToolMeshes && R.heldToolMeshes.right ? 'right'
        : (R.heldToolMeshes && R.heldToolMeshes.left ? 'left' : null);
}
function isCarriedTypePlaceable(mesh) {
    return !!(mesh && mesh.userData && PLACEABLE[mesh.userData.type]);
}

// ─── Призрак ───

function measureBaseSize(carried) {
    // Мерим AABB при identity-quat и базовом масштабе (ручной визуал hands.js не учитываем)
    var ud = carried.userData;
    var px = carried.position.x, py = carried.position.y, pz = carried.position.z;
    var qx = carried.quaternion.x, qy = carried.quaternion.y, qz = carried.quaternion.z, qw = carried.quaternion.w;
    var sx = carried.scale.x, sy = carried.scale.y, sz = carried.scale.z;
    var base = (ud._vm && ud._vm.base) || 1;
    if (!isFinite(base) || base <= 0) base = 1;
    carried.position.set(0, 0, 0);
    carried.quaternion.identity();
    carried.scale.setScalar(base);
    carried.updateMatrixWorld(true);
    _box.setFromObject(carried);
    _box.getSize(P.baseSize);
    _box.getCenter(P.baseCenter);
    P.baseCenter.sub(carried.position); // центр AABB в мировых координатах при origin=0 == локальный центр
    carried.position.set(px, py, pz);
    carried.quaternion.set(qx, qy, qz, qw);
    carried.scale.set(sx, sy, sz);
    carried.updateMatrixWorld(true);
    if (!isFinite(P.baseSize.x) || P.baseSize.x <= 0.001) P.baseSize.set(0.3, 0.4, 0.3);
    if (!isFinite(P.baseSize.y) || P.baseSize.y <= 0.001) P.baseSize.y = 0.4;
    if (!isFinite(P.baseSize.z) || P.baseSize.z <= 0.001) P.baseSize.z = 0.3;
}

function buildGhost(carried) {
    measureBaseSize(carried);
    var geo = new THREE.BoxGeometry(P.baseSize.x, P.baseSize.y, P.baseSize.z);
    var mat = new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.4, depthWrite: false });
    var ghost = new THREE.Mesh(geo, mat);
    ghost.visible = false;
    ghost.renderOrder = 999;
    ghost.userData = { isGhost: true };
    R.scene.add(ghost);
    return ghost;
}

function disposeGhost() {
    if (P.ghost) {
        R.scene.remove(P.ghost);
        if (P.ghost.geometry) P.ghost.geometry.dispose();
        if (P.ghost.material) P.ghost.material.dispose();
        P.ghost = null;
    }
}

// Canonical roll axis: Y.
// Lying pose: lay around Z first, then yaw around world Y.
// q = qYaw * qZ.
function computeQuat(isRoll, upright, angle, out) {
    _euler.set(0, angle, 0, 'YXZ');
    out.setFromEuler(_euler);
    if (isRoll && !upright) out.multiply(_qZ);
    return out;
}

// ─── Выбор опоры ───

function isSupportSurface(obj) {
    if (!obj || !obj.userData) return false;
    var ud = obj.userData;
    if (ud.isGhost || ud.isHeld || ud.isCarried || ud.isDebris) return false;
    if (ud.type === 'surface') return ud.surfaceKind === 'floor';
    if (NOT_SUPPORT[ud.type]) return false;
    // любой предмет-материал может быть опорой (верх коробки/канистры)
    return true;
}

function findPlacementHit(carried) {
    _ray.setFromCamera(_rayNdc, R.camera);
    _ray.far = 4.0;
    var hits = _ray.intersectObjects(R.interactableObjects, true);
    for (var i = 0; i < hits.length; i++) {
        var raw = hits[i].object;
        if (raw === carried) continue;
        var obj = GL.resolveInteractable ? GL.resolveInteractable(raw) : raw;
        if (!obj || obj === carried || obj === P.ghost) continue;
        if (!isSupportSurface(obj)) continue;
        // принимаем только верхние поверхности (нормаль вверх)
        if (hits[i].face) {
            _v1.copy(hits[i].face.normal);
            _v1.transformDirection(raw.matrixWorld);
            if (_v1.y < 0.5) continue;
        }
        _v2.copy(hits[i].point);
        return { obj: obj, x: _v2.x, y: _v2.y, z: _v2.z };
    }
    return null;
}

// ─── Валидация AABB ───

function aabbOverlap(a, b) {
    return a.min.x < b.max.x && a.max.x > b.min.x &&
           a.min.y < b.max.y && a.max.y > b.min.y &&
           a.min.z < b.max.z && a.max.z > b.min.z;
}

function validateGhost(carried, supportObj) {
    _box.setFromObject(P.ghost);
    var W = GD.world.roomWidth, D = GD.world.roomDepth, m = 0.01;
    if (_box.min.x < -W / 2 + m || _box.max.x > W / 2 - m) return false;
    if (_box.min.z < -D / 2 + m || _box.max.z > D / 2 - m) return false;
    if (_box.min.y < -0.02) return false;
    var ceil = (GD.world.roomHeight || 3) - 0.02;
    if (_box.max.y > ceil) return false;

    var list = R.interactableObjects;
    for (var i = 0; i < list.length; i++) {
        var o = list[i];
        if (!o || o === carried || o === supportObj || o === P.ghost) continue;
        var ud = o.userData;
        if (!ud) continue;
        if (ud.isGhost || ud.isHeld || ud.isCarried || ud.isDebris) continue;
        if (NOT_SUPPORT[ud.type]) continue; // стены, пол, обои, проливы — не предметы
        _box2.setFromObject(o);
        if (aabbOverlap(_box, _box2)) return false;
    }
    // Мебельные коллайдеры: круг аппроксимируем квадратом [c-r, c+r] (без круговой дистанции)
    var fcs = R.furnitureColliders || [];
    for (var f = 0; f < fcs.length; f++) {
        var fc = fcs[f];
        if (!fc || !(fc.r > 0)) continue;
        _box2.min.set(fc.x - fc.r, 0, fc.z - fc.r);
        _box2.max.set(fc.x + fc.r, fc.top || 2.0, fc.z + fc.r);
        if (aabbOverlap(_box, _box2)) return false;
    }
    return true;
}

// ─── Покадровое обновление ───

function updateFrame() {
    if (!P.active || !P.ghost) return;
    var carried = carriedMesh(P.side);
    if (!carried) { cancel(); return; }

    var hit = findPlacementHit(carried);
    if (!hit) {
        P.ghost.visible = false;
        P.valid = false;
        P.target = null;
        return;
    }
    computeQuat(P.isRoll, P.upright, P.angle, P.quat);

    // Посадка НИЖНЕЙ ГРАНЬЮ на опору: позиционируем, меряем AABB, доводим min.y к hit.y
    P.pos.set(hit.x, hit.y + 0.5, hit.z);
    P.ghost.position.copy(P.pos);
    P.ghost.quaternion.copy(P.quat);
    P.ghost.updateMatrixWorld(true);
    _box.setFromObject(P.ghost);
    P.pos.y += hit.y - _box.min.y;

    // XZ: удерживаем пятно призрака ВНУТРИ опоры. Физика ищет опору вертикальным
    // лучом из origin предмета; если origin вне AABB опоры (луч попал в край,
    // призрак свисает) — findSupport промахивается к полу и предмет падает.
    // Пол (surface) не клампим: он покрывает всю комнату.
    if (hit.obj.userData && hit.obj.userData.type !== 'surface') {
        _box2.setFromObject(hit.obj);
        var gw = _box.max.x - _box.min.x, gd = _box.max.z - _box.min.z;
        var sw = _box2.max.x - _box2.min.x, sd = _box2.max.z - _box2.min.z;
        var M = 0.012; // запас: origin смещён от центра AABB на baseCenter.xz (≤0.01)
        if (gw + 2 * M <= sw) {
            var loX = _box2.min.x + gw / 2 + M, hiX = _box2.max.x - gw / 2 - M;
            if (P.pos.x < loX) P.pos.x = loX; else if (P.pos.x > hiX) P.pos.x = hiX;
        } else {
            P.pos.x = (_box2.min.x + _box2.max.x) / 2;
        }
        if (gd + 2 * M <= sd) {
            var loZ = _box2.min.z + gd / 2 + M, hiZ = _box2.max.z - gd / 2 - M;
            if (P.pos.z < loZ) P.pos.z = loZ; else if (P.pos.z > hiZ) P.pos.z = hiZ;
        } else {
            P.pos.z = (_box2.min.z + _box2.max.z) / 2;
        }
    }
    P.ghost.position.copy(P.pos);
    P.ghost.updateMatrixWorld(true);

    P.target = hit.obj;
    P.valid = validateGhost(carried, hit.obj);
    P.ghost.visible = true;
    P.ghost.material.color.setHex(P.valid ? GREEN : RED);
}

// ─── API режима ───

function start(side) {
    if (!side) side = carriedSideNow();
    var carried = side ? carriedMesh(side) : null;
    if (P.active) cancel();
    if (!isCarriedTypePlaceable(carried)) { GL.showHintText('Нельзя поставить точно'); return; }
    P.side = side;
    P.isRoll = (carried.userData.type === 'wallpaper_roll');
    P.angle = carried.userData.yaw || 0;
    P.upright = !!carried.userData.upright;
    P.valid = false;
    P.target = null;
    P.ghost = buildGhost(carried);
    P.active = true;
    updateFrame();
    GL.showHintText('Точная постановка: ЛКМ/E — поставить, Q — отмена, колесо — поворот' + (P.isRoll ? ', F — на торец' : ''));
}

function cancel() {
    if (!P.active) return;
    disposeGhost();
    P.active = false;
    P.side = null;
    P.valid = false;
    P.target = null;
    P.angle = 0;
    P.upright = false;
    P.isRoll = false;
    GL.showHintText('Постановка отменена');
}

function commit() {
    if (!P.active) return;
    var side = P.side;
    var carried = carriedMesh(side);
    if (!carried) { cancel(); return; }
    if (!P.ghost || !P.ghost.visible) {
        GL.showHintText('Наведись на пол или предмет');
        return;
    }
    if (!P.valid) {
        GL.showHintText('Не помещается — поверни колесом или отойди');
        return;
    }
    var upright = P.upright;
    var angle = P.angle;
    _commitPos.copy(P.pos);
    _commitQuat.copy(P.quat);
    disposeGhost();
    P.active = false;
    P.side = null;
    P.valid = false;
    P.target = null;
    P.angle = 0;
    P.upright = false;
    P.isRoll = false;

    // A2: detachToolToGround сам возвращает меш в сцену и interactableObjects,
    // снимает isHeld, чистит heldToolMeshes[side]. Позу ставим ПОСЛЕ него.
    var obj = R.detachToolToGround(side);
    if (!obj) { GD.freeHand(side); if (GL.renderHeldItems) GL.renderHeldItems(); return; }

    // Смещение объекта: объект должен занять позицию так, чтобы его AABB
    // совпадал с AABB призрака. ghost.position — это центр AABB,
    // а obj.position — это origin. Приводим: obj.pos = ghost.pos - baseCenter
    var offset = _v1.copy(P.baseCenter).applyQuaternion(_commitQuat).negate();
    obj.position.copy(_commitPos).add(offset);
    obj.quaternion.copy(_commitQuat);
    obj.userData.isHeld = false;
    obj.userData.isCarried = false;
    obj.userData.carriedSide = null;
    obj.userData.tilt = 0;
    if (obj.userData.type === 'wallpaper_roll') {
        obj.userData.upright = !!upright;
        obj.userData.yaw = angle;
        delete obj.userData.topple;
    }
    // Консервация в воздухе недопустима: полный сброс состояния падения (опыт dropMaterial)
    obj.userData._tip = null;
    obj.userData._tipCool = 0;
    obj.userData.velocity = null;
    obj.userData._watchQ = obj.quaternion.clone();
    obj.userData._watchT = performance.now();
    GD.freeHand(side);
    R.wakeItem(obj);
    if (R.interactableObjects.indexOf(obj) === -1) R.interactableObjects.push(obj);
    obj.updateMatrixWorld(true);
    if (GL.renderHeldItems) GL.renderHeldItems();
    GD.addHistory('Поставлено точно: ' + carried.userData.name);
    GL.showHintText('Поставлено точно');
}

function rotate(dir) {
    if (!P.active) return;
    P.angle += dir * ROT_STEP;
    updateFrame();
}

function toggleUpright() {
    if (!P.active) return;
    if (!P.isRoll) {
        GL.showHintText('На торец ставится только рулон');
        return;
    }
    P.upright = !P.upright;
    updateFrame();
    GL.showHintText(P.upright ? 'Поставить: на торец' : 'Поставить: лёжа');
}

// ─── Пункт меню действий (Hooks.onAction) ───

window.Hooks.onAction(function (obj, ud) {
    var side = carriedSideNow();
    if (!side) return null;
    var carried = carriedMesh(side);
    if (!isCarriedTypePlaceable(carried)) return null;
    var t = GL.currentTarget();
    if (!t || !isSupportSurface(t.obj)) return null;
    return [{
        id: 'place_precise', label: 'Поставить точно', icon: '🎯',
        run: function () { start(side); }
    }];
});

// ─── Покадровое обновление призрака (Hooks.onFrame) ───

window.Hooks.onFrame(function () {
    if (P.active) updateFrame();
});

// ─── Перехват ввода: capture-фаза, приоритет над game.js/hands.js (A3–A5) ───

// Клавша, чей keyup надо проглотить: cancel/commit发生在 keydown,
// а game.js отрабатывает primaryAction/softPlace на keyup (A4).
var _swallowKeyup = null;

document.addEventListener('keydown', function (e) {
    // Suppress repeats until the consumed key is released.
    if (_swallowKeyup === e.code) {
        e.stopImmediatePropagation(); e.preventDefault();
        return;
    }
    if (!P.active) return;
    if (e.code === 'KeyE') {
        e.stopImmediatePropagation(); e.preventDefault();
        if (!e.repeat) { _swallowKeyup = 'KeyE'; commit(); }
    } else if (e.code === 'KeyQ') {
        // A4: keydown — отмена и проглотить; keyup — тоже проглотить
        e.stopImmediatePropagation(); e.preventDefault();
        if (!e.repeat) { _swallowKeyup = 'KeyQ'; cancel(); }
    } else if (e.code === 'KeyF') {
        // A5: раньше flipAimTarget
        e.stopImmediatePropagation(); e.preventDefault();
        if (!e.repeat) toggleUpright();
    }
}, true);

document.addEventListener('keyup', function (e) {
    if (_swallowKeyup === e.code) {
        _swallowKeyup = null;
        e.stopImmediatePropagation(); e.preventDefault();
        return;
    }
    if (P.active &&
        (e.code === 'KeyE' || e.code === 'KeyQ' || e.code === 'KeyF')) {
        e.stopImmediatePropagation(); e.preventDefault();
    }
}, true);

// Колесо: capture на document (hands.js тоже capture — placement.js подключен раньше)
document.addEventListener('wheel', function (e) {
    if (!P.active) return;
    e.stopImmediatePropagation(); e.preventDefault();
    rotate(e.deltaY > 0 ? 1 : -1);
}, { capture: true, passive: false });

// ЛКМ — постановка (раньше mousedown game.js с его beginStroke)
document.addEventListener('mousedown', function (e) {
    if (!P.active) return;
    if (e.button === 0) {
        e.stopImmediatePropagation(); e.preventDefault();
        commit();
    }
}, true);

// Отмена режима при потере предмета (dropFromHands вне режима, swap и т.п.).
// Сравниваем именно P.side (в другой руке может быть инструмент — это не потеря).
window.Hooks.onFrame(function () {
    if (!P.active) return;
    if (!carriedMesh(P.side)) cancel();
});

// ─── Экспорт для тестов ───
window.Placement = {
    state: P,
    start: start,
    cancel: cancel,
    commit: commit,
    rotate: rotate,
    toggleUpright: toggleUpright,
    isPlaceableType: function (t) { return !!PLACEABLE[t]; }
};

})();
