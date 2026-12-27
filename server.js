// Local preview server for the cleaned Instagram-clone website.
// Serves static assets, demo API responses, Apify-backed username lookup,
// and an Instagram CDN media proxy. Everything stays local to this device.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 8787);
const ROOT = __dirname;
const TMP = '/data/user/0/ai.antigem/files/usr/tmp/opencode';
const KEY_FILE = path.join(TMP, 'apify_key.txt');
const CACHE_FILE = path.join(TMP, 'apify_cache.json');
const CURRENT_FILE = path.join(TMP, 'apify_current.json');
const FEED_POOL_FILE = path.join(TMP, 'apify_feed_pool.json');
const FEED_POOL_TTL = 3 * 60 * 60 * 1000;
const FEED_USERS = ['natgeo', 'leomessi', 'cristiano', 'nasa', 'instagram', 'spacex', 'virat.kohli', 'bbc'];
const FEED_POSTS_LIMIT = Number(process.env.APIFY_FEED_POSTS_LIMIT || 8);
const POSTS_LIMIT = Number(process.env.APIFY_POSTS_LIMIT || 30);
const POST_DETAIL_LEVEL = process.env.APIFY_DETAIL_LEVEL || 'basicData';
const CACHE_TTL_MS = 30 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4',
};

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, PATCH, PUT, DELETE',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function json(res, status, obj) {
  send(res, status, JSON.stringify(obj));
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

function writeJson(file, obj) {
  try { fs.writeFileSync(file, JSON.stringify(obj), { mode: 0o600 }); } catch (e) {}
}

const FUTURE = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();

const LEGACY_ASSETS = {
  '/__l5e/assets-v1/c92c8765-c77a-4d9d-a69d-992e0f29c436/ig-wordmark.png': 'ig-wordmark.svg',
  '/__l5e/assets-v1/bd6459d3-8935-45d0-b05c-04d5304029c5/imangadzhi.jpg': 'thumbnails/thumb-1.png',
  '/__l5e/assets-v1/c5e2517a-0a35-4139-a671-823de7979cca/mambafx.jpg': 'thumbnails/thumb-4.png',
  '/__l5e/assets-v1/ac7aa320-064c-4c2c-88da-a7a42d9dac66/whop.jpg': 'thumbnails/thumb-5.png',
  '/__l5e/assets-v1/f4acc308-02a1-4d88-ac3f-a06f643ba5f1/brezscales.jpg': 'thumbnails/thumb-6.png',
};

const THUMBS = ['/thumbnails/thumb-1.png', '/thumbnails/thumb-4.png', '/thumbnails/thumb-5.png', '/thumbnails/thumb-6.png'];
const DEMO_ACCOUNTS = [
  'leomessi', 'cristiano', 'virat.kohli', 'lelepons', 'mostlysane',
  'jannatzubair29', 'anushkasen0408', 'bhuvan.bam22', 'avneetkaur_13', 'theclips.agency',
].map((name, idx) => ({
  profile: {
    username: name,
    fullName: name.replace(/[._]/g, ' '),
    avatarUrl: idx % 3 === 0 ? '/profile-pic.png' : THUMBS[idx % THUMBS.length],
    isVerified: idx < 4,
  },
  posts: Array.from({ length: 6 }, (_, i) => ({
    id: `${name}_${i}`,
    thumbnail: THUMBS[(idx + i) % THUMBS.length],
    caption: `${name} — post #${i + 1}`,
    likes: 1200 + idx * 340 + i * 97,
    comments: 24 + i * 7,
    takenAt: Math.floor(Date.now() / 1000) - (idx * 13 + i) * 3600,
  })),
  reels: [],
}));

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function apifyDataset(token, runId) {
  const r = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${encodeURIComponent(token)}`);
  const j = await r.json();
  const status = j.data && j.data.status;
  if (['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(status)) {
    if (status !== 'SUCCEEDED') throw new Error('Apify run ' + status);
    const ds = await fetch(`https://api.apify.com/v2/datasets/${j.data.defaultDatasetId}/items?token=${encodeURIComponent(token)}&format=json`);
    return await ds.json();
  }
  return null;
}

