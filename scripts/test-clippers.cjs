const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
function load(relative, mocks = {}) {
  const filename = path.resolve(relative);
  const mod = new Module(filename, module);
  mod.filename = filename; mod.paths = module.paths;
  mod.require = name => name === 'server-only' ? {} : name in mocks ? mocks[name] : require(name);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
  return mod.exports;
}
const types = load('src/lib/providers/types.ts');
const period = load('src/lib/period.ts');
const history = load('src/lib/sync/history.ts', { '@/lib/period': period });
const cadence = load('src/lib/sync/cadence.ts', {});

test('Since always includes old videos while the monthly ranking keeps its competition bounds', () => {
  const board = { period_mode: 'monthly', timezone: 'Europe/Lisbon', starts_at: '2026-11-01T13:00:00Z', ends_at: '2026-11-30T23:59:00Z' };
  assert.equal(period.periodBounds(board, 'all').from.getTime(), 0);
  assert.equal(period.periodBounds(board, '2026-11').from.toISOString(), '2026-11-01T13:00:00.000Z');
  const rows = [{ id: 'old', social_account_id: 'account', latest_views: 353, latest_likes: 10, latest_comments: 2, latest_shares: 1 },
    { id: 'excluded', social_account_id: 'account', latest_views: 999, latest_likes: 80, latest_comments: 9, latest_shares: 5 }];
  const totals = history.historyMetrics(rows, new Set(['excluded']));
  assert.equal(totals.video_count, 1); assert.equal(totals.total_views, 353); assert.equal(totals.best_video_id, 'old');
});

const real = load('src/lib/providers/tiktok/index.ts', {
  '@/lib/config/env': { serverEnv: () => ({ TIKTOK_CLIENT_KEY: 'key', TIKTOK_CLIENT_SECRET: 'secret' }), publicEnv: { NEXT_PUBLIC_APP_URL: 'https://test.example' } },
  '@/lib/providers/types': types,
}).tiktokProvider;
const originalFetch = global.fetch;
after(() => { global.fetch = originalFetch; });

test('Official login URL requests read access and carries the CSRF state', () => {
  const url = new URL(real.getAuthUrl('signed-state'));
  assert.equal(url.origin, 'https://www.tiktok.com');
  assert.equal(url.pathname, '/v2/auth/authorize/');
  assert.equal(url.searchParams.get('state'), 'signed-state');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://test.example/api/auth/tiktok/callback');
  assert.ok(url.searchParams.get('scope').split(',').includes('video.list'));
});

