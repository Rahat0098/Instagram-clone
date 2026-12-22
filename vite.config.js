import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';

const webAssets = fileURLToPath(new URL('./tools/web_assets', import.meta.url));
const dist = fileURLToPath(new URL('./dist', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const supabaseUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL || '';
  const apiBase = supabaseUrl ? `${supabaseUrl}/functions/v1/app-api` : '';
  return {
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
        `${webAssets}/inside-rahat-admin/index.html`,
      ],
    },
  },
  plugins: [{
    name: 'inject-reellens-api-base',
    transformIndexHtml(html) {
      return html.replaceAll('__REEL_LENS_API_VALUE__', apiBase);
    },
  }],
  server: {
    host: true,
  },
  };
});