async function apifyRun(actor, token, input) {
  const r = await fetch(`https://api.apify.com/v2/acts/${actor}/runs?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const j = await r.json();
  if (!j.data || !j.data.id) throw new Error(j.error ? j.error.message : 'Apify run failed to start');
  const runId = j.data.id;
  for (let i = 0; i < 45; i++) {
    const items = await apifyDataset(token, runId);
    if (items) return items;
    await sleep(2000);
  }
  throw new Error('Apify run timed out');
}

function toAppPost(p) {
  const thumb = p.displayUrl || (p.images && p.images[0]) || '';
  return {
    id: p.id || p.shortCode,
    thumbnail: thumb,
    videoUrl: p.videoUrl || undefined,
    caption: p.caption || '',
    likes: Number(p.likesCount) || 0,
    comments: Number(p.commentsCount) || 0,
    views: Number(p.videoPlayCount) || 0,
    shares: 0,
    reposts: 0,
    duration: p.videoDuration ? String(Math.round(p.videoDuration)) : undefined,
    code: p.shortCode,
    takenAt: p.timestamp ? Math.floor(new Date(p.timestamp).getTime() / 1000) : 0,
  };
}

async function buildAccount(username, limit) {
  const postLimit = limit || POSTS_LIMIT;
  const key = String(fs.readFileSync(KEY_FILE, 'utf8') || '').trim();
  if (!key) throw new Error('Apify key not saved yet');
  const url = `https://www.instagram.com/${username}/`;
  // Actor 1 (instagram-scraper): profile details only — 1 result (~$0.0027).
  // Actor 2 (instagram-post-scraper): posts/reels with thumbnails + videoUrl
  //   (~$0.0017/post on basicData, or $0.0027 with detailedData).
  const details = await apifyRun('apify~instagram-scraper', key, {
    directUrls: [url], resultsType: 'details', resultsLimit: 1,
  });
  const d = details[0] || {};
  if (!d.username) throw new Error('Profile not found or private');
  const declaredPosts = Number(d.postsCount) || 0;
  const posts = declaredPosts > 0 ? await apifyRun('apify~instagram-post-scraper', key, {
    username: [d.username], resultsLimit: postLimit, dataDetailLevel: POST_DETAIL_LEVEL,
  }) : [];
  const items = posts.map(toAppPost).filter(p => p.thumbnail || p.videoUrl);
  const profile = {
    username: d.username,
    fullName: d.fullName || d.username,
    avatarUrl: d.profilePicUrlHD || d.profilePicUrl || '',
    bio: d.biography || '',
    postsCount: declaredPosts || items.length,
    followers: Number(d.followersCount) || 0,
    following: Number(d.followsCount) || 0,
    isVerified: !!d.verified,
    externalUrl: d.externalUrl || '',
    category: d.businessCategoryName || '',
  };
  return { profile, posts: items, reels: items, highlights: [] };
}

async function getAccount(username) {
  const cache = readJson(CACHE_FILE, {});
  const hit = cache[username];
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  const data = await buildAccount(username);
  cache[username] = { at: Date.now(), data };
  writeJson(CACHE_FILE, cache);
  writeJson(CURRENT_FILE, data);
  return data;
}

// Real-account pool for the home feed. Built from Apify once, cached 3 hours,
// shuffled on every refresh so no demo/hardcoded accounts ever appear.
let feedInflight = null;
function shuffle(a) {
  const arr = a.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function buildFeedEntries(usernames) {
  const out = [];
  for (const u of usernames) {
    try {
      const data = await buildAccount(u, FEED_POSTS_LIMIT);
      if (data.posts && data.posts.length > 0) out.push({ at: Date.now(), data });
    } catch (e) {}
  }
  return out;
}

async function getFeedPool() {
  const pool = readJson(FEED_POOL_FILE, {});
  const fresh = Object.values(pool).filter(e => Date.now() - e.at < FEED_POOL_TTL && e.data && e.data.posts && e.data.posts.length > 0);
  if (fresh.length >= 4) return fresh.map(e => e.data);
  if (!feedInflight) {
    feedInflight = (async () => {
      const existing = Object.fromEntries(fresh.map(e => [e.data.profile.username, e]));
      const missing = FEED_USERS.filter(u => !existing[u]);
      // First 2 in parallel for a fast first paint; rest fill in background.
      const first = missing.slice(0, Math.max(2 - fresh.length, 2));
      const rest = missing.slice(first.length);
      const built = await buildFeedEntries(first);
      for (const e of built) existing[e.data.profile.username] = e;
      writeJson(FEED_POOL_FILE, existing);
      if (rest.length) {
        buildFeedEntries(rest).then(more => {
          const cur = readJson(FEED_POOL_FILE, {});
          for (const e of more) cur[e.data.profile.username] = e;
          writeJson(FEED_POOL_FILE, cur);
        }).catch(() => {});
      }
    })().finally(() => { feedInflight = null; });
  }
  await feedInflight;
  return Object.values(readJson(FEED_POOL_FILE, {}))
    .filter(e => e.data && e.data.posts && e.data.posts.length > 0)
    .map(e => e.data);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;

  if (req.method === 'OPTIONS') return send(res, 204, '');

  // Local-only Apify token entry (saved outside all Git repos).
  if (p === '/apify-key' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      let key = '';
      try { key = String(JSON.parse(body).key || '').trim(); } catch (e) { key = ''; }
      if (!/^apify_api_[A-Za-z0-9]+$/.test(key)) return json(res, 400, { ok: false, error: 'Token should start with apify_api_' });
      fs.writeFileSync(KEY_FILE, key, { mode: 0o600 });
      return json(res, 200, { ok: true, saved: true });
    });
    return;
  }
  if (p === '/apify-key.html') {
    return send(res, 200, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Apify API Key</title>
<style>body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#fafafa;color:#111;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;box-sizing:border-box}
.card{background:#fff;border-radius:16px;padding:24px;max-width:400px;width:100%;box-shadow:0 8px 30px rgba(0,0,0,.1)}h1{font-size:19px;margin:0 0 8px}p{font-size:13px;color:#666;margin:0 0 18px;line-height:1.5}
input{width:100%;box-sizing:border-box;border:1px solid #ddd;border-radius:10px;padding:13px;font-size:15px;margin-bottom:14px}
button{width:100%;border:0;border-radius:10px;background:#0095f6;color:#fff;font-size:15px;font-weight:700;padding:13px;cursor:pointer}
#msg{font-size:13px;margin-top:12px;min-height:18px;text-align:center}</style></head><body>
<div class="card"><h1>Apify API Key</h1><p>Paste your <b>apify_api_…</b> token to test <code>apify/instagram-scraper</code>. Saved locally on this device only — never committed to GitHub.</p>
<input id="key" type="password" placeholder="apify_api_..." autocomplete="off" spellcheck="false">
<button id="save">Save key</button><div id="msg"></div></div>
<script>document.getElementById('save').onclick=async()=>{const k=document.getElementById('key').value.trim();const m=document.getElementById('msg');m.style.color='#666';m.textContent='Saving…';const r=await fetch('/apify-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:k})});const d=await r.json();if(d.ok){m.style.color='#22c55e';m.textContent='Saved! You can close this page.';}else{m.style.color='#e11d48';m.textContent=d.error||'Failed';}};</script>
</body></html>`, 'text/html; charset=utf-8');
  }
  if (p === '/apify-current') return json(res, 200, readJson(CURRENT_FILE, null) || {});

  // Instagram CDN media proxy (needed because the app rewrites CDN URLs here).
  if (p === '/api/ig-image-proxy') {
    const target = url.searchParams.get('url') || '';
    let u;
    try { u = new URL(target); } catch (e) { return send(res, 400, 'Bad URL', 'text/plain'); }
    const host = u.hostname.toLowerCase();
    const allowed = /(^|\.)(cdninstagram\.com|fbcdn\.net|instagram\.com)$/.test(host);
    if (u.protocol !== 'https:' || !allowed) return send(res, 403, 'Host not allowed', 'text/plain');
    try {
      const headers = {};
      if (req.headers.range) headers.Range = req.headers.range;
      const up = await fetch(u.toString(), { headers, redirect: 'follow' });
      const outHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      };
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        if (up.headers.get(h)) outHeaders[h] = up.headers.get(h);
      }
      res.writeHead(up.status, outHeaders);
      if (up.body) {
        const reader = up.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
      }
      return res.end();
    } catch (e) {
      return send(res, 502, 'Proxy error', 'text/plain');
    }
  }

  // Scraper API: username lookup via Apify, discover via last cloned account.
  if (/instagram-scraper$/.test(p) && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', async () => {
      let input = {};
      try { input = JSON.parse(body || '{}'); } catch (e) {}
      if (input.username) {
        const username = String(input.username).trim().replace(/^@/, '').toLowerCase();
        if (!/^[a-z0-9._]{1,30}$/.test(username)) return json(res, 400, { ok: false, error: 'Invalid username' });
        try {
          if (input.force) {
            const cache = readJson(CACHE_FILE, {});
            delete cache[username];
            writeJson(CACHE_FILE, cache);
          }
          const data = await getAccount(username);
          return json(res, 200, data);
        } catch (e) {
          return json(res, 502, { ok: false, error: String(e.message || e) });
        }
      }
      if (input.discover) {
        const current = readJson(CURRENT_FILE, null);
        const clonedUser = current && current.profile && current.profile.username;
        try {
          const pool = (await getFeedPool()).filter(a => a.profile.username !== clonedUser);
          if (pool.length > 0) {
            const picked = shuffle(pool).slice(0, 5).map(a => ({
              profile: a.profile,
              posts: shuffle(a.posts),
              reels: [],
            }));
            return json(res, 200, { ok: true, accounts: picked });
          }
        } catch (e) {}
        return json(res, 502, { ok: false, error: 'Feed pool unavailable: ' + String(e.message || e) });
      }
      return json(res, 200, { ok: true, accounts: DEMO_ACCOUNTS });
    });
    return;
  }

  if (p === '/api/telegram' || p.endsWith('/app-api/telegram')) return send(res, 204, '');
  if (p === '/api/app-config' || p.endsWith('/app-api/app-config')) {
    return json(res, 200, {
      brand_name: 'ReelLens',
      brand_tagline: 'Private reel insights & analytics',
      brand_logo_url: '/brand-logo.svg',
      telegram_support: '',
    });
  }
  if (/check-key-status|key-status$/.test(p)) {
    return json(res, 200, { valid: true, expires_at: FUTURE, ok: true });
  }
  if (/admin-api\/me$/.test(p)) {
    return json(res, 200, { ok: true, user: { email: 'preview@local', role: 'admin' } });
  }
  if (p.startsWith('/api/') || p.startsWith('/functions/v1/') || p.startsWith('/auth/v1/')) {
    return json(res, 200, { ok: true, items: [], users: [], keys: [], devices: [], logs: [], settings: {}, overview: {} });
  }

  if (LEGACY_ASSETS[p]) {
    const local = path.join(ROOT, LEGACY_ASSETS[p]);
    return fs.readFile(local, (err, data) => {
      if (err) return send(res, 404, 'Not found', 'text/plain');
      send(res, 200, data, MIME[path.extname(local).toLowerCase()] || 'application/octet-stream');
    });
  }

  let file = p === '/' ? '/index.html' : p;
  if (file === '/login' || file === '/login/') file = '/login.html';
  if (file === '/admin' || file === '/admin/') file = '/admin.html';

  const full = path.join(ROOT, path.normalize(file).replace(/^(\.\.[\/\\])+/, ''));
  if (!full.startsWith(ROOT)) return send(res, 403, 'Forbidden', 'text/plain');

  fs.readFile(full, (err, data) => {
    if (!err && fs.statSync(full).isFile()) {
      return send(res, 200, data, MIME[path.extname(full).toLowerCase()] || 'application/octet-stream');
    }
    fs.readFile(path.join(ROOT, 'index.html'), (e2, html) => {
      if (e2) return send(res, 404, 'Not found', 'text/plain');
      send(res, 200, html, 'text/html; charset=utf-8');
    });
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview running at http://127.0.0.1:${PORT}/ (posts limit: ${POSTS_LIMIT}, detail: ${POST_DETAIL_LEVEL})`);
  // Pre-warm the real-account feed pool in the background on startup.
  getFeedPool().catch(() => {});
});