test('Background cron requires authentication and schedules server work after acknowledgement', async () => {
  let allowed = false;
  const callbacks = [], limits = [];
  const route = load('src/app/api/cron/sync/route.ts', {
    'next/server': { after: cb => callbacks.push(cb), NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    '@/lib/cron/auth': { isAuthorizedCron: () => allowed },
    '@/lib/sync/queue': { runQueue: async limit => { limits.push(limit); return { processed: 1, failed: 0 }; } },
  });
  const request = { url: 'https://test.example/api/cron/sync?limit=1&background=1' };
  assert.equal((await route.GET(request)).status, 401); assert.equal(callbacks.length, 0);
  allowed = true;
  const response = await route.GET(request);
  assert.equal(response.status, 202); assert.equal(response.body.accepted, true); assert.equal(limits.length, 0);
  await callbacks[0](); assert.deepEqual(limits, [1]);
});

test('OAuth state refuses forged, missing, replayed in another browser and expired cookies', () => {
  const auth = load('src/lib/auth/oauth-state.ts', {
    '@/lib/config/env': { serverEnv: () => ({ CLIPPER_SESSION_SECRET: 'test-secret' }) },
  });
  const { state, nonce } = auth.createState('board', 'slug');
  assert.equal(auth.readState(state, nonce).leaderboardId, 'board');
  for (const cookie of [undefined, 'another']) assert.equal(auth.readState(state, cookie), null);
  assert.equal(auth.readState(state + '.extra', nonce), null);
  assert.equal(auth.readState('forged.' + state.split('.')[1], nonce), null);
  const now = Date.now;
  try { Date.now = () => now() + 601000; assert.equal(auth.readState(state, nonce), null); }
  finally { Date.now = now; }
});

test('API rejects missing or negative metrics, preserving legitimate zeros', async () => {
  const video = { id: '123', create_time: 1792868400, view_count: 0, like_count: 0, comment_count: 0, share_count: 0 };
  global.fetch = async () => Response.json({ data: { videos: [video] } });
  assert.equal((await real.getVideosByIds({ accessToken: 'token' }, ['123']))[0].views, 0);
  delete video.like_count;
  await assert.rejects(() => real.getVideosByIds({ accessToken: 'token' }, ['123']), /incompletas/);
  video.like_count = -1;
  await assert.rejects(() => real.getVideosByIds({ accessToken: 'token' }, ['123']), /incompletas/);
});

test('Pagination uses official cursor and refuses a stalled cursor', async () => {
  global.fetch = async (url, init) => {
    assert.ok(url.startsWith('https://open.tiktokapis.com/v2/video/list/'));
    assert.deepEqual(JSON.parse(init.body), { max_count: 20, cursor: 2000 });
    return Response.json({ data: { videos: [], has_more: true, cursor: 1000 } });
  };
  assert.equal((await real.listVideos({ accessToken: 'token' }, { cursor: '2000', max: 100 })).cursor, '1000');
  global.fetch = async () => Response.json({ data: { videos: [], has_more: true, cursor: 2000 } });
  await assert.rejects(() => real.listVideos({ accessToken: 'token' }, { cursor: '2000' }), /Paginação/);
});

test('Denied optional scopes are not requested in profile fields', async () => {
  global.fetch = async url => {
    const fields = new URL(url).searchParams.get('fields');
    assert.ok(!fields.includes('username')); assert.ok(!fields.includes('follower_count'));
    return Response.json({ data: { user: { open_id: 'user', display_name: 'Clipper' } } });
  };
  const user = await real.getAccount({ providerUserId: 'user', accessToken: 'token', scopes: ['user.info.basic', 'video.list'] });
  assert.equal(user.displayName, 'Clipper'); assert.equal(user.followerCount, null);
});

test('Rate limits remain retryable; invalid refresh grants require login', async () => {
  global.fetch = async () => Response.json({}, { status: 429 });
  await assert.rejects(() => real.listVideos({ accessToken: 'token' }), e => e.kind === 'rate_limit');
  global.fetch = async () => Response.json({ error: 'invalid_grant' }, { status: 400 });
  await assert.rejects(() => real.refreshTokens('expired'), e => e.kind === 'auth');
});

test('Token renewal persists rotated credentials and rejects identity substitution', async () => {
  const writes = [];
  const db = { from() { return { update(payload) { writes.push(payload); return { eq: async () => ({ error: null }) }; } }; } };
  const manager = load('src/lib/sync/tokens.ts', {
    '@/lib/crypto/tokens': { decryptToken: x => x, encryptToken: x => 'encrypted:' + x, encryptOptional: x => x && 'encrypted:' + x },
    '@/lib/providers/types': types,
  });
  const account = { id: 'account', provider_user_id: 'user', access_token_enc: 'old', refresh_token_enc: 'refresh', access_expires_at: new Date(0).toISOString(), scopes: ['video.list'] };
  const refreshed = { providerUserId: 'user', accessToken: 'new', refreshToken: 'rotated', scopes: ['video.list'] };
  const provider = { refreshTokens: async token => { assert.equal(token, 'refresh'); return refreshed; } };
  await manager.usableTokens(db, provider, account);
  assert.equal(writes[0].refresh_token_enc, 'encrypted:rotated');
  refreshed.providerUserId = 'foreign';
  await assert.rejects(() => manager.usableTokens(db, provider, account), e => e.kind === 'auth');
  assert.equal(writes[1].status, 'needs_reauth');
});

test('Scheduler skips old public accounts, resumes imports and only refreshes accounts with due videos', async () => {
  const inserted = [];
  const now = Date.parse('2026-12-29T12:30:00Z');
  const official = id => ({ id, clipper_profile_id: 'profile', created_at: new Date(now).toISOString(), provider_user_id: id, last_discovered_at: new Date(now).toISOString() });
  const rows = [
    { id: 'legacy', clipper_profile_id: 'profile', provider_user_id: 'public:1' },
    { id: 'apify', provider_user_id: 'apify:2' },
    { id: 'mock', provider_user_id: 'mock-3' },
    { ...official('official'), discovery_cursor: '1000' }, official('idle'), official('queued'), official('failed'),
  ];
  const tables = { leaderboards: [{ id: 'board' }], leaderboard_participants: [{ clipper_profile_id: 'profile' }], social_accounts: rows,
    videos: ['official', 'official', 'queued', 'failed'].map(id => ({ social_account_id: id })),
    sync_jobs: [{ social_account_id: 'queued', kind: 'refresh', status: 'pending' }, { social_account_id: 'failed', kind: 'discover', status: 'error' }] };
  const db = { from(table) {
    let ids = null;
    const q = { in(key, values) { if (key === 'social_account_id') ids = values; return q; }, insert(rows) { inserted.push(...rows); return q; },
      then(resolve) { return Promise.resolve({ data: ids ? tables[table].filter(r => ids.includes(r.social_account_id)) : tables[table], error: null }).then(resolve); } };
    for (const name of ['select', 'eq', 'or', 'gte', 'order', 'limit']) q[name] = () => q;
    return q;
  } };
  const queue = load('src/lib/sync/queue.ts', {
    '@/lib/sync/cadence': cadence,
    '@/lib/supabase/admin': { createAdminClient: () => db }, '@/lib/sync/account': { dueVideosFilter: () => '' },
    '@/lib/providers/types': types, '@/lib/providers/registry': { isMockMode: () => false },
  });
  assert.equal((await queue.scheduleJobs(now)).enqueued, 2);
  assert.deepEqual(inserted.map(x => [x.social_account_id, x.kind]), [['official', 'discover'], ['official', 'refresh']]);
  // Entre as marcas dos 30 minutos só se procuram clips novos.
  inserted.length = 0;
  assert.equal((await queue.scheduleJobs(now + 5 * 60_000)).enqueued, 1);
  assert.deepEqual(inserted.map(x => x.kind), ['discover']);
  // Quem está parado espera mais: lido há 3 horas, só volta quem publicou nos últimos 7 dias.
  const hour = 3_600_000, old = new Date(now - 90 * 24 * hour).toISOString(), read = new Date(now - 3 * hour).toISOString();
  rows.splice(0, rows.length, { ...official('week'), created_at: old, last_discovered_at: read }, { ...official('asleep'), created_at: old, last_discovered_at: read });
  tables.videos = [{ social_account_id: 'week', published_at: new Date(now - 4 * 24 * hour).toISOString() }]; tables.sync_jobs = [];
  inserted.length = 0;
  await queue.scheduleJobs(now + 5 * 60_000);
  assert.deepEqual(inserted.map(x => x.social_account_id), ['week']);
});

test('Accounts are read by activity, and all of them every 30 minutes when the month closes', () => {
  const day = 86_400_000, at = Date.parse('2027-01-15T12:00:00Z'), minutes = (idle, now = at) => cadence.discoverWaitMs(now - idle * day, now) / 60_000 + 5;
  assert.deepEqual([0, 1.9, 3, 6.9, 8, 400].map(idle => minutes(idle)), [30, 30, 120, 120, 360, 360]);
  for (const now of ['2027-01-31T12:00:00Z', '2027-02-01T10:00:00Z']) assert.equal(minutes(400, Date.parse(now)), 30);
  assert.equal(minutes(400, Date.parse('2027-02-02T12:00:00Z')), 360);
});

test('Queue recomputes once per batch, isolates failures and retries when the recompute fails', async () => {
  const jobs = ['a', 'b', 'c'].map(id => ({ id, social_account_id: `acc-${id}`, kind: 'discover', attempts: 0, status: 'pending' }));
  const recomputed = []; let broken = false;
  const db = { from() {
    let payload = null, ids = null, one = null;
    const q = { update(p) { payload = p; return q; }, in(_k, v) { ids = v; return q; }, eq(k, v) { if (k === 'id') one = v; return q; },
      then(resolve) {
        const hit = jobs.filter(j => ids?.includes(j.id) || one === j.id);
        if (payload) hit.forEach(j => Object.assign(j, payload));
        return Promise.resolve({ data: payload ? hit.map(j => ({ ...j })) : jobs, error: null }).then(resolve);
      } };
    for (const name of ['select', 'lt', 'lte', 'order', 'limit']) q[name] = () => q;
    return q;
  } };
  const queue = load('src/lib/sync/queue.ts', {
    '@/lib/supabase/admin': { createAdminClient: () => db }, '@/lib/providers/types': types, '@/lib/providers/registry': {},
    '@/lib/sync/cadence': cadence,
    '@/lib/sync/account': { dueVideosFilter: () => '',
      syncAccount: async (id, _kind, options) => { assert.equal(options.recompute, false); if (id === 'acc-b') throw new Error('falhou'); return { discovered: 1, refreshed: 2, removed: 0 }; },
      recomputeForAccounts: async ids => { recomputed.push(ids); if (broken) throw { message: 'ranking' }; } },
  });
  assert.deepEqual(await queue.runQueue(5), { processed: 2, failed: 1, discovered: 2, refreshed: 4 });
  assert.deepEqual(recomputed, [['acc-a', 'acc-c']]);
  assert.deepEqual(jobs.map(j => j.status), ['done', 'pending', 'done']);
  assert.equal(jobs[1].attempts, 1); assert.equal(jobs[1].last_error, 'falhou');
  broken = true;
  assert.equal((await queue.runQueue(5)).processed, 0);
  assert.deepEqual(jobs.map(j => j.status), ['pending', 'pending', 'pending']); assert.equal(jobs[0].last_error, 'ranking');
});

test('Large imports persist and resume cursor; legacy accounts never call the provider', async () => {
  const account = { id: 'account', provider: 'tiktok', provider_user_id: 'open-id', status: 'connected' };
  const cursors = [], updates = [];
  let page = 0;
  const provider = { getAccount: async () => ({ providerUserId: 'open-id' }),
    listVideos: async (_tokens, options) => { cursors.push(options.cursor); page++; return { videos: [], hasMore: page < 4, cursor: String(5000 - page * 1000) }; } };
  const db = { from(table) {
    const q = { update(payload) { if (table === 'social_accounts') { Object.assign(account, payload); updates.push(payload); } return q; },
      select() { return q; }, eq() { return q; }, lt() { return q; }, in() { return q; }, maybeSingle: async () => ({ data: { ...account } }),
      then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve); } }; return q;
  }, rpc: async () => ({ error: null }) };
  const sync = load('src/lib/sync/account.ts', {
    '@/lib/supabase/admin': { createAdminClient: () => db }, '@/lib/providers/types': types,
    '@/lib/providers/registry': { isMockMode: () => false }, '@/lib/providers/tiktok': { tiktokProvider: provider },
    '@/lib/sync/tokens': { usableTokens: async () => ({}), markNeedsReauth: async () => { account.status = 'needs_reauth'; } },
    '@/lib/sync/thumbnails': {}, '@/lib/sync/history': { recomputeHistory: async () => {} },
    '@/lib/verification/verify': { verifyNewVideos: async () => {}, reviewAutoExclusions: async () => {} },
  });
  await sync.syncAccount('account');
  assert.deepEqual(cursors, [null, '4000', '3000']);
  assert.equal(account.discovery_cursor, '2000'); assert.equal(account.last_discovered_at, undefined);
  await sync.syncAccount('account');
  // A meio da importação, lê primeiro a página mais recente e só depois continua.
  assert.deepEqual(cursors.slice(3), [null, '2000']); assert.equal(account.discovery_cursor, null); assert.ok(account.last_discovered_at);
  account.provider_user_id = 'public:123';
  await assert.rejects(() => sync.syncAccount('account'), e => e.kind === 'auth');
  assert.equal(account.status, 'needs_reauth'); assert.equal(cursors.length, 5);
});

