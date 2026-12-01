// Enche uma página de streamer com dados inventados (clippers, TikToks, rankings de vários meses, lives e votos).
// Uso:   node scripts/seed-fake-page.cjs <slug> [AAAA-MM de início, por omissão 2026-07]
// Apagar: node scripts/seed-fake-page.cjs <slug> --remover
// Tudo o que é criado tem ids "ficticio-<slug>-…" (contas, vídeos, lives), por isso sai sem tocar em dados reais.
const crypto = require('node:crypto');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');

loadEnvConfig(process.cwd());

const [slug, arg] = process.argv.slice(2);
const remove = arg === '--remover';
const startMonth = !remove && /^\d{4}-\d{2}$/.test(arg || '') ? arg : '2026-07';

const clippers = [
  ['Clips do Henrique', 'clipsdohenrique', 12400], ['Fazendeiro Moments', 'fazendeiromoments', 8300],
  ['Henrique sem filtro', 'henriquesemfiltro', 6100], ['Daily Fazendeiro', 'dailyfazendeiro', 5200],
  ['Os cortes do Henrique', 'oscortesdohenrique', 4100], ['Só mais um clip', 'somaisumclip_hf', 3600],
  ['Henrique Highlights', 'henriquehighlights', 2900], ['Cortes da live', 'cortesdalive_hf', 2300],
  ['Fazendeiro On Repeat', 'fazendeironrepeat', 1700], ['Clips da comunidade', 'clipsdacomunidade_hf', 1200],
  ['Henrique em 60s', 'henriqueem60s', 900], ['Momentos épicos HF', 'momentosepicoshf', 650],
];
const titles = ['Noite de ranked', 'Reagir aos vossos clips', 'Torneio com a malta', 'Speedrun até às 4 da manhã', 'Q&A sem filtros',
  'Primeira vez neste jogo', 'Maratona de GTA RP', 'Desafios da chat', 'Setup novo', 'Rage quit histórico', 'Karaoke na stream',
  'Just chatting com convidado', 'Minecraft hardcore', 'Tentar ganhar 10 seguidas', 'A live mais caótica do mês', 'Terror às escuras',
  'Receitas com a chat', 'Duo com amigos', 'Domingo calmo', 'Noite de Among Us'];

