// Build the standalone login page into dist/ for Bolt.new / static publishing.
// Zero dependencies; keeps root login files as the single source of truth.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const files = [
  'index.html',
  'login.css',
  'login.js',
  'config.js',
  'supabase-adapter.js',
  'brand-logo.svg',
];

fs.mkdirSync(dist, { recursive: true });
for (const f of files) {
  const src = path.join(root, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dist, f));
}
console.log('Built standalone login into dist/ (' + files.length + ' files)');
