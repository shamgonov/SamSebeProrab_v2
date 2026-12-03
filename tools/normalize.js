/* Нормализация файлов проекта: UTF-8 BOM + CRLF. Самопроверка: ЧЕК/ОТКАЗ. */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

const files = [
    'js/render/renderer.js',
    'js/systems/placement.js',
    'js/systems/containers.js',
    'js/systems/hands.js',
    'js/game.js',
    '_cdp_test_v2.js',
    '_cdp_test_v3.js',
    '_cdp_test_v4.js',
    '_cdp_test_v5_physics.js',
    '_cdp_test_v6_placement.js',
    'tools/baseline-physics.js',
    'tools/normalize.js',
    'tools/prof-alloc.js'
];

let fail = 0;
for (const rel of files) {
    const p = path.join(ROOT, rel);
    if (!fs.existsSync(p)) { console.log('ОТКАЗ ' + rel + ': файл не найден'); fail++; continue; }
    let buf = fs.readFileSync(p);
    const hadBom = buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF;
    let text = buf.toString('utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    // \r\n -> \n, затем \n -> \r\n (идемпотентно)
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
    const out = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(text, 'utf8')]);
    fs.writeFileSync(p, out);
    // самопроверка: читаем заново
    const chk = fs.readFileSync(p);
    const bomOk = chk.length >= 3 && chk[0] === 0xEF && chk[1] === 0xBB && chk[2] === 0xBF;
    const s = chk.toString('utf8');
    const lfOnly = /(^|[^\r])\n/.test(s.slice(1));
    const crlfOk = !lfOnly;
    const validUtf8 = Buffer.from(s, 'utf8').equals(chk);
    if (bomOk && crlfOk && validUtf8) {
        console.log('ЧЕК   ' + rel + ': BOM=' + bomOk + ' CRLF=' + crlfOk + ' UTF-8=' + validUtf8 + (hadBom ? '' : ' (BOM добавлен)'));
    } else {
        console.log('ОТКАЗ ' + rel + ': BOM=' + bomOk + ' CRLF=' + crlfOk + ' UTF-8=' + validUtf8);
        fail++;
    }
}
console.log('\nИтог: ' + (fail === 0 ? 'все файлы нормализованы' : fail + ' файлов с проблемами'));
process.exit(fail ? 1 : 0);