// Números sempre iguais para o mesmo slug (correr duas vezes dá os mesmos dados).
let seed = [...String(slug)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const pick = list => list[Math.floor(random() * list.length)];
const int = (min, max) => Math.floor(min + random() * (max - min + 1));

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!slug || !url || !key) { console.error('Uso: node scripts/seed-fake-page.cjs <slug> [AAAA-MM | --remover] (precisa do .env.local)'); process.exitCode = 1; return; }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const must = async (label, promise) => { const { data, error } = await promise; if (error) throw new Error(`${label}: ${error.message}`); return data; };
  const tag = `ficticio-${slug}-`;

  const board = await must('competição', db.from('leaderboards').select('*').eq('slug', slug).single());

  // ─── Apagar o que foi inventado ───
  const accounts = await must('contas', db.from('social_accounts').select('id,clipper_profile_id').like('provider_user_id', `${tag}%`));
  const profileIds = accounts.map(a => a.clipper_profile_id);
  if (profileIds.length) await must('perfis', db.from('clipper_profiles').delete().in('id', profileIds)); // apaga contas, vídeos e participações em cascata
  await must('lives', db.from('creator_lives').delete().eq('creator_id', board.creator_id).like('external_id', `${tag}%`));
  if (remove) {
    await must('ranking', db.rpc('recompute_leaderboard', { p_leaderboard_id: board.id }));
    console.log(`Dados inventados apagados de /${slug}.`);
    return;
  }

  // A competição passa a começar no mês de início, para os meses anteriores aparecerem.
  const tz = board.timezone || 'Europe/Lisbon';
  const startsAt = new Date(`${startMonth}-01T00:00:00Z`);
  startsAt.setUTCHours(startsAt.getUTCHours() - (tz === 'Europe/Lisbon' || tz === 'Europe/London' ? 1 : 0)); // 1 de julho, hora de verão
  if (new Date(board.starts_at) > startsAt) await must('início', db.from('leaderboards').update({ starts_at: startsAt.toISOString() }).eq('id', board.id));

  const now = new Date();
  const months = [];
  for (let d = new Date(`${startMonth}-01T00:00:00Z`); d <= now; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 7));
  const currentMonth = now.toISOString().slice(0, 7);

  // ─── Lives (para o Absolute Cinema) ───
  const lives = [];
  for (const month of months) {
    const [y, m] = month.split('-').map(Number);
    const last = month === currentMonth ? now.getUTCDate() : new Date(Date.UTC(y, m, 0)).getUTCDate();
    for (let day = 1; day <= last; day++) {
      if (random() < 0.45) continue;
      const start = new Date(Date.UTC(y, m - 1, day, int(18, 21), 0));
      if (start > now) continue;
      lives.push({ creator_id: board.creator_id, platform: 'twitch', channel_id: 'ficticio', external_id: `${tag}${month}-${day}`,
        title: pick(titles), started_at: start.toISOString(), ended_at: new Date(+start + int(2, 5) * 3600e3).toISOString(),
        last_seen_at: new Date(+start + 3 * 3600e3).toISOString(), is_live: false,
        thumbnail_url: `/demo/lives/live-${int(1, 19)}.jpg`, watch_url: `https://www.twitch.tv/videos/${int(1e9, 2e9)}` });
    }
  }
  const savedLives = await must('lives', db.from('creator_lives').insert(lives).select('id,started_at'));

  // Votos (1 a 10) de "espectadores" inventados: cada live tem a sua média.
  const ratings = [];
  for (const live of savedLives) {
    const mean = Math.max(4, Math.min(9.6, 8 + (random() + random() + random() - 1.5) * 1.6));
    for (let i = 0, n = int(15, 90); i < n; i++) {
      const score = Math.max(1, Math.min(10, Math.round(mean + (random() + random() - 1) * 2.5)));
      ratings.push({ live_id: live.id, voter_hash: crypto.randomBytes(32).toString('hex'), score });
    }
  }
  for (let i = 0; i < ratings.length; i += 1000) await must('votos', db.from('live_ratings').insert(ratings.slice(i, i + 1000)));

  // ─── Clippers, contas TikTok e participações ───
  const liveDates = savedLives.map(l => l.started_at);
  const videos = [];
  const participants = [];
  for (const [index, [name, username, followers]] of clippers.entries()) {
    const profile = (await must('perfil', db.from('clipper_profiles').insert({ display_name: name, avatar_url: `/demo/avatars/a${(index % 17) + 1}.jpg` }).select('id').single()));
    const account = await must('conta', db.from('social_accounts').insert({ clipper_profile_id: profile.id, provider: 'tiktok',
      provider_user_id: `${tag}${username}`, username, display_name: name, follower_count: followers,
      likes_count: followers * int(40, 300), video_count: int(30, 200), status: 'revoked' }).select('id').single());
    // Os primeiros entram logo no início; os outros vão chegando ao longo dos meses.
    const joinMonth = months[Math.min(months.length - 1, index < 6 ? 0 : int(0, months.length - 1))];
    const participant = await must('participação', db.from('leaderboard_participants').insert({ leaderboard_id: board.id,
      clipper_profile_id: profile.id, joined_at: `${joinMonth}-01T10:00:00Z` }).select('id').single());
    participants.push({ id: participant.id, accountId: account.id });

    const strength = 1.6 - index * 0.11; // os primeiros da lista têm mais views
    let n = 0;
    for (const month of months.filter(m => m >= joinMonth)) {
      const [y, m] = month.split('-').map(Number);
      const last = month === currentMonth ? now.getUTCDate() : new Date(Date.UTC(y, m, 0)).getUTCDate();
      for (let i = 0, count = month === currentMonth ? int(0, 2) : int(3, 11); i < count; i++) {
        const published = new Date(Date.UTC(y, m - 1, int(1, last), int(9, 23), int(0, 59)));
        if (published > now) continue;
        // Metade dos clips diz de que live é (#dd/mm), para aparecerem por baixo dessa live.
        const live = liveDates.filter(d => d.slice(0, 7) === month && new Date(d) <= published).at(-1);
        const tagLive = live && random() < 0.6 ? ` #${live.slice(8, 10)}/${live.slice(5, 7)}` : '';
        const views = Math.round(Math.exp(9 + random() * 3.2) * strength);
        videos.push({ social_account_id: account.id, provider: 'tiktok', provider_video_id: `${tag}${username}-${n++}`,
          caption: `${pick(['Momento épico', 'Não acredito nisto', 'A chat foi à loucura', 'Isto aconteceu mesmo', 'O melhor da live', 'Clip do dia'])}${tagLive}`,
          duration_seconds: int(12, 58), published_at: published.toISOString(),
          latest_views: views, latest_likes: Math.round(views * (0.05 + random() * 0.08)),
          latest_comments: Math.round(views * (0.002 + random() * 0.006)), latest_shares: Math.round(views * (0.001 + random() * 0.005)),
          metrics_updated_at: now.toISOString() });
      }
    }
  }
  const savedVideos = [];
  for (let i = 0; i < videos.length; i += 500) savedVideos.push(...await must('vídeos', db.from('videos').insert(videos.slice(i, i + 500)).select('id,social_account_id,published_at,latest_views,latest_likes,latest_comments,latest_shares')));
  const metrics = savedVideos.map(v => ({ video_id: v.id, views: v.latest_views, likes: v.latest_likes, comments: v.latest_comments, shares: v.latest_shares }));
  for (let i = 0; i < metrics.length; i += 1000) await must('métricas', db.from('video_metrics').insert(metrics.slice(i, i + 1000)));

  // ─── Rankings: meses passados e histórico calculados aqui; o mês atual e "all" pela função da base de dados ───
  const entriesFor = (periodKey, filter) => {
    const rows = participants.map(p => {
      const list = savedVideos.filter(v => v.social_account_id === p.accountId && filter(v));
      const sum = k => list.reduce((s, v) => s + v[k], 0);
      const best = [...list].sort((a, b) => b.latest_views - a.latest_views)[0];
      return { leaderboard_id: board.id, participant_id: p.id, period_key: periodKey, total_views: sum('latest_views'), total_likes: sum('latest_likes'),
        total_comments: sum('latest_comments'), total_shares: sum('latest_shares'), video_count: list.length,
        avg_views: list.length ? Math.floor(sum('latest_views') / list.length) : 0, best_video_id: best?.id ?? null };
    }).sort((a, b) => b.total_views - a.total_views || b.video_count - a.video_count);
    rows.forEach((row, i) => { row.rank = i + 1; });
    return rows;
  };
  let previous = null;
  const entries = [];
  for (const month of months.filter(m => m !== currentMonth)) {
    const rows = entriesFor(month, v => v.published_at.startsWith(month));
    rows.forEach(row => { row.previous_rank = previous?.get(row.participant_id) ?? null; });
    previous = new Map(rows.map(r => [r.participant_id, r.rank]));
    entries.push(...rows);
  }
  entries.push(...entriesFor('history', () => true).map(row => ({ ...row, rank: null, previous_rank: null })));
  await must('ranking', db.from('leaderboard_entries').upsert(entries, { onConflict: 'leaderboard_id,participant_id,period_key' }));
  await must('ranking atual', db.rpc('recompute_leaderboard', { p_leaderboard_id: board.id }));

  console.log(`/${slug}: ${clippers.length} clippers, ${savedVideos.length} TikToks, ${savedLives.length} lives com ${ratings.length} votos, meses ${months[0]} a ${months.at(-1)}.`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
