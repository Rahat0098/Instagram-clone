/* Local-only development helper injected by tools/serve.py.
 *
 * Bypasses the original access-key gate and answers /api/* with local mock
 * data so every screen can be previewed without a paid key or the real
 * backend. Never publish or copy this into a production build.
 */
(function () {
  'use strict';

  const CFG = Object.assign({ bypassAuth: true, mockApi: true }, window.__APP_DEV__ || {});
  const BYPASS_AUTH = CFG.bypassAuth !== false;
  const MOCK_API = CFG.mockApi !== false;

  // The preview identity is injected per request by the server. There is no
  // fallback key in this file, so a third party never gets a usable key from
  // the source. Without it, the script does nothing.
  const KEY = String(CFG.previewKey || '');
  const FP = String(CFG.previewFp || '');
  const PREVIEW = !!(
    BYPASS_AUTH &&
    /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(KEY) &&
    /^DX-[A-Z0-9]{8}$/.test(FP)
  );
  const SESSION_KEY = 'darksidex_auth_session';
  const DEVICE_KEY = 'darksidex_device_id';
  const MANUAL_LOGOUT = 'darksidex_manual_logout';
  const LOGGED_OUT_KEYS = 'darksidex_logged_out_keys';
  const AUTH_EVENT = 'darksidex-auth-change';

  // ---------------------------------------------------------------- session
  // Only force a dev session when a real, server-generated preview identity
  // is present. With BYPASS_AUTH=0 the login page creates the real session.
  if (PREVIEW) {
    let manualLogout = false;
    try {
      manualLogout = !!localStorage.getItem(MANUAL_LOGOUT);
    } catch (e) {
      manualLogout = false;
    }
    if (manualLogout) {
      // The user pressed Log out. Send them to our branded login page instead
      // of silently re-creating the preview session.
      try {
        window.location.replace('/login');
      } catch (e) {
        // ignore
      }
      return;
    }
    let existing = null;
    try {
      existing = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    } catch (e) {
      existing = null;
    }
    const isPreviewSession = !!(
      existing &&
      existing.key === KEY &&
      existing.deviceFingerprint === FP
    );
    const hasRealSession = !!(
      existing &&
      existing.key &&
      existing.deviceFingerprint &&
      !isPreviewSession
    );
    if (!hasRealSession) {
      try {
        localStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ key: KEY, deviceFingerprint: FP, loginAt: new Date().toISOString() })
        );
        localStorage.setItem(DEVICE_KEY, FP);
        document.cookie =
          DEVICE_KEY + '=' + encodeURIComponent(FP) + '; path=/; max-age=315360000; SameSite=Lax';
      } catch (e) {
        console.warn('[local-dev] session setup failed', e);
      }
    } else {
      try {
        document.cookie =
          DEVICE_KEY +
          '=' +
          encodeURIComponent(existing.deviceFingerprint) +
          '; path=/; max-age=315360000; SameSite=Lax';
      } catch (e) {
        // ignore
      }
    }
  }

  // ------------------------------------------------------------- mock data
  const now = Date.now();
  const H = 60 * 60 * 1000;
  const THUMBS = [
    '/thumbnails/thumb-1.png',
    '/thumbnails/thumb-4.png',
    '/thumbnails/thumb-5.png',
    '/thumbnails/thumb-6.png',
  ];
  const AVATARS = [
    '/profile-pic.png',
    '/__l5e/assets-v1/c5e2517a-0a35-4139-a671-823de7979cca/mambafx.jpg',
    '/__l5e/assets-v1/ac7aa320-064c-4c2c-88da-a7a42d9dac66/whop.jpg',
    '/thumbnails/thumb-5.png',
  ];
  const CAPTIONS = [
    'Golden hour in the city ✨',
    'Weekend mood 🔥',
    'Behind the scenes 🎬',
    'New drop coming soon 👀',
    'Coffee + camera = perfect day ☕📸',
    'That view though 😍',
    'Late night edit 🌙',
    'Making memories ❤️',
  ];
  const DEMO_VIDEO = '/demo.mp4';
  const FOLLOWER_PCT = [64, 52, 73, 41, 58, 69];

  function graphDefaults(i, user, views) {
    const idx = (i + user.length) % FOLLOWER_PCT.length;
    const yTop = Math.max(100, Math.ceil((views * 1.15) / 100) * 100);
    return {
      followerViewsPct: FOLLOWER_PCT[idx],
      yTop,
      yCenter: Math.round(yTop * 0.5),
      editTypicalTop: Math.round(views * 0.55),
    };
  }

  function makeInsights(i, user, views, likes, comments, shares, reposts) {
    const g = graphDefaults(i, user, views);
    const idx = (i + user.length) % FOLLOWER_PCT.length;
    const male = [56, 48, 63, 44, 59, 51][idx];
    return {
      insights: {
        views,
        likes,
        comments,
        shares,
        reposts,
        saves: Math.max(1, Math.round(likes * 0.34)),
        followerViewsPct: g.followerViewsPct,
        viewRatePast3Sec: [42, 55, 48, 61, 38, 52][idx],
        genderMale: male,
        genderFemale: 100 - male,
        accountsReached: Math.round(views * (0.78 + idx * 0.01)),
        follows: Math.round(views * 0.012) + i,
        watchTime: ['1h 3m 53s', '2h 8m 12s', '48m 30s', '3h 12m 5s'][idx % 4],
        avgWatchTime: ['6s', '8s', '7s', '9s'][idx % 4],
        skipRate: [28.2, 24.5, 31.8, 21.4][idx % 4],
        typicalSkipRate: [54.7, 49.2, 58.1, 46.8][idx % 4],
        viewsOverTime: [],
      },
      graph: g,
    };
  }

  function mediaItem(i, user, base) {
    const idx = (i + user.length) % THUMBS.length;
    const views = base + i * 13750;
    const likes = Math.round(views / 18);
    const comments = 12 + i * 7;
    const shares = 3 + i;
    const reposts = 1 + i;
    const meta = makeInsights(i, user, views, likes, comments, shares, reposts);
    return {
      id: user + '-p-' + i,
      code: 'LOCAL' + user.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() + i,
      caption: CAPTIONS[(i + user.length) % CAPTIONS.length],
      thumbnail: THUMBS[idx],
      videoUrl: '',
      duration: 0,
      views,
      likes,
      comments,
      shares,
      reposts,
      takenAt: now - (i + 1) * 7 * H,
      isVideo: false,
      width: 1080,
      height: 1080,
      src: THUMBS[idx],
      insights: meta.insights,
      yTop: meta.graph.yTop,
      yCenter: meta.graph.yCenter,
      editTypicalTop: meta.graph.editTypicalTop,
    };
  }

  function reelItem(i, user, base, account) {
    const idx = (i + user.length + 1) % THUMBS.length;
    const views = base + i * 24300;
    const likes = Math.round(views / 14);
    const comments = 18 + i * 9;
    const shares = 5 + i * 2;
    const reposts = 2 + i;
    const meta = makeInsights(i + 1, user, views, likes, comments, shares, reposts);
    return {
      id: user + '-r-' + i,
      code: 'REEL' + user.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() + i,
      caption: CAPTIONS[(i + user.length + 2) % CAPTIONS.length] + ' #reels',
      thumbnail: THUMBS[idx],
      videoUrl: DEMO_VIDEO,
      duration: '0:15',
      views,
      likes,
      comments,
      shares,
      reposts,
      takenAt: now - (i + 2) * 5 * H,
      isVideo: true,
      width: 1080,
      height: 1920,
      src: DEMO_VIDEO,
      profile: account && account.profile,
      insights: meta.insights,
      yTop: meta.graph.yTop,
      yCenter: meta.graph.yCenter,
      editTypicalTop: meta.graph.editTypicalTop,
    };
  }

  function makeAccount(spec) {
    const username = spec.username;
    const base = spec.baseViews || 42000;
    const profile = {
      username,
      fullName: spec.fullName || username,
      bio: spec.bio || 'Local demo account for previewing the interface.',
      avatarUrl: spec.avatar || AVATARS[0],
      isVerified: spec.isVerified !== false,
      followers: spec.followers || 125000,
      following: spec.following || 180,
      postsCount: spec.postsCount || 12,
      category: spec.category || 'Creator',
      externalUrl: spec.website || 'example.com',
    };
    const acct = { profile, posts: [], reels: [], highlights: [] };
    for (let i = 0; i < 4; i++) acct.posts.push(mediaItem(i, username, base));
    for (let i = 0; i < 3; i++) acct.reels.push(reelItem(i, username, base + 10000, acct));
    acct.highlights = [
      { name: '✨ Highlights', image: THUMBS[0] },
      { name: '🎬 Reels', image: THUMBS[1] },
      { name: '📍 Travel', image: THUMBS[2] },
    ];
    return acct;
  }

  const ACCOUNTS = [
    makeAccount({
      username: 'just4abhii',
      fullName: 'Just4Abhii',
      bio: 'Creator • Reels • Local demo preview',
      avatar: AVATARS[0],
      followers: 248000,
      following: 312,
      postsCount: 96,
      baseViews: 68000,
      category: 'Creator',
    }),
    makeAccount({
      username: 'Organicsmm.pro',
      fullName: 'OrganicSMM',
      bio: 'Powerful tools to customize, manage, and transform your social media insights.',
      avatar: AVATARS[0],
      followers: 12530,
      following: 12,
      postsCount: 21,
      baseViews: 32500,
      category: 'Software/App',
    }),
    makeAccount({
      username: 'virat.kohli',
      fullName: 'Virat Kohli',
      bio: 'Indian Cricketer • Royal Challengers Bangalore',
      avatar: AVATARS[1],
      followers: 272000000,
      following: 238,
      postsCount: 1243,
      baseViews: 1250000,
      category: 'Athlete',
    }),
    makeAccount({
      username: 'photography_art',
      fullName: '📸 Art of Photography',
      bio: 'Travel | Nature | Portrait • DM for collab',
      avatar: AVATARS[2],
      followers: 850000,
      following: 312,
      postsCount: 456,
      baseViews: 210000,
      category: 'Photographer',
    }),
    makeAccount({
      username: 'foodie_queen',
      fullName: 'Priya Sharma 🍕',
      bio: 'Food Blogger | Chef • Indian | Italian | Thai',
      avatar: AVATARS[3],
      followers: 1200000,
      following: 567,
      postsCount: 892,
      baseViews: 340000,
      category: 'Food Blogger',
    }),
    makeAccount({
      username: 'tech_guru_',
      fullName: 'Rahul Tech 💻',
      bio: 'Tech Reviewer | Gadgets • Gaming | Unboxing',
      avatar: AVATARS[1],
      followers: 3500000,
      following: 189,
      postsCount: 334,
      baseViews: 520000,
      category: 'Tech Blogger',
    }),
  ];

  // ReelInsightsScreen keeps its graph Y bounds/overrides in localStorage.
  // Seed sensible bounds for the local mock (otherwise the 1000 default makes
  // every curve flat for mock reels with 30k+ views and the filter switch
  // appears to do nothing). Runs once; later user edits are preserved.
  function seedMockGraphOverrides() {
    try {
      const SEED_KEY = 'darksidex_localdev_graph_seed_v2';
      if (localStorage.getItem(SEED_KEY) === '1') return;
      const OVERRIDES_KEY = 'ig_reel_overrides_v2';
      let data = {};
      const raw = localStorage.getItem(OVERRIDES_KEY);
      if (raw) {
        try {
          data = JSON.parse(raw) || {};
        } catch (e) {
          data = {};
        }
      }
      ACCOUNTS.forEach((acct) => {
        const username = acct.profile.username;
        const scopes = [username];
        if (username === 'just4abhii' || username === 'Organicsmm.pro') {
          scopes.push('just4abhii:' + username.slice(0, 18));
        }
        scopes.forEach((scope) => {
          if (!data[scope] || typeof data[scope] !== 'object') data[scope] = {};
          (acct.posts || []).forEach((item, idx) => {
            const key = String(idx);
            let ov = data[scope][key];
            if (!ov || typeof ov !== 'object') {
              ov = {};
              data[scope][key] = ov;
            }
            const views = Math.max(1, Number(item.views) || 1000);
            if (!(Number(ov.yTop) > 0) || Number(ov.yTop) < views * 0.5) {
              ov.yTop = item.yTop;
            }
            if (
              !Number.isFinite(Number(ov.yCenter)) ||
              Number(ov.yCenter) < views * 0.1 ||
              Number(ov.yCenter) > Number(ov.yTop)
            ) {
              ov.yCenter = item.yCenter;
            }
            if (!(Number(ov.editTypicalTop) > 0) || Number(ov.editTypicalTop) < views * 0.2) {
              ov.editTypicalTop = item.editTypicalTop;
            }
            if (!Number.isFinite(Number(ov.followerViewsPct))) {
              ov.followerViewsPct = item.insights.followerViewsPct;
            }
            if (ov.updatedAt === undefined) ov.updatedAt = 1;
          });
        });
      });
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(data));
      localStorage.setItem(SEED_KEY, '1');
    } catch (e) {
      console.warn('[local-dev] graph defaults seed failed', e);
    }
  }
  seedMockGraphOverrides();

  function accountFor(username) {
    const wanted = String(username || '').trim().replace(/^@/, '').toLowerCase();
    const found = ACCOUNTS.find((a) => a.profile.username.toLowerCase() === wanted);
    if (found) return found;
    return makeAccount({
      username: wanted || 'local_demo',
      fullName: wanted || 'Local Demo',
      bio: 'Generated locally for preview.',
      baseViews: 48000,
    });
  }

  const ADMIN_LOGS = [
    {
      id: 1,
      status: 'success',
      rupees: 100,
      plan_label: '1 Day',
      telegram_sent: true,
      created_at: now - 2 * H,
      payment_id: 'pay_LOCAL_DEMO_001',
      telegram_chat_id: 'local-demo',
      generated_key: KEY,
      expires_at: now + 24 * H,
    },
    {
      id: 2,
      status: 'duplicate',
      rupees: 100,
      plan_label: '1 Day',
      telegram_sent: false,
      created_at: now - 26 * H,
      payment_id: 'pay_LOCAL_DEMO_002',
      telegram_chat_id: 'local-demo',
      generated_key: KEY,
      expires_at: now + 24 * H,
    },
  ];

  // ------------------------------------------------------------- mock API
  function jsonResponse(data, status) {
    return new Response(JSON.stringify(data), {
      status: status || 200,
      headers: {
        'Content-Type': 'application/json',
        'x-trace-id': 'local-dev',
        'x-cache': 'LOCAL',
        'x-duration-ms': '1',
      },
    });
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input && input.url ? input.url : String(input);
    let path = '/';
    try {
      path = new URL(url, window.location.origin).pathname;
    } catch (e) {
      // relative url fallback
    }

    if (!path.startsWith('/api/')) return realFetch(input, init);

    if (path === '/api/telegram') {
      return Promise.resolve(new Response(null, { status: 204 }));
    }

    // With MOCK_API off, all /api/* calls go to the local Python backend
    // (which validates our own keys and can proxy a configured scraper API).
    if (!MOCK_API) return realFetch(input, init);

    if (path === '/api/check-key-status' && PREVIEW) {
      let reqBody = {};
      try {
        const raw = init && init.body;
        reqBody = typeof raw === 'string' ? JSON.parse(raw) : raw ? JSON.parse(String(raw)) : {};
      } catch (e) {
        reqBody = {};
      }
      // Only the built-in preview session gets the offline mock pass. A real
      // key logged in through /login is validated against our backend.
      if (reqBody.key === KEY && reqBody.deviceFingerprint === FP) {
        return Promise.resolve(
          jsonResponse({
            valid: true,
            label: KEY,
            expires_at: '2030-01-01T00:00:00.000Z',
            max_devices: 10,
          })
        );
      }
      return realFetch(input, init);
    }

    // With bypass off (or for real login keys), key validation/logout stay
    // with the local server so the key gate and device binding are enforced.
    if (path === '/api/check-key-status' || path === '/api/logout-device') {
      return realFetch(input, init);
    }

    if (path === '/api/instagram-scraper') {
      let body = {};
      try {
        const raw = init && init.body;
        body = typeof raw === 'string' ? JSON.parse(raw) : raw ? JSON.parse(String(raw)) : {};
      } catch (e) {
        body = {};
      }
      if (body.discover) {
        return Promise.resolve(jsonResponse({ accounts: ACCOUNTS }));
      }
      const acct = accountFor(body.username);
      return Promise.resolve(
        jsonResponse({
          username: acct.profile.username,
          profile: acct.profile,
          reels: acct.reels,
          posts: acct.posts,
          highlights: acct.highlights,
          profileOk: true,
          reelsOk: true,
          postsOk: true,
          highlightsOk: true,
          reelsHasMore: false,
          reelsNextCursor: null,
          postsHasMore: false,
          postsNextCursor: null,
        })
      );
    }

    if (path === '/api/admin-logs') {
      return Promise.resolve(jsonResponse({ logs: ADMIN_LOGS }));
    }

    if (path === '/api/register-payment-contact') {
      return Promise.resolve(jsonResponse({ ok: true, success: true }));
    }

    if (path === '/api/tg-get-key') {
      // Never hand out a key from client-side mock code.
      return Promise.resolve(jsonResponse({ ok: false, error: 'Not available in local preview.' }));
    }

    if (path === '/api/upload-media') {
      const ct = '';
      try {
        const h = new Headers((init && init.headers) || {});
        void h;
      } catch (e) {
        // ignore
      }
      void ct;
      return Promise.resolve(jsonResponse({ url: DEMO_VIDEO }));
    }

    return realFetch(input, init);
  };

  console.info('[local-dev] access-key gate bypassed; mock API enabled.');
})();
