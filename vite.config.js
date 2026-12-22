import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const webAssets = fileURLToPath(new URL('./tools/web_assets', import.meta.url));
const dist = fileURLToPath(new URL('./dist', import.meta.url));

export default defineConfig({
  root: webAssets,
  // The pages are plain HTML/CSS/JS written for same-origin serving
  // (/login.css, /brand-logo.svg, /api/*), so ship them as-is.
  publicDir: webAssets,
  build: {
    outDir: dist,
    emptyOutDir: true,
    rollupOptions: {
      input: [
        `${webAssets}/index.html`,
        `${webAssets}/login.html`,
        `${webAssets}/cp-9f3k2/index.html`,
      ],
    },
  },
  server: {
    host: true,
  },
});