test('Discovery writes in bulk, only changed videos, and walks the whole catalogue once per 6 hours', async () => {
  const page = n => Array.from({ length: 20 }, (_, i) => `v${n * 20 + i}`);
  const video = id => ({ providerVideoId: id, url: null, caption: null, views: 10, likes: 1, comments: 0, shares: 0, publishedAt: new Date() });
  const stored = id => ({ id: `row-${id}`, provider_video_id: id, url: 'u', caption: 'c', latest_views: 10, latest_likes: 1, latest_comments: 0, latest_shares: 0, is_deleted: false });
  const provider = { getAccount: async () => ({ providerUserId: 'open-id' }), listVideos: async (_t, { cursor }) => {
    const n = cursor ? 10 - Number(cursor) : 0;
    return { videos: page(n).map(video).map(v => v.providerVideoId === 'v3' ? { ...v, views: 99 } : v), hasMore: true, cursor: String(9 - n) };
  } };
  const account = { id: 'account', clipper_profile_id: 'p', provider: 'tiktok', provider_user_id: 'open-id', status: 'connected', discovery_cursor: null };
  let writes = [];
  const db = { from(table) {
    let op = 'select', ids = [];
    const write = name => payload => { op = name; writes.push({ table, name, payload, ids: () => ids }); if (table === 'social_accounts') Object.assign(account, payload); return q; };
    const q = { update: write('update'), upsert: write('upsert'), insert: write('insert'), in(_k, v) { ids = v; return q; },
      maybeSingle: async () => ({ data: { ...account }, error: null }),
      then(resolve) { return Promise.resolve({ data: table === 'videos' && op === 'select' ? ids.map(stored).map(v => v.provider_video_id === 'v5' ? { ...v, is_deleted: true } : v) : [], error: null }).then(resolve); } };
    for (const name of ['select', 'eq', 'lt']) q[name] = () => q;
    return q;
  }, rpc: async () => ({ error: null }) };
  const sync = load('src/lib/sync/account.ts', {
    '@/lib/supabase/admin': { createAdminClient: () => db }, '@/lib/providers/types': types,
    '@/lib/providers/registry': { isMockMode: () => false }, '@/lib/providers/tiktok': { tiktokProvider: provider },
    '@/lib/sync/tokens': { usableTokens: async () => ({}) }, '@/lib/sync/thumbnails': {}, '@/lib/sync/history': { recomputeHistory: async () => {} },
    '@/lib/verification/verify': { verifyNewVideos: async () => {}, reviewAutoExclusions: async () => {} },
  });

  // Acabada de ler por completo: clips conhecidos na última página, não continua para trás.
  account.last_discovered_at = new Date().toISOString();
  assert.equal((await sync.syncAccount('account')).refreshed, 60);
  assert.equal(account.discovery_cursor, null);
  const videos = writes.filter(w => w.table === 'videos');
  assert.deepEqual(videos.map(w => w.name), ['upsert', 'update']);
  // Só o que mudou (views) ou voltou a ficar público; o resto leva apenas a hora da leitura.
  assert.deepEqual(videos[0].payload.map(v => [v.id, v.latest_views, v.is_deleted, v.caption]), [['row-v3', 99, false, 'c'], ['row-v5', 10, false, 'c']]);
  assert.deepEqual(Object.keys(videos[1].payload), ['metrics_updated_at']); assert.equal(videos[1].ids().length, 58);
  // O histórico só leva pontos novos nas leituras completas.
  const history = () => writes.filter(w => w.table === 'video_metrics').flatMap(w => w.payload.map(r => r.video_id));
  assert.deepEqual(history(), []);

  // Passadas mais de 6 horas, ou na primeira importação, percorre o catálogo todo.
  for (const last of [new Date(Date.now() - 7 * 3_600_000).toISOString(), null]) {
    account.discovery_cursor = null; account.last_discovered_at = last;
    writes = [];
    await sync.syncAccount('account');
    assert.deepEqual(history(), ['row-v3']);
    assert.equal(account.discovery_cursor, '7'); assert.equal(account.last_discovered_at, last);
  }
  // Uma vez por bloco de 6 horas, nunca duas.
  let passes = 0, last = '2026-12-01T00:00:00Z';
  for (let t = Date.parse(last); t < Date.parse('2026-12-02T00:00:00Z'); t += 600_000) {
    if (sync.needsFullPass('account', last, t)) passes++;
    last = new Date(t).toISOString();
  }
  assert.equal(passes, 4);
});
test('Discovery stops at clips older than the current month and week, and never on a full pass', async () => {
  const DAY = 86400000, calls = { list: 0, profile: 0 };
  let age = 0;
  const provider = { getAccount: async () => { calls.profile++; return { providerUserId: 'open-id' }; }, listVideos: async (_t, { cursor }) => {
    calls.list++;
    const n = cursor ? 10 - Number(cursor) : 0;
    const videos = Array.from({ length: 20 }, (_, i) => ({ providerVideoId: `v${n * 20 + i}`, url: null, caption: null, views: 1, likes: 0, comments: 0, shares: 0, publishedAt: new Date(Date.now() - age - i * 1000) }));
    return { videos, hasMore: true, cursor: String(9 - n) };
  } };
  const account = { id: 'account', clipper_profile_id: 'p', provider: 'tiktok', provider_user_id: 'open-id', status: 'connected', discovery_cursor: null };
  const db = { from(table) {
    let ids = [], writing = false;
    const write = payload => { writing = true; if (table === 'social_accounts') Object.assign(account, payload); return q; };
    const q = { update: write, upsert: write, insert: write, in(_k, v) { ids = v; return q; }, maybeSingle: async () => ({ data: { ...account }, error: null }),
      then(resolve) { return Promise.resolve({ data: table === 'videos' && !writing ? ids.map(id => ({ id, provider_video_id: id, url: null, caption: null, latest_views: 1, latest_likes: 0, latest_comments: 0, latest_shares: 0, is_deleted: false })) : [], error: null }).then(resolve); } };
    for (const name of ['select', 'eq', 'lt']) q[name] = () => q;
    return q;
  }, rpc: async () => ({ error: null }) };
  const sync = load('src/lib/sync/account.ts', {
    '@/lib/supabase/admin': { createAdminClient: () => db }, '@/lib/providers/types': types,
    '@/lib/providers/registry': { isMockMode: () => false }, '@/lib/providers/tiktok': { tiktokProvider: provider },
    '@/lib/sync/tokens': { usableTokens: async () => ({}) }, '@/lib/sync/thumbnails': {}, '@/lib/sync/history': { recomputeHistory: async () => {} },
    '@/lib/verification/verify': { verifyNewVideos: async () => {}, reviewAutoExclusions: async () => {} },
  });
  const run = async (ageMs, last) => { age = ageMs; calls.list = 0; account.discovery_cursor = null; account.last_discovered_at = last; await sync.syncAccount('account'); return calls.list; };
  const now = new Date().toISOString();
  assert.equal(await run(0, now), 3);            // clips atuais: lê as três páginas
  assert.equal(await run(6 * DAY, now), 3);      // ainda desta semana
  assert.equal(await run(40 * DAY, now), 1);     // só clips antigos: chega a primeira
  assert.equal(account.discovery_cursor, null);
  assert.equal(await run(40 * DAY, null), 3);    // leitura completa: lê tudo na mesma
  assert.equal(calls.profile, 1);                // o perfil só se pede de hora a hora

  const day = iso => new Date(sync.currentClipsSince(Date.parse(iso))).toISOString().slice(0, 10);
  assert.equal(day('2027-01-20T12:00:00Z'), '2026-12-31'); assert.equal(day('2027-01-01T12:00:00Z'), '2026-12-24');
});

test('OAuth code is not decoded twice and absent permissions are not invented', async () => {
  global.fetch = async (_url, init) => {
    assert.equal(init.body.get('code'), 'code%2Fvalue');
    return new Response(JSON.stringify({ access_token: 'token', open_id: 'user' }));
  };
  const result = await real.exchangeCode('code%2Fvalue');
  assert.deepEqual(result.scopes, []);
});
test('Malformed video metrics fail rather than treating all videos as removed', async () => {
  global.fetch = async () => new Response(JSON.stringify({ data: {}, error: { code: 'ok' } }));
  await assert.rejects(() => real.getVideosByIds({ accessToken: 'token' }, ['123']), /incompletas/);
});
test('TikTok video metrics map actual returned counts', async () => {
  global.fetch = async () => new Response(JSON.stringify({ data: { videos: [{ id: '123', create_time: 1792868400, view_count: 120, like_count: 12, comment_count: 3, share_count: 4 }] }, error: { code: 'ok' } }));
  const result = await real.getVideosByIds({ accessToken: 'token' }, ['123']);
  assert.equal(result[0].views, 120); assert.equal(result[0].likes, 12); assert.equal(result[0].shares, 4);
});
const options = { leaderboardId: 'board', provider: 'tiktok', tokens: { providerUserId: 'user', accessToken: 'token', refreshToken: 'refresh', scopes: ['video.list'] }, account: { providerUserId: 'user', displayName: 'Test' } };
function joinHarness({ status = 'active', participation = 'active' } = {}) {
  const writes = [];
  const db = { from(table) {
    const result = { leaderboards: { status, platforms: ['tiktok'], ends_at: null }, social_accounts: { id: 'account', clipper_profile_id: 'profile' }, leaderboard_participants: { id: 'member', status: participation } }[table];
    const query = { select() { return query; }, eq() { return query; }, in() { return query; }, update(payload) { writes.push({ table, payload }); return query; }, insert() { throw new Error('Unexpected duplicate insertion'); },
      maybeSingle() { return Promise.resolve({ data: result }); }, then(resolve, reject) { return Promise.resolve({ error: null }).then(resolve, reject); } };
    return query;
  }, rpc(name) { writes.push({ rpc: name }); return Promise.resolve({ error: null }); } };
  const join = load('src/lib/clippers/join.ts', { '@/lib/supabase/admin': { createAdminClient: () => db }, '@/lib/crypto/tokens': { encryptToken: () => 'encrypted', encryptOptional: () => 'encrypted' } });
  return { writes, run: (input = options) => join.connectAccountToLeaderboard(input) };
}
test('Competition closed during OAuth rejects participation', async () => {
  const h = joinHarness({ status: 'ended' });
  await assert.rejects(h.run, /não aceita/); assert.equal(h.writes.length, 0);
});
test('Missing video permission and mismatched identity do not write accounts', async () => {
  const h = joinHarness();
  await assert.rejects(() => h.run({ ...options, tokens: { ...options.tokens, scopes: [] } }), /Autoriza/);
  await assert.rejects(() => h.run({ ...options, account: { providerUserId: 'another' } }), /Identidade/);
  assert.equal(h.writes.length, 0);
});
test('Reconnect reuses membership and queues import without inserting duplicates', async () => {
  const h = joinHarness(); const result = await h.run();
  assert.equal(result.participantId, 'member'); assert.equal(result.alreadyMember, true);
  assert.ok(h.writes.some(write => write.rpc === 'enqueue_sync_job'));
});

test('Disqualified participant cannot reactivate membership', async () => {
  const h = joinHarness({ participation: 'disqualified' });
  await assert.rejects(h.run, /desqualificada/);
  assert.equal(h.writes.filter(write => write.table === 'leaderboard_participants').length, 0);
});
test('Private clipper membership rejects a different competition slug', async () => {
  const db = { from(table) {
    const q = { select() { return q; }, eq() { return q; }, maybeSingle() { return Promise.resolve({ data: table === 'leaderboard_participants' ? { id: 'member', leaderboard_id: 'original' } : null }); } };
    return q;
  } };
  const session = load('src/lib/clippers/session.ts', { '@/lib/recap/session': { readClipperSession: async () => ({ participantId: 'member' }) }, '@/lib/supabase/admin': { createAdminClient: () => db } });
  assert.equal(await session.getClipperMembership('another-board'), null);
});
