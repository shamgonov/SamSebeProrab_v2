const fs = require('fs'), path = require('path');

const sysDir = path.join('js', 'systems');
const files = fs.readdirSync(sysDir).filter(x => x.endsWith('.js'));

console.log('🔍 Ищу "Информация о предмете" во всех файлах:\n');

files.forEach(fn => {
  const content = fs.readFileSync(path.join(sysDir, fn), 'utf8');
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    if (line.includes('Информация о предмете')) {
      console.log(`📄 ${fn}:${idx + 1}`);
      console.log(`   ${line.trim()}\n`);
    }
  });
});

console.log('🔍 Проверяю hooks.js на дедуп:\n');
const hooks = fs.readFileSync('js/core/hooks.js', 'utf8');
if (hooks.includes('seen[key]')) {
  console.log('✅ Дедуп в hooks.js есть');
  const match = hooks.match(/actions: function[\s\S]*?return r;\s*\}/);
  if (match) console.log('\nТекущий код actions:\n' + match[0]);
} else {
  console.log('❌ Дедуп в hooks.js НЕ найден');
}