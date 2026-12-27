// Keep the standalone root login entry and the website's /login files identical.
// Run: npm run sync-login
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const pairs = [
  ['index.html', 'login.html'],
  ['login.css', 'login.css'],
  ['login.js', 'login.js'],
  ['brand-logo.svg', 'brand-logo.svg'],
  ['config.js', 'config.js'],
  ['supabase-adapter.js', 'supabase-adapter.js'],
];
for (const [src, dst] of pairs) {
  fs.copyFileSync(path.join(root, src), path.join(root, 'public', dst));
}
console.log('Synced standalone login -> public/login.* (' + pairs.length + ' files)');
