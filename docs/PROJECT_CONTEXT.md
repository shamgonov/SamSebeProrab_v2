# SamSebeProrab — Контекст проекта (v2)

## Описание
3D-симулятор ремонта квартиры на Three.js (vanilla JS, без сборщиков). Игрок выполняет реальные ремонтные работы: срывает обои, собирает мусор, готовит стены, клеит новые обои, устанавливает окна. Упор на процесс ремонта (ASMR-механика), а не на расстановку мебели.

**Принцип: ВСЁ КАК В ЖИЗНИ.** У каждого объекта есть состояние, действие доступно только при выполненных условиях, длительные операции идут через удержание E с прогресс-баром, прерываются отпусканием, частичный результат сохраняется.

Репозиторий: https://github.com/shamgonov/SamSebeProrab_v2
Рабочая копия: E:\SamSebeProrab_v2
Документ: docs/PROJECT_CONTEXT.md
Стек: Vanilla JS + Three.js r128 — локальный js/lib/three.min.js (офлайн, CDN не используется) + HTML/CSS. Без сборщиков, без npm.

## Архитектура v2

### Файловая структура
/
├── index.html              # Точка входа; порядок скриптов критичен
├── README.md
├── .gitignore              # _archive/, .chrome-cdp/
├── _audit_test.js          # Unit-тест влаги (Node, без браузера) — 17 проверок
├── _cdp_test_v2.js         # CDP-тест: материалы / влага / руки — 16 проверок
├── _cdp_test_v3.js         # CDP-тест: производительность, высыхание, цвет — 13 проверок
├── _cdp_test_v4.js         # CDP-тест: все типы предметов, реальные процессы — 11 проверок
├── css/style.css
├── docs/
│   ├── 00-ARCHITECTURE.md
│   ├── PROJECT_CONTEXT.md  # Этот файл
│   └── REGRESSION.md       # Ручной чек-лист после рефакторинга
└── js/
    ├── core/
    │   ├── constants.js, events.js, keys.js, utils.js
    │   ├── event-bus.js, debug.js, changelog.js
    │   └── hooks.js          # Шина расширения (onFrame/onAction/onInfo/onHint/registerStroke)
    ├── defs/
    │   └── items.js, materials.js, reactions.js
    ├── lib/
    │   └── three.min.js      # Three.js r128 локально (офлайн, CDN не используется)
    ├── systems/
    │   ├── audio.js          # Процедурный звук (вода, шорох, щелчки)
    │   ├── physics.js        # Скелет (физика пока в renderer.js)
    │   ├── interaction.js    # Скелет
    │   ├── wet-sync.js       # Единый источник влаги: ud.wetness ↔ IS.state().wet
    │   ├── itemstate.js      # Паспорт, износ, циклы, влага, грязь
    │   ├── rag.js            # Тряпка: насыщение, протирание, отжим
    │   ├── soak.js           # Загрязнение валика, замачивание, валик в ванночке
    │   ├── hands.js          # Визуал предмета в руке, покачивание, колесо, F, I
    │   ├── visuals.js        # Уровень жидкости, капли, мусор в мешке
    │   ├── tracks.js         # Следы обуви (вода/клей/грунт)
    │   ├── containers.js     # Вытекание, разрез канистры, хранение инструментов
    │   ├── fixes.js          # Точечные фиксы поведения
    │   ├── unroll.js         # Раскатка рулона обоев
    │   └── tester-menu.js    # Меню тестировщика
    ├── render/
    │   └── renderer.js       # GameRenderer: графика + физика (монолит, ждёт разделения)
    ├── ui/hud.js             # Скелет HUD
    ├── world/                # Пусто: задел под Модуль 2 (окна)
    ├── data.js               # GameData: состояние игры
    └── game.js               # GameLogic: ввод, роутинг, HUD

### Порядок загрузки скриптов в index.html (критично)
Фактический порядок (строки 63–92 index.html, проверено 2026-11-25):

js/lib/three.min.js → core/constants.js → core/events.js → core/keys.js → core/utils.js → core/event-bus.js → core/debug.js → defs/items.js → defs/materials.js → defs/reactions.js → data.js → systems/audio.js → systems/physics.js → render/renderer.js → systems/interaction.js → ui/hud.js → game.js → core/hooks.js → systems/placement.js → **systems/wet-sync.js** → systems/itemstate.js → systems/rag.js → systems/soak.js → systems/hands.js → systems/visuals.js → systems/tracks.js → systems/containers.js → systems/fixes.js → systems/unroll.js → systems/tester-menu.js → core/changelog.js

Почему именно так:
- **three.min.js — первым.** `renderer.js` вызывает `new THREE.Scene()` сразу при загрузке модуля.
- `data.js` до `renderer.js` — `GameRenderer.init()` читает `GameData.world` и `GameData.player`.
- `renderer.js` до `game.js` — `GameLogic` обращается к `GameRenderer.camera`.
- `core/hooks.js` строго **после** `game.js` — он патчит методы `GameLogic` и защищён флагом `GL.__hooked`.
- `systems/wet-sync.js` подключается **ДО** `systems/itemstate.js` (так задумано: его `onFrame` регистрируется раньше и не затирает сушку itemstate). Порядок wet-sync ↔ itemstate менять местами нельзя без перепроверки влаги.
- Все `systems/*` идут после `core/hooks.js`, иначе `window.Hooks` ещё не существует.

