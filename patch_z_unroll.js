const fs = require('fs'), { execSync } = require('child_process');
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

let u = rd('js/systems/unroll.js');

// Исправляем GL.camera → R.camera
u = u.replace(
  'GL.camera.getWorldDirection(forward);',
  'R.camera.getWorldDirection(forward);'
);
u = u.replace(
  'var pos = GL.camera.position.clone().addScaledVector(forward, 1.5);',
  'var pos = R.camera.position.clone().addScaledVector(forward, 1.5);'
);

wr('js/systems/unroll.js', u);

try { execSync('"' + process.execPath + '" --check js/systems/unroll.js"'); console.log('✅ ЧЕК unroll.js'); } catch (e) { console.log('❌ синтаксис'); }

const u2 = rd('js/systems/unroll.js');
if (u2.includes('R.camera.getWorldDirection')) {
  console.log('✅ ЧЕК: camera исправлен');
} else {
  console.log('❌ ОТКАЗ: camera не исправлен');
}

console.log('\n🎉 Готово. Ctrl+Shift+R. Ошибки [hook act #4] исчезнут.');