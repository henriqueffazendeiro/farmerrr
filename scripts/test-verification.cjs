const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
function load(relative) {
  const filename = path.resolve(relative);
  const mod = new Module(filename, module);
  mod.filename = filename; mod.paths = module.paths;
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  return mod.exports;
}
const { streamerNames, mentionsStreamer } = load('src/lib/verification/match.ts');

// Nome da página, endereço, nome da conta e canal da Twitch, como estão na base de dados.
const benji = streamerNames(['WB3NJI', 'wb3nji', 'b3nji3311', 'wb3nji']);
const luis = streamerNames(['Luís Ferreira', 'luisferreira', 'Luís Ferreira', 'Luis ferreira']);
const nivek = streamerNames(['NIVEK', 'nivek', 'kevinlacerda1996', 'NIVEK_o7']);

test('Legendas reais que referem o Benji contam', () => {
  for (const caption of [
    'L take @B3NJI #fy #wb3nji #fyp #portugal🇵🇹 #clips ',
    'Conseguia o Benji salvar Hiroshima da bomba atómica com uma cabeçada? #fy #wb3nji #fyp ',
    'Grande POPATIK #fy #wb3nji #fyp ',
    '#benji', '#b3nji', '#wbenji', 'BenJI', '#wb3nj1',
  ]) assert.ok(mentionsStreamer(caption, benji), caption);
});

test('Texto de capas reais com o Benji conta', () => {
  for (const cover of ['Discurso do Wb3nji', 'UMA PÉROLA ANTIGA DO BenJI', '@WB3NJI\nPushing 30 btw', 'W gorila Benji']) {
    assert.ok(mentionsStreamer(cover, benji), cover);
  }
});

test('Clips de outras pessoas não contam para o Benji', () => {
  for (const text of [
    'O que têm achado do António em Inglaterra? #fy #fyp #portugal🇵🇹 #viral #benfica ',
    'Muita aura #fy #fyp #portugal🇵🇹 #viral #clips ',
    'JOLIVEIRA10 fala sobre o jogo do Benfica', 'Entrada Luís Ferreira nos streamers de ouro',
    'Bento joga bem', 'beneficiados?', 'Benfica', '', null,
  ]) assert.equal(mentionsStreamer(text, benji), false, String(text));
});

test('Nomes com espaços, acentos e números', () => {
  assert.ok(mentionsStreamer('LUÍS FERREIRA REAGE A SUA ASSISTÊNCIA', luis));
  assert.ok(mentionsStreamer('#luisferreira #fyp', luis));
  assert.ok(mentionsStreamer('#luisferreir4', luis));
  assert.ok(mentionsStreamer('#nivek #clips', nivek));
  assert.ok(mentionsStreamer('@nivek_o7 que jogada', nivek));
  assert.equal(mentionsStreamer('Luís Ferreira', nivek), false);
  assert.equal(mentionsStreamer('JOLIVEIRA10 fala sobre o Benfica', luis), false);
});

test('Palavras genéricas dos canais não servem de nome', () => {
  const names = streamerNames(['drawerlock.company', 'Twitch Clips']);
  assert.ok(!names.includes('company') && !names.includes('clips') && !names.includes('twitch'));
  assert.equal(mentionsStreamer('#clips #twitch', names), false);
  assert.ok(mentionsStreamer('#drawerlock', names));
});

// ─── Percurso completo com uma base de dados simulada ─────────────────────
function fakeDb(tables) {
  const query = (name) => {
    let rows = tables[name], op = 'select', payload, filters = [];
    const run = () => {
      const match = r => filters.every(f => f(r));
      if (op === 'delete') { tables[name] = tables[name].filter(r => !match(r)); return { data: null, error: null }; }
      if (op === 'update') { tables[name].filter(match).forEach(r => Object.assign(r, payload)); return { data: null, error: null }; }
      if (op === 'upsert') { for (const row of payload) if (!tables[name].some(r => r.leaderboard_id === row.leaderboard_id && r.video_id === row.video_id)) tables[name].push({ id: `x${tables[name].length + 1}`, created_at: '', ...row }); return { data: null, error: null }; }
      // Junções que o PostgREST faz pelas chaves estrangeiras.
      if (name === 'video_exclusions') rows = rows.map(r => { const v = tables.videos.find(x => x.id === r.video_id); return { ...r, videos: v, 'videos.social_account_id': v.social_account_id }; });
      if (name === 'leaderboard_participants') rows = rows.map(r => { const lb = tables.leaderboards.find(x => x.id === r.leaderboard_id);
        return { ...r, leaderboards: { ...lb, creators: { ...tables.creators.find(c => c.id === lb.creator_id), stream_connections: tables.stream_connections.filter(c => c.creator_id === lb.creator_id) } } }; });
      const data = rows.filter(match);
      return { data, error: null };
    };
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => (filters.push(r => r[k] === v), q), in: (k, v) => (filters.push(r => v.includes(r[k])), q),
      delete: () => (op = 'delete', q), update: p => (op = 'update', payload = p, q), upsert: p => (op = 'upsert', payload = p, q),
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };
  return { from: query };
}

test('Clip novo sem o streamer na legenda não conta, até a legenda o referir', async () => {
  const filename = path.resolve('src/lib/verification/verify.ts');
  const mod = new Module(filename, module); mod.filename = filename; mod.paths = module.paths;
  mod.require = n => n === 'server-only' ? {} : n === '@/lib/verification/match' ? load('src/lib/verification/match.ts') : require(n);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  const verify = mod.exports;

  const tables = {
    social_accounts: [{ id: 'acc', clipper_profile_id: 'clipper' }],
    leaderboard_participants: [{ leaderboard_id: 'lb', clipper_profile_id: 'clipper', status: 'active' }],
    leaderboards: [{ id: 'lb', name: 'WB3NJI', slug: 'wb3nji', creator_id: 'cr' }],
    creators: [{ id: 'cr', name: 'b3nji3311' }],
    stream_connections: [{ creator_id: 'cr', channel_name: 'wb3nji' }],
    videos: [
      { id: 'v-caption', social_account_id: 'acc', caption: 'L take @B3NJI #wb3nji' },
      { id: 'v-other', social_account_id: 'acc', caption: 'Muita aura #fy' },
      { id: 'v-empty', social_account_id: 'acc', caption: null },
    ],
    video_exclusions: [],
  };
  const db = fakeDb(tables);
  const account = tables.social_accounts[0];
  await verify.verifyNewVideos(db, account, tables.videos.map(v => v.id));
  assert.deepEqual(tables.video_exclusions.map(x => [x.video_id, x.reason]).sort(), [
    ['v-empty', verify.REASON_REJECTED], ['v-other', verify.REASON_REJECTED]]);

  // Sem mudanças na legenda, nada muda.
  await verify.reviewAutoExclusions(db, account);
  assert.equal(tables.video_exclusions.length, 2);

  // O clipper acrescenta a hashtag depois: o clip volta a contar.
  tables.videos.find(v => v.id === 'v-other').caption = 'Muita aura #fy #benji';
  await verify.reviewAutoExclusions(db, account);
  assert.deepEqual(tables.video_exclusions.map(x => x.video_id), ['v-empty']);

  // Uma exclusão feita à mão pelo streamer nunca é mexida.
  tables.video_exclusions.push({ id: 'manual', leaderboard_id: 'lb', video_id: 'v-caption', reason: 'Repost' });
  await verify.reviewAutoExclusions(db, account);
  assert.ok(tables.video_exclusions.some(x => x.id === 'manual'));
});