### Разделение ответственности — ЦЕЛЬ
- data.js — только данные.
- render/renderer.js — только графика (физика уйдёт в systems/physics.js).
- game.js — только ввод и роутинг (действия уйдут в systems/interaction.js, HUD в ui/hud.js).
- defs/* — чистые данные. core/* — инфраструктура.
- **Новая фича → новый файл в `js/systems/` + подключение через Hooks + строка в `index.html`.**
- **Фикс существующего поведения → точечная правка внутри объекта `GameLogic` / `GameRenderer`.**
- Новые методы в монолиты (`game.js`, `renderer.js`) не добавляем — только правим уже существующие.

### Разделение ответственности — ТЕКУЩЕЕ (честно)
- renderer.js — графика + физика 2.0 + ghost + рулетка + мазки по UV + влажность + FX (монолит).
- game.js — ввод + логика + HUD + хуки (монолит, но с точками расширения).
- hooks.js — шина: onFrame/onAction/onInfo/onHint/registerStroke.
- core/, defs/, systems/ — модули, подключаются через хуки.

### Легаси-патчи (НЕ ЗАПУСКАТЬ)
- 45 файлов `patch_a1_roller.js` … `patch_z_unroll.js` перенесены в `_archive/` (папка в `.gitignore`) и удалены из репозитория коммитом `71cd9ab`.
- Это снимки **старой** архитектуры: полная перезапись `js/game.js`, `js/render/renderer.js`, `index.html` или `css/style.css`. Ни одного современного метода (`Hooks`, `IS.state`, `wet-sync`, `rollerCharge`) в них нет.
- **Запуск любого патча уничтожит текущие исправления** (изоляцию материалов, wet-sync, локальный three.js, hands.js).
- Восстановление отдельного файла для чтения: `git show b45c3a1:patch_имя.js > patch_имя.js` (источник — коммит `b45c3a1`, до чистки).

## Реализованные механики

### Precise placement (verified 2026-12-04)
[x] `js/systems/placement.js`: ghost preview, AABB validation and placement on floor/items.
[x] Open the E action menu while carrying a supported item and select precise placement.
[x] In placement: E/LMB commits, Q cancels, wheel rotates by 15 degrees; F toggles roll upright/lying.
[x] Invalid commit keeps the item in hand and the placement mode active.
[x] Lying roll yaw and E/Q repeat/release suppression are covered by v6 J (synthetic keyboard events).

### Модуль 1: Снятие обоев и уборка ✅
[x] Движение WASD + обзор мышью (Pointer Lock)
[x] Коллизии со стенами комнаты
[x] Взятие инструментов с пола (E)
[x] Переключение рук (Tab), включая 3D-меши и мешок
[x] Сдирание обоев скребком (ЛКМ + движение мыши), ×3 по мокрым
[x] Подметание веником (зажатие ЛКМ)
[x] Сбор мусора совком (зажатие ЛКМ)
[x] Вытряхивание совка в мешок (E по мешку)
[x] Вынос мешка к зоне выхода (E по зелёному кубу)
[x] Мешок визуально раздувается при заполнении
[x] Физика предметов: гравитация, пинки, опоры, заваливание по ЦМ
[x] Краевая модель опоры `supportMargin(cm, patch)`: единый запас ЦМ до края пятна (полигон — `hullEdgeDist`, ребро `patch.length==2` — `min(along-0.02, 0.02-|dperp|)`); полная канистра устойчивее пустой
[x] Сон предметов: sleeping-страж + `_aabb`-кэш, 17/17 физ-предметов засыпают в покое (включая `wallpaper_roll`), 0 изменений позиции/кватерниона у спящих
[x] 0 аллокаций THREE-объектов за кадр в покое (Box3/Quaternion = 0, Vector3 < 10) — пулы `_pu*`
[x] Визуал предмета в руке: покачивание, инерция, рабочая подача
[x] Двуручный хват (≥25 кг)

### Модуль 1.5: Подготовка стен и жидкости 🟡
[x] Умывальник с краном (вентиль, струя, процедурный шум воды)
[x] Ведро (10 л) — наполнение из умывальника (E, удержание), слив в раковину/на пол
[x] Канистры грунтовки и клея (5 л) — переливание в ведро/ванночку, вытекание лёжа
[x] Крышка канистры — отдельный физический объект, отлетает при открытии
[x] Разрез пустой канистры ножом → открытая ванночка (½ литража)
[x] Рулоны обоев (10 м) — отрезание ножом (E по рулону с ножом)
[x] Куски обоев на полу — взятие, переворот (F), разрез пополам
[x] Намазывание куска клеем валиком на полу
[x] Поклейка куска на стену (кусок с клеем + E по стене), проверка primed ≥ 70%
[x] Отслоение приклеенных кусков (fallsAt, 50% через 15–30 сек при primed < 0.7)
[x] Ванночка: налив из канистр/ведра, пропитка валика, слив, хранение инструментов
[x] Ёмкости имеют вместимость: жидкость + инструмент, больше не влезет

### Физика влаги ✅
[x] Поверхностная работа = РУЧНЫЕ ПРОХОДЫ: ЛКМ + движение мыши; стоя на месте покрытие не растёт
[x] Покрытие по сетке 32×32 на полосу, мазки по UV с интерполяцией (вода/грунт/клей/сдир)
[x] primed = фактическое покрытие грунтовкой (порог поклейки 70%), glued = покрытие клеем
[x] Валик: заряд 1 л на обмакивание, расход по площади; высох — проход останавливается
[x] Валик крутится от движения, крен камеры, шорох зависит от скорости и состава
[x] Скребок и тряпка тоже водятся по траектории
[x] Вода не красит: бумага насыщается и темнеет через отдельный слой влажности с маской по альфе
[x] Универсальная влажность для любой поверхности и предметов
[x] Сетка 48×48 копит влагу; при насыщении вода стекает и формирует лужу
[x] Лужа имеет объём в литрах, растекается, испаряется (вода быстрее, клей медленнее)
[x] Всё сохнет со своей скоростью по материалу
[x] Мокрый предмет темнеет и при перенасыщении капает на пол
[x] Тряпка вытирает насухо любую поверхность (кроме бумаги), намокает и пачкается
[x] Отжим тряпки в ведро/раковину/ванночку/на пол/в канистру — объём переходит в приёмник
[x] Следы обуви: наступил в лужу/клей — разносишь по полу, стираются тряпкой
[x] Предмет в луже намокает по материалу, сохнет; отжатая тряпка сохнет ×2.6

### Интерфейс и обратная связь ✅
[x] Меню действий по удержанию E (260 мс) — контекстное, по цели и предметам в руках
[x] W/S/колесо/цифры — выбор в меню, E/ЛКМ — выполнить, Q — закрыть
[x] Прогресс-бар для длительных операций (налив, слив, пропитка, раскрой, поклейка)
[x] Отпускание E прерывает процесс, частичный результат сохраняется
[x] HUD: литры и содержимое ведра/канистры/ванночки, заряд валика, состояние тряпки и крана
[x] HUD прохода: покрытие %, ресурс %, подсказка «ВЕДИ МЫШЬЮ», прицел-кольцо
[x] Трекер «Фронт работ»: 6 живых шагов с процентами покрытия, H — скрыть
[x] Стартовый экран с легендой управления
[x] Карточка информации о предмете (I в руке, E → «Информация» на объекте)
[x] Легенда при наведении: состояние, влажность %, грунт %, клей %, объём лужи и время до высыхания

### Управление (фактически в v2)
| Клавиша | Действие |
| --- | --- |
| WASD | Движение |
| Мышь | Обзор |
| E (коротко) | Основное действие / точечный мазок |
| E (удержание 260 мс) | Меню действий |
| ЛКМ (зажатие) | Проход инструментом по поверхности |
| Q (короткое) | Положить предмет / отменить процесс |
| Q (удержание 400 мс) | Аккуратно поставить предмет перед собой |
| Tab | Сменить руки |
| R | Быстрая зарядка валика (валик в руке, ведро — в другой) |
| G | Скомкать кусок обоев в комок |
| E → «Отжать» | Отжим тряпки в ведро / раковину / ванночку / на пол / в канистру |
| F | Переворот куска / смена позы предмета |
| I | Осмотреть предмет в руке (карточка) |
| M | Звук вкл/выкл |
| H | Скрыть/показать трекер задач |
| Колесо | Поворот предмета (тяжёлое — медленнее), Shift — наклон |
| ЛКМ/ПКМ (рулетка) | Точка А / точка Б / сброс |

> Проверка кода 2026-11-27: `KeyG` в `js/` не найден (поле `ud.crumpled` читается в renderer.js, но нигде не выставляется); `R` вызывает только `quickChargeRoller()` — нужны валик в руке + ведро в другой. Отжим тряпки реально работает через меню E.

## Состояние игры (GameData)
Ключевые поля: world, player, ui{currentHint, hintVisible}, stamina/maxStamina, trashCount/maxTrash,
dustpanFill/dustpanMax, rightHand/leftHand, rollerState, rollerCharge/rollerChargeMax,
ragWet/ragDirty, wallpaperRollMeters, glueLiters, primerLiters, toolWetUntil, wetItems, rustLevel, history[]
Методы: giveItemToHand, freeHand, handWith, switchTool, addHistory

> ⚠️ `ragWet`, `ragDirty` — **производные, ТОЛЬКО ЧТЕНИЕ**.
> Источник истины: `IS.state().wet` / `IS.state().dirt` (паспорт предмета).
> Запись в `data.ragWet` создаёт ложный фронт (`false → true`) в wet-sync.js и «намачивает» тряпку без причины — баг №2 аудита 2026-11-25. Флаги обновляет только `wet-sync.js` (`ragWet = rs.wet > 0.15`).
> Правильный способ намочить/испачкать предмет — `IS.addWet(obj, литры)` / `IS.state(obj)`.

## Известные дыры v2 🔴
[ ] v5 G: intermittent wallpaper_roll sleep failure after the pile scenario; final batch 4/5, run 5 failed (16/17 asleep, y=0.293, still=0). Cause unknown; baseline comparison not performed. Keep the 17/17 requirement.
[ ] Cutting presets are not implemented (per prior code review).
[ ] G crumpling is not implemented: prior review found no KeyG handler; the control legend is not proof of implementation.
[ ] Меню предметов в руке — нужно переосмыслить атомарность действий (временный кулдаун 300 мс)
[ ] Q: короткое/удержание — UX требует доработки (иногда конфликтует с меню)
[ ] Возврат крышки на канистру — не всегда находит крышку
[ ] Визуал уровня воды в ведре — виден, но требует проверки прозрачности
[ ] Модуль 2: окна

## История изменений

### Manual bucket drains: progressive volume accounting
- Added bucket-drain.js for synchronous manual bucket-drain transactions.
- Updated drain, spillb and the ordinary-bucket branch of emptycont.
- Floor drainage transfers actual portions through growSpill during the action; completion no longer creates a fixed-volume puddle.
- Water drainage retains film within the existing 0.02 litre target; glue and primer preserve composition without creating water film.
- Sink drainage records discharged litres in _sinkDrainLitres and creates no floor puddle.
- Cancellation retains partial source contents and completed receiver transfers; no further transfer occurs after cancellation.
- Tests passed: 14 transaction checks and 54 actual action/process checks with receiver ledgers.
- Latest single 10-test batch: 9 PASS; v5 FAIL G only (wallpaper_roll y=0.296, still=0, 16/17 asleep). Roll sleep remains unresolved.
- Automatic overflow retains its separate implementation; manual and automatic drain logic is not yet unified internally.
- Receiver tests do not model real spill evaporation or rendered menu interaction.
- Non-bucket emptycont behavior, paint residue, washing and granular contents are outside this change.


### Water residue and floor decal occlusion: verified update
- Automatic water-bucket overflow reserves up to 0.02 litres as an internal film, deducted from the bulk rather than created additionally.
- Film dries only after bulk contents are empty, including while held; gameplay evaporation rate is 0.0002 litres/second.
- Remaining film contributes to mass and water-bucket COM. Film centroid is approximated at the local shell origin.
- For non-water bulk contents, film mass is added to legacy mass; separate film COM mixing with those contents is not implemented.
- Internal film visual fades with remaining film, reuses geometry, and does not change contents or sleeping state.
- Footprints and ordinary spill decals were lowered below the upright bucket bottom. Manual check confirmed that floor marks no longer appear inside the bucket.
- Tests passed: residue model 20; residue integration 13; residue visual/decal checks 14.
- Latest 13-test regression batch: 12 passed; v5 failed G only (wallpaper_roll y=0.296, still=0, 16/17 asleep). Roll sleep remains unresolved.
- Bulk + film + receiver-ledger transfers + recorded film evaporation conserve water in isolated tests. Real spill evaporation is a separate process.
- Visual/decal tests check geometry and source-level heights, not GPU occlusion; occlusion was manually verified.
- Manual menu drains, washing, spatial coating distribution, paint residues and granular residues are not integrated.


### Bucket water surface and empty-bucket bounds: verified update
- Added bucket-water-surface.js: a horizontal section of the approximate cavity, matching the bucket's 20-sided mesh.
- Water visuals reuse one mesh and position buffer. Unchanged distribution keys do not rebuild geometry.
- COM cache now retains the water distribution result, including level, for visual reuse.
- Glue and primer retain the legacy bucket visual. Held-bucket water presentation is not specifically verified by this change.
- Fixed empty-bucket hovering: the hidden legacy liquid cylinder was created at height 1 and returned before scaling. Safe dimensions are now set before the visibility early return.
- Manual check confirmed that the emptied upright bucket no longer hovers after page reload.
- Tests passed: water surface 74; bucket visual 24; COM integration 12; bucket spill 48; tray spill 31.
- Latest single batch: audit/v2/v3/v4/v6 PASS; v5 FAIL G only (wallpaper_roll y=0.306, still=0, 16/17 asleep). The suite is not fully green.
- Visual tests cover horizontal surfaces, mesh reuse, no content mutation or wakeItem calls, and water/empty/glue transitions with correct bucket bounds.
- Real-mesh section probe: 21 cases, no AABB expansion within tolerance.
- Droplet decorations can still slightly affect full-object bounds; general exclusion of decorative geometry from physics remains unresolved.
- No sloshing, stream dynamics, residue coating or granular surface behavior is implemented here.


### Water-bucket mass and COM: verified worktree update
- Water-bucket getMass uses explicit gameplay parameters: dry shell 1 kg, water 1 kg/litre. These are configuration assumptions, not measured asset properties.
- getCOM combines the dry shell at local origin with the calculated water centroid. Other contents retain the legacy COM and mass behavior.
- content-mass-properties.js combines component masses and centroids; it does not calculate granular distribution or flow.
- bucket-water-distribution.js approximates quasi-static water in a frustum using sampled cross-sectional columns with analytic partial-height integrals.
- The earlier horizontal-slice implementation produced invalid tiny-volume centroids and was replaced before gameplay integration.
- Current remaining water is included during overflow using a temporarily closed-cavity approximation; stream dynamics and sloshing are not simulated.
- COM distribution is cached by contents, capacity, gravity direction in local coordinates and mass configuration. Translation reuses the distribution.
- Tests passed: bucket mass 10; combined mass properties 16; water distribution 74; COM integration 12.
- Additional in-memory dynamics test passed for 0, 4 and 10 litres: supported bucket sleeps, removed support causes vertical fall and settling; contents unchanged in this physics-only test.
- Latest reported compatibility run: support test PASS; v6 PASS; v5 FAIL G only (wallpaper_roll y=0.295, still=0, 16/17 asleep). Roll sleep remains unresolved.
- Browser COM microbenchmark: 40 changing-orientation/volume calls, mean 0.9125 ms, p95 1.4 ms, max 2.2 ms. This is not a full-frame or many-container benchmark.
- Node/VM benchmark was much slower (mean 26.537 ms); it is not representative of the measured browser result.
- Liquid visuals, dry-fill densities, granular discharge, mixtures and non-water content mass are not implemented by this change.
- Arbitrary nonuniform scale and complex parent transforms are outside the verified integration scope.


### Tray overflow: verified worktree update
- Added js/systems/tray-spill.js after bucket-spill.js.
- Automatic overflow supports the ordinary tray and cut canisters using approximate rectangular cavities and actual orientation.
- The final positive residue is transferred rather than silently discarded; an empty container clears liquidType.
- _tray_spill_test.js: 31 checks passed, including retention, handler volume accounting, held-container exclusion and receiver failure.
- Manual Yandex Browser test: ordinary tray received 1 litre of test water and was inverted by script; it emptied and produced a real water spill.
- Observed spill volume was 0.7928124896 litres after elapsed gameplay. Evaporation was active; exact end-to-end conservation was not measured.
- Cut-canister overflow is verified by isolated tests only. Natural tipping was not verified by the manual inversion test.
- Compatibility: support regression PASS, bucket overflow 48 checks PASS, v6 PASS; v5 failed G only (roll asleep 16/17, y=0.294, still=0).
- Physical content mass, liquid COM, tilted liquid rendering, granular pouring and mixing remain outside this change.


### Support and bucket overflow: verified worktree update
- Sleeping bodies record one support and wake if it is removed, carried, moved, rotated or scaled; this is not a full contact graph.
- Empty contact patches no longer create an artificial tipping pivot.
- Elevated lying-body overhang uses a limited next-face 90-degree fallback within the existing animated tipping model; not a general rigid-body solver.
- Tray visual refresh wakes only when fill or liquid kind changes. A filled tray was verified to sleep with visual refresh every frame.
- Bucket starts with upright=true so the first F toggles it onto its side.
- bucket-spill.js is connected after containers.js; the legacy automatic bucket drain defers to it. Canister drainage is unchanged.
- Bucket retention uses approximate interior geometry and declared gameplay capacity; overflow transfers to growSpill. No sloshing, physical liquid mass or tilted liquid-surface rendering is implemented.
- Manual Yandex Browser check: bucket placed on its side drains and produces a visible spill.
- Tests: _physics_support_test.js passed; _bucket_spill_test.js 48 checks passed; _material_content_test.js 27 checks passed.
- Latest single regression batch: audit PASS; v2 PASS; v3 PASS; v4 PASS; v5 FAIL (G only); v6 PASS.
- v5 G remains unresolved: wallpaper_roll y=0.306 still=0, 16/17 asleep. In this batch one body was already awake at D, before pile scenario E; the issue is not demonstrated to be exclusive to the pile.
- container-model.js and material-content.js are not connected to gameplay. Material inventory supports mass accounting only; no granular pouring, piles, recipes or curing yet.
- Real spill-volume conservation including evaporation has not been measured by the manual check; the automated handler test uses a receiving ledger.
- Changes in this entry have not yet been committed or pushed.


### 2026-12-04 (placement, stroke metadata, final regression)
- Precise placement lives in `js/systems/placement.js`, loaded after hooks and before wet-sync/hands.
- Stack placement fix (reported 2026-12-01): clamp preview XZ inside the support AABB so the placed origin can find support; floor is not clamped.
- Stroke label failure: Hooks can return ragwipe, absent from STROKE_KINDS. Hint/HUD now resolve hook metadata with safe fallbacks; ragwipe has label/done metadata. Falsy actions are skipped defensively.
- Corrected lying roll rotation to qYaw * qZ; suppress E/Q repeats until release after commit/cancel and clear suppression on keyup.
- v6 J verifies a 90-degree horizontal roll-axis turn, Q/E consumed events and release reset. These are synthetic DOM keyboard events, not CDP keyboard input.
- Final validation: normalize PASS; syntax checks PASS for 9 changed/new JS files; audit 1/1; v2 5/5; v3 5/5; v4 5/5; v5 4/5; expanded v6 5/5.
- Only failure: v5 run 5, G, wallpaper_roll 16/17 asleep (y=0.293, still=0). Cause unknown. A single still=0 observation does not prove a reset every frame. No baseline attribution or probability estimate is established.
- This batch is NOT fully green. Test tolerances were not relaxed. Physics sleep debugging is deferred as a separate issue.
- Allocation checks count selected THREE constructors only; they do not prove zero total heap allocations in placement.
- No commit or push performed as part of this documentation update.
### 2026-11-30 (физика: шаг 4 — единая краевая модель, сон рулона, чистота)
> ⚠️ Шаги 3–4 объединены в коммите `cb0aeab`, история не переписывалась (интерактивный rebase не делался).
- ✅ `supportMargin(cm, patch)`: единая модель опоры (hullEdgeDist для полигона, `min(along-0.02, 0.02-|dperp|)` для ребра); `applyTipping` использует `margin` вместо констант `0.02/0.005`
- ✅ `wallpaper_roll` засыпает: снапшот `cur = tiltT` при `dTilt < 1e-4` + обновление `_watchQ` из `updatePlankPhysics` → убран конфликт с стражем ориентации; G: 17/17 спят
- ✅ Тест L: добавлена вторая метрика `max |Δугла| за кадр < 2.0°`; обновлён `.gitignore` (`_tmp_*`), `PROJECT_CONTEXT.md`
- ✅ Регрессия v5: все 19 проверок зелёные
- ✅ Инструментарий в `tools/` (tracked): `normalize.js` (BOM+CRLF, пути через `ROOT=__dirname/..`), `prof-alloc.js` (замер аллокаций, критерий G), `baseline-physics.js`. Удалена одноразовая диагностика (все `_diag_*`, `_sleep_test.js`); `_diag_*` добавлен в `.gitignore`

### 2026-11-28 (физика: шаг 2 — критерий опоры, solver, sleeping)
- ✅ `findSupport(x,z,startY,self,maxDist,maxY)`: критерий опоры по AABB (`maxY`), guard перекрытия AABB кандидата, фильтр декалей (`spill`); кламп `y>2.8` заменён потолком комнаты
- ✅ `applyGravityToTools`: посадка на опору и пол по фактическому низу AABB (а не `restY`) — устранена осцилляция «гравитация ↔ clampAllItems»; `clampAllItems`, `blocksMove`, `detachToolToGround` согласованы по AABB
- ✅ `physicalTypes` += `knife`, `tape_measure`; `geoms.knife {radius:0.12,topY:0.05}`, `geoms.tape_measure {radius:0.08,topY:0.1}`
- ✅ `separateItems`: 6 проходов, ранний выход при сумме < 1e-3, ось минимума проникновения, доли по массе (статика = Infinity), по Y верхний вверх, «тяжёлый/равный на лёгком не висит» → XZ, `wakeItem` при сдвиге >1e-4, кэш `_aabb` спящих, пул Box3
- ✅ `js/game.js`: в loop после `applyGravityToTools` → `separateItems(); clampAllItems();`; из `resolveFurnitureXZ` убран `clampAllItems`; `applyTipping`/`resolveCollisionsXZ` не подключены (шаг 3)
- ✅ `wakeItem` на колесо/F/постановку (hands.js)
- ✅ 2.6: `containers.js` (`isLying`/`neckWorld`/`new Box3`) и `hands.js` (`radius`) переведены на пулы — 0 Vector3/Box3/Quaternion за кадр в покое
- ✅ Новый `_cdp_test_v5_physics.js` (A–G): 0 пересечений AABB, 0 ниже опоры, 0 за границами, 17/17 спят и не двигаются, куча 5 в точку → 0 пересечений и все на полу, нож/рулетка падают и спят, аллокации 0/0/0
- ✅ Регрессия: v2 16/16, v3 13/13, v4 11/11; `_audit_test.js` 16/17 (отказ «updateWetness извлечён» — баг regex теста: ищет `\n`, файл в CRLF)
- ✅ BOM + CRLF для renderer.js/containers.js/hands.js/game.js и CDP-тестов

### 2026-11-27 (документация)
- ✅ docs: устранены противоречия дыр/истории, актуализирован порядок скриптов, добавлены разделы Регрессия и Hooks API
- ✅ Из «Известных дыр v2» убраны 4 пункта, дублировавшие историю 2026-11-20 (фантом-размещение, пресеты резки, G-скомкивание, таймер высыхания) — остались в «Планах развития»
- ✅ Порядок скриптов сверен с `index.html` (строки 63–92): `three.min.js` первым, `wet-sync.js` до `itemstate.js` (намеренно), `hooks.js` после `game.js`
- ✅ GameData: `ragWet`/`ragDirty` помечены как производные (только чтение); источник истины `IS.state().wet/.dirt`
- ✅ Правила: новая фича = файл в `js/systems/` + Hooks + строка в `index.html`; фикс = точечная правка в монолите; запрет мутировать общий материал; `playCanSound` в `window`
- ✅ Патчи: 45 легаси-файлов в `_archive/` (gitignored), удалены коммитом `71cd9ab`, восстановление `git show b45c3a1:patch_имя.js`
- ✅ Добавлены разделы «Регрессия» (17 + 16 + 13 + 11 проверок) и «Hooks API» (реальные сигнатуры из `js/core/hooks.js`)
- ⚠️ Уточнение по коду: `KeyG` в `js/` не найден, `startGhost`/`updateGhost` определены, но не вызываются, пресетов резки нет — эти механики числятся в «Планах развития», а не в дырах

### 2026-11-22 (ночь, руки + влага: комплексный фикс)
- ✅ hands.js: устранён `m.scale.setScalar(sc)` до объявления `sc` (масштаб = NaN → предмет в руке невидим)
- ✅ hands.js: `radius()` не кэширует NaN/Infinity; при взятии сбрасываются `_vmR`/`_vmScale`, битый scale нормализуется
- ✅ itemstate.js: паспорт инструмента берётся по `toolName`, а не по `type` («tool») — тряпка/валик снова впитывающие, с материалом и влагой
- ✅ hooks.js: `moved` для предметов без UV считается по точке попадания (`hit.point`), проход по предмету больше не «стоит на месте»
- ✅ rag.js: мокрая тряпка реально смачивает сухие впитывающие предметы (отдаёт влагу через `IS.addWet`, сама сохнет); бумага мочится, но не вытирается насухо
- ✅ rag.js: поверхности/обои тряпкой только вытираются (смачивание — валиком), как и было задумано
- ✅ renderer.js: `tintWetProp` клонирует общий материал перед затемнением (не темнит чужие объекты)
- ✅ game.js: `paintRoller` синхронизирует базовый цвет `_bc` — затемнение от влаги считается от цвета состава
- ✅ game.js: прогресс-бар снова работает — `confirmMenu` не сбрасывает `keys.e`; `updateProcess` отменяет процесс только после реального удержания (`armed`)
- ✅ Проверено смоук-тестами (Node + настоящий THREE r128): 13 проверок рук, 17 проверок влаги — все зелёные

### 2026-11-25 (интеграционный аудит)
- ✅ `tintWetProp` исправлен: материал клонируется при **каждом** первом вызове для объекта (не только при коллизии `_wetOwner`), общий материал больше не мутируется
- ✅ `game.js`: убраны `data.ragWet = true` из stroke-процессов («dry» и dabAtTarget) — флаг больше не вызывал ложный фронт-триггер wet-sync
- ✅ `game.js`: действия «Намочить тряпку» и «Постирать тряпку» теперь напрямую вызывают `IS.addWet` / устанавливают `s.wet = 0.85` (флаг + влажность)
- ✅ `wet-sync.js`: убрана фронт-логика для тряпки (`D.ragWet && !prev.ragWet → addWet`); флаг `ragWet` теперь только производная от `rs.wet > 0.15`
- ✅ `wet-sync.js`: сброс влаги валика при `charge=0` теперь только по фронту спада (`prev > 0 && now === 0`), замачивание при нуле сохраняет влагу
- ✅ `wet-sync.js`: валик с `rollerState="water"` (смочен под краном) не сбрасывает влагу при нулевом заряде
- ✅ `containers.js`: `playCanSound` вынесена в `window.playCanSound` — больше нет `ReferenceError` при взятии канистры
- ✅ `game.js`: `updateRollerVisual` синхронизирует `_bc` (базовый цвет состава) — затемнение от влаги считается от правильного цвета
- ✅ **CDP v2**: 15/15 — изоляция материалов, двойное намокание, намокание предмета, соседний объект не меняет цвет, передача влаги тряпкой, влага не восстанавливается, валик water не сбрасывается, 5 инструментов в руках, NaN-чистота, возврат в сцену
- ✅ **CDP v3**: 11/11 — производительность (100 циклов: материалов 74→74, детей 36→36, объектов 32→32), высыхание, цвет валика после высыхания = базовый, обе руки видны, ходьба/поворот без NaN, работа с поверхностью без NaN
- ✅ **CDP v4**: 10/10 — все типы предметов (bucket/knife/tape_measure/primer_can/tray), переключение 5 инструментов, темнеет при намокании, предмет намокает от тряпки, IS.wet == ud.wetness, синхронно, цвет валика по составу, процесс «Намочить тряпку», процесс «Постирать тряпку», отжим не восстанавливает влагу
- ✅ **Unit-тест**: 17/17 — сохнет, ragWet не добавляет влагу сам, тряпка отдала влагу, предмет намок, валик после заряда сухой, замачивание при нуле сохраняет, скорость сушки не двойная, updateWetness не сушит предметы
- ⚠️ «Блеск и roughness» не реализованы: проект использует MeshLambertMaterial (r128) — у него нет roughness/specular. Визуальный эффект влаги = затемнение цвета + полупрозрачный wet layer (CanvasTexture, opacity)
- ⚠️ 5 патчей (patch_game_interaction.js, patch_renderer_room.js и др.) — устаревшие снимки (817/280/619 строк) без единого современного метода (Hooks/IS/wet-sync/rollerCharge). Не запускались, не подключены. При запуске перезапишут файлы своим содержимым — **не запускать**.

### 2026-11-22 (ночь, офлайн-библиотека)
- ✅ Three.js перенесён локально: `js/lib/three.min.js` (r128, REVISION=128) вместо `https://unpkg.com/...` — игра работает без интернета/DNS
- ✅ Исправлен каскад `THREE is not defined` в renderer.js/game.js и производные `detachToolToGround`/`attachToolToHand` в hands.js/fixes.js
- ✅ Заглушка favicon (`<link rel="icon" href="data:,">`) — убран 404 из консоли
- ⚠️ `patch_b1_fluids.js` при запуске вернёт CDN-ссылку в index.html — после прогона патча проверять строку подключения three.js

### 2026-11-22 (ночь, фиксы)
- ✅ Убрано дублирование «Информация о предмете» в меню: из hooks.js удалена обёртка `getContextActions`, которая повторно добавляла хук-действия после дедупа в game.js
- ✅ wet-sync.js: единый источник влаги — синхронизация `ud.wetness` (пишут проходы) и `IS.state().wet` (читают rag/soak/HUD). Валик и тряпка снова намокают
- ✅ `IS.wetOf` читает и `s.wet`, и `ud.wetness` (fallback) — рассинхрон устранён
- ✅ Флаги `ragWet`/`rollerCharge` превращаются в настоящую влагу предмета (намочить/постирать/пропитать)
- ✅ Синхронизация двусторонняя: намокание не затирается, отжим/протирка не отстают по затемнению материала

### 2026-11-22 (полный день)
- ✅ v2: пересборка на модульную архитектуру (core/, defs/, systems/, render/, ui/, world/)
- ✅ Ядро: constants, events, keys, utils, EventBus, debug
- ✅ defs: items, materials, reactions
- ✅ B1: жидкости и контекстные действия (кран, ведро, канистры с крышками, ванночка, пропитка валика)
- ✅ C1: механика прохода мышью (ЛКМ + движение), покрытие по сетке 32×32, заряд валика, шорох
- ✅ D1: вход в игру, трекер задач, обратная связь (частицы, кольцо контакта)
- ✅ E1: физика влаги (насыщение, стекание, высыхание по материалу, лужи с объёмом)
- ✅ F: хуки расширения (hooks.js) — новые фичи без правок game.js/renderer.js
- ✅ itemstate: паспорт, износ, циклы, влага, грязь у каждого предмета
- ✅ rag: тряпка (насыщение, протирание, отжим куда выберешь)
- ✅ soak: загрязнение валика, замачивание, валик внутри ванночки
- ✅ G: руки и хват (визуал предмета в руке, покачивание, колесо по массе, F, I)
- ✅ H: жидкости, тара, следы (уровень в ведре, капли, мусор в мешке, следы обуви)
- ✅ J: слив канистры и палитра жидкостей (вода прозрачная, грунтовка белая, клей янтарный)
- ✅ Q: крышка как отдельный физический объект (отлетает, пинается, теряется)
- ✅ Контейнеры: вытекание из лёжащей тары, разрез канистры ножом, хранение инструментов
- ⚠️ Временное решение: кулдаун 300 мс после взятия предмета (меню не горит)
- ⚠️ Q: короткое/удержание — требует доработки UX

### 2026-11-21
- ✅ Поклейка обоев на стену (кусок с клеем → стена, проверка грунтовки)
- ✅ Система грунтовки: primed 0..1, >=0.7 безопасно, <0.7 риск отслоения
- ✅ Намазывание куска клеем валиком на полу
- ✅ Отслоение приклеенных кусков (fallsAt + 50% через 15–30 сек)
- ✅ Соскальзывание куска без клея

### 2026-11-20
- ✅ Перенос материалов, меню резки, тряпка, ванночка, физика 2.0, фантом-размещение, колесо мыши, скомкивание, разрез пополам, рулетка, проливы, замачивание рулона, Tab-swap

### 2026-11-19
- ✅ Высыхание инструментов, быстрая зарядка R, переливание канистр, рулоны + нож, рулетка, проливы

### 2026-11-18
- ✅ База снятия обоев, подметание и мусор, вынос мешка, физика, ведро и умывальник

## Регрессия

### Latest measured batch: 2026-12-04 (local machine date)
| Test | Passed runs |
| --- | --- |
| normalize / changed-new JS syntax | PASS / PASS |
| audit | 1/1 |
| v2 | 5/5 |
| v3 | 5/5 |
| v4 | 5/5 |
| v5 | 4/5; run 5 failed G (roll sleep) |
| v6 placement, including J | 5/5 |

`node _cdp_test_v6_placement.js`: AABB placement, rejected commits, stack support, cancellation, selected THREE constructor counts, physical invariants, roll yaw and E/Q event suppression.

The all-green requirement below remains the target; this batch does not meet it because of the recorded v5 G failure.
Автотесты (гонять **перед каждым коммитом**, все проверки должны быть зелёными):

| Файл | Команда | Проверок | Что покрывает |
| --- | --- | --- | --- |
| `_audit_test.js` | `node _audit_test.js` | 17 | Node + настоящий THREE r128: сушка, `ragWet` не добавляет влагу сам, передача влаги тряпкой, намокание предмета, валик после заряда, замачивание при нуле, скорость сушки, `updateWetness` не сушит предметы, грязь из флага |
| `_cdp_test_v2.js` | `node _cdp_test_v2.js` | 16 | Изоляция материалов (`tintWetProp`), двойное намокание, соседний объект не меняет цвет, влага не восстанавливается, `rollerState="water"` не сбрасывается, 5 инструментов в руках, NaN-чистота, возврат в сцену |
| `_cdp_test_v3.js` | `node _cdp_test_v3.js` | 13 | Производительность (100 циклов: материалов/детей/объектов не растёт), высыхание, цвет валика после высыхания = базовый, обе руки видны, ходьба/поворот без NaN, работа с поверхностью без NaN |
| `_cdp_test_v4.js` | `node _cdp_test_v4.js` | 11 | Все типы предметов (bucket/knife/tape_measure/primer_can/tray), переключение 5 инструментов, затемнение при намокании, `IS.wet == ud.wetness`, цвет валика по составу, процессы «Намочить/Постирать тряпку», отжим не восстанавливает влагу, ошибки консоли |
| `_cdp_test_v5_physics.js` | `node _cdp_test_v5_physics.js` | 34 | Физика: 0 пересечений AABB и 0 ниже опоры после 300 кадров, 0 за границами комнаты, 17/17 спят и не двигаются, куча 5 в точку → 0 пересечений и все на полу, нож/рулетка падают и спят, аллокации 0 vec3/Box3/Quaternion за кадр, ЦМ канистры смещается при наклоне, ось падения горизонтальна, пятно обрезано опорой, полная канистра устойчивее пустой (краевая модель margin), на границе устойчивости max |Δугла| за кадр < 2.0° |

Инструменты (папка `tools/`, запуск **из корня**):

| Файл | Команда | Назначение |
| --- | --- | --- |
| `tools/normalize.js` | `node tools/normalize.js` | UTF-8 BOM + CRLF для `renderer.js`, `containers.js`, `hands.js`, `game.js`, всех CDP-тестов. Самопроверка ЧЕК/ОТКАЗ. **Гонять перед каждым коммитом.** |
| `tools/prof-alloc.js` | `node tools/prof-alloc.js` | Замер аллокаций THREE-объектов за 100 кадров в покое + топ источников (стек). Критерий G (0 Box3/Quaternion, < 10 Vector3/кадр). Требует запущенный Chrome CDP. |
| `tools/baseline-physics.js` | `node tools/baseline-physics.js` | Снимок физики ДО фикса (пересечения, ниже опоры, за границами, движение в покое, аллокации, наличие методов). Требует запущенный Chrome CDP. |

CDP-тесты требуют запущенного headless Chrome с отладочным портом:
```
"C:/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --remote-debugging-port=9222 --disable-gpu --window-size=1280,800 --user-data-dir="E:/SamSebeProrab_v2/.chrome-cdp" "file:///E:/SamSebeProrab_v2/index.html"
```
- `WS`-адрес (`ws://127.0.0.1:9222/devtools/page/<ID>`) прописан в начале каждого `_cdp_test_vN.js`; **ID страницы меняется при каждом запуске Chrome** — взять актуальный из `http://127.0.0.1:9222/json`.
- Профиль `.chrome-cdp/` в `.gitignore` — в репозиторий не попадает, удалять не нужно.
- `docs/REGRESSION.md` — ручной чек-лист (базовая функциональность, Модуль 1, UI) для проверки глазами после крупных правок.

## Hooks API
Шина расширения: `js/core/hooks.js`, глобальный объект `window.Hooks`. Подключается после `game.js` и `renderer.js`; монтирует свои обёртки один раз (`GL.__hooked`).

Регистрация:
- `Hooks.onFrame(f)` — `f(dt)` вызывается каждый кадр после `GameLogic.loop`; `dt` в секундах (≤ 0.1).
- `Hooks.onAction(f)` — `f(obj, userData)` → массив действий или `null`. Действие: `{id, label, icon, run, disabled, reason, duration, progress, onTick(dt), onDone, autoDone(), onCancel}`. Дедуп по `id || label` (нижний регистр); первое совпадение побеждает.
- `Hooks.onInfo(f)` — `f(obj, userData)` → массив `[{k, v}]` для карточки предмета (I). Результаты всех хуков конкатенируются.
- `Hooks.onHint(f)` — `f(obj, userData)` → строка подсказки или `null`; **первый не-null побеждает**, иначе работает штатный `buildHint`.
- `Hooks.registerStroke(d)` — регистрирует инструмент-проход. `d = {id, match(ud, obj) → bool, update(ctx), dab(ctx), canStart(obj, ud, game) → bool}`. `update`/`dab` получают `ctx` (см. ниже). `matchStroke` возвращает первый подходящий `id`, `strokeKindFor` отдаёт его вместо штатного.
- `Hooks.strokeDef(id)` — определение прохода по `id` (`undefined`, если не зарегистрирован).
- `Hooks.runFrame(dt)` — прогон всех `onFrame` (вызывается из обёртки `loop`).
- `Hooks.actions(o, u)` / `Hooks.info(o, u)` / `Hooks.hint(o, u)` / `Hooks.matchStroke(u, o)` — агрегаторы, вызываются монолитами.

`ctx` (объект прохода, `makeCtx`):
```
{ game, R, obj, ud, hit, uv, moved, delta, s,
  end(), hint(t), hud(pct, res, tip, title), fx(kind, n), ring(kind, moving), sound(kind, speed) }
```
- `moved` — смещение по UV (для предметов без UV — по `hit.point`), `delta` — секунды с прошлого кадра.
- `hud(...)` заполняет верхнюю панель прохода; `fx` — частицы, `ring` — кольцо контакта, `sound` — шум инструмента.
- Обёрнуты: `loop`, `getContextActions`, `buildHint`, `strokeKindFor`, `beginStroke`, `updateStroke`, `renderStrokeHUD`, `dabAtTarget`, `describeTarget`.

## Планы развития
Ближайшие задачи:
1. Доработать UX меню предметов в руке (атомарность действий без кулдауна)
2. Доработать Q: короткое/удержание — чёткое разделение броска и размещения
3. Закрыть дыры v2 (таймер высыхания, G-скомкивание, меню резки)
4. Модуль 2: окна (замер, сборка рамы, занос, клинья, пена, откосы)
Долгосрочные цели:
Разглаживание обоев, шпаклёвка, состояние игрока (пыль, простуда, СИЗ), электрика, прогрессия (соло → бригада), экономика и магазин, сохранения (localStorage/Firebase), звуки (ASMR).

## Правила для ИИ-ассистента
Критические:
- **ЗАПРЕЩЕНЫ** PowerShell Set-Content / Out-File / .Replace() / echo >> — ломают кодировку. Правки через node-скрипт с самопроверкой: после записи читать файл обратно и печатать ЧЕК/ОТКАЗ.
- Изменение >15 строк или новый файл — полный контент файла или скрипт-генератор. Скрипты не должны дублировать методы и данные.
- **Новая фича** → файл в `js/systems/` + Hooks + строка в `index.html`.
- **Фикс существующего** → точечная правка внутри объекта `GameLogic`/`GameRenderer`, перед закрывающей `};`. Новые методы в монолиты не добавляем.
- Поля рук строго `rightHand` / `leftHand`.
- Кодировка: UTF-8 с BOM для файлов с кириллицей.
- После каждой правки: `node --check` по изменённому файлу.
- Не трогать файлы вне задачи.
- **Не мутировать общий материал** — клонировать перед затемнением/влажностью (`tintWetProp`).
- `playCanSound` живёт в `window`, не в IIFE `GameLogic`.
- **Временные файлы агентов** — префикс `_tmp_` (скрипты диагностики, сниппеты, патчи). Не коммитить: `_tmp_*` в `.gitignore`; удалять сразу после использования.
- **Антипаттерн сглаживания позы:** экспоненциальное сглаживание (`cur += (target-cur)*k*dt`) без снапа к цели + страж ориентации (`_watchQ`, возвращает эталонный кватернион) = замкнутый цикл «кватернион → ось → опоры → целевая поза → кватернион»: `cur` асимптотически стремится к цели, никогда не достигает её точно, quaternion пересчитывается каждый кадр, `_updateSleep` видит `dq > 1e-4` — предмет **никогда не засыпает**. Сглаживание обязано снапать `cur = target` при `|Δ| < 1e-4` и синхронизировать эталон стража (`_watchQ.copy(...)` без аллокаций).
- **Постоянные инструменты** — в `tools/` (tracked), запуск из корня (`node tools/...`). Одноразовая диагностика — `_diag_*` / `_tmp_*`, в `.gitignore`, не коммитить.
Архитектурные:
- Правая рука = активный инструмент (getTool читает rightHand).
- Подсказки строятся в buildHint() по паре (тип объекта + инструмент).
- Запрещены: new THREE.Vector3() в цикле на кадр, вложенные requestAnimationFrame.
- ВСЁ КАК В ЖИЗНИ: у каждого объекта есть состояние, действие доступно только при выполненных условиях, длительные операции через удержание E с прогресс-баром.
Протокол KODA:
- Прочитать файл целиком перед правкой; показать diff до применения; одна задача = один коммит; после — node --check, git commit, обновление этого файла.

## Как обновлять этот файл
После каждого внедрения: добавить запись в «Историю изменений» (дата + список ✅), перенести пункты `- [ ]` → `- [x]` в «Реализованных механиках», обновить «Управление» и «Состояние игры» при новых полях/клавишах, закрыть дыры в списке «Известные дыры v2». Старые записи истории НЕ удалять.

Последнее обновление: 2026-12-04
Текущий статус: v2 играбелен (Модуль 1 ✅, Модуль 1.5 🟡, физика влаги ✅, хуки ✅). Следующие шаги: доработка UX меню предметов в руке, закрытие дыр v2, Модуль 2 (окна).