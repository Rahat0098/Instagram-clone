// ReelLens Gateway — PUBLIC configuration only.
// Replace __SUPABASE_URL__ and __SUPABASE_ANON_KEY__ at deploy time from
// Cloudflare Pages build environment variables. NEVER put service_role or
// upstream scraper keys here.
(function () {
  'use strict';
  var url = '__SUPABASE_URL__';
  var anon = '__SUPABASE_ANON_KEY__';
  if (url.indexOf('__SUPABASE_') === 0 || anon.indexOf('__SUPABASE_') === 0) {
    console.error('[ReelLens] Public Supabase config is not configured.');
  }
  window.__REELLENS_CONFIG__ = {
    SUPABASE_URL: url.replace(/\/+$/, ''),
    SUPABASE_ANON_KEY: anon,
  };
})();
