const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function load(relative, mocks = {}) {
  const filename = path.resolve(relative);
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod.require = name => name in mocks ? mocks[name] : require(name);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
  return mod.exports;
}

const fees = load('src/lib/prizes/fees.ts');
const model = load('src/lib/prizes/model.ts', { '@/lib/period': { ALL_TIME: 'all' }, './fees': fees });

test('Fee percentage matches the reference values', () => {
  for (const [euros, percent] of [[100, 12], [300, 5.2], [500, 4.8], [1000, 4.3], [2000, 3.1], [5000, 2.3]]) {
    assert.equal(fees.feePercent(euros * 100), percent, `${euros} €`);
  }
});

test('The farmerrr target T goes 10 € → 15 € → 25 € linearly', () => {
  assert.equal(fees.targetCents(10000), 1000);
  assert.equal(fees.targetCents(30000), 1000);
  assert.equal(fees.targetCents(40000), 1250);
  assert.equal(fees.targetCents(50000), 1500);
  assert.equal(fees.targetCents(75000), 2000);
  assert.equal(fees.targetCents(100000), 2500);
  assert.equal(fees.targetCents(500000), 2500);
});

test('Automatic payment: fee and 2,10 € per winner come out of each prize', () => {
  // Prémio total de 300 € (5,2%): 1.º 200 €, 2.º 100 €.
  const { percent, places } = fees.prizeBreakdown(30000, [20000, 10000]);
  assert.equal(percent, 5.2);
  assert.deepEqual(places[0], { prizeCents: 20000, feeCents: 1040, stripeCents: 210, netCents: 18750 });
  assert.deepEqual(places[1], { prizeCents: 10000, feeCents: 520, stripeCents: 210, netCents: 9270 });
});

test('Members skip the farmerrr part but still pay Stripe costs', () => {
  assert.equal(fees.feePercent(10000, { member: true }), 2);
  const { places } = fees.prizeBreakdown(10000, [10000], { member: true });
  assert.deepEqual(places[0], { prizeCents: 10000, feeCents: 200, stripeCents: 210, netCents: 9590 });
  assert.equal(fees.manualFeeCents(10000, [10000], { member: true }), 0);
});

test('Manual delivery: the streamer pays only the farmerrr part, without Stripe costs', () => {
  // 300 €: T = 10 € → 3,4% (3,33… arredondado para cima).
  assert.equal(fees.manualFeePercent(30000), 3.4);
  assert.equal(fees.manualFeeCents(30000, [20000, 10000]), 1020);
  // 100 €: T = 10 € → 10%.
  assert.equal(fees.manualFeeCents(10000, [10000]), 1000);
  // 1000 €: T = 25 € → 2,5%.
  assert.equal(fees.manualFeeCents(100000, [50000, 30000, 20000]), 2500);
});

test('Prizes: at least 100 € in total and 10 € per paid place', () => {
  assert.equal(fees.prizeProblem([]), null);
  assert.equal(fees.prizeProblem([0, 0]), null);
  assert.equal(fees.prizeProblem([10000]), null);
  assert.equal(fees.prizeProblem([6000, 3000, 1000]), null);
  assert.match(fees.prizeProblem([5000, 4000]), /100 €/);
  assert.match(fees.prizeProblem([9500, 500]), /10 €/);
  assert.equal(fees.automaticAllowed(10000, [10000]), true);
  assert.equal(fees.automaticAllowed(9900, [9900]), false);
  assert.equal(fees.automaticAllowed(10000, [9500, 500]), false);
});

test('Each prize goes to whoever finished in that position; empty positions are not charged', () => {
  const rewards = [{ position: 2, amount_cents: 20000 }, { position: 1, amount_cents: 30000 }, { position: 3, amount_cents: 10000 },
    { position: 4, amount_cents: null }];
  const ranked = [{ rank: 1, participantId: 'p1', clipperProfileId: 'c1' }, { rank: 2, participantId: 'p2', clipperProfileId: 'c2' },
    { rank: 4, participantId: 'p4', clipperProfileId: 'c4' }];
  assert.deepEqual(model.splitPrizes(rewards, ranked), [
    { position: 1, amountCents: 30000, participantId: 'p1', clipperProfileId: 'c1' },
    { position: 2, amountCents: 20000, participantId: 'p2', clipperProfileId: 'c2' },
  ]);
});

test('Months before January 2027 have no farmerrr fee', () => {
  assert.equal(fees.feeFreePeriod('2026-12'), true);
  assert.equal(fees.feeFreePeriod('2027-01'), false);
  assert.equal(fees.feeFreePeriod('2027-12'), false);
  assert.equal(fees.feeFreePeriod('all'), false);
});

test('Changing the prizes later does not change months that already closed', () => {
  const now = [{ position: 1, amount_cents: 20000 }];
  const old = [{ position: 1, amount_cents: 10000 }];
  const snapshots = [{ period_key: '2026-12', rewards: [] }, { period_key: '2026-10', rewards: old }];
  assert.deepEqual(model.rewardsForPeriod(snapshots, now, '2026-09'), old);
  assert.deepEqual(model.rewardsForPeriod(snapshots, now, '2026-11'), []);
  assert.deepEqual(model.rewardsForPeriod(snapshots, now, '2026-12'), []);
  assert.deepEqual(model.rewardsForPeriod(snapshots, now, '2027-01'), now);
  assert.deepEqual(model.rewardsForPeriod([], now, '2026-12'), now);
});

test('Monthly boards can pay past months only; fixed boards only after they end', () => {
  const monthly = { period_mode: 'monthly', ends_at: null, status: 'active' };
  assert.deepEqual(model.closedPeriods(monthly, ['all', '2026-09', '2026-11', '2026-10', '2026-10'], '2026-11'), ['2026-10', '2026-09']);
  const fixed = { period_mode: 'fixed', ends_at: '2026-11-01T00:00:00Z', status: 'active' };
  assert.deepEqual(model.closedPeriods(fixed, ['all'], 'all', Date.parse('2026-10-31T00:00:00Z')), []);
  assert.deepEqual(model.closedPeriods(fixed, ['all'], 'all', Date.parse('2026-11-02T00:00:00Z')), ['all']);
  assert.deepEqual(model.closedPeriods({ ...fixed, ends_at: null, status: 'ended' }, ['all'], 'all'), ['all']);
  const endedMonthly = { period_mode: 'monthly', ends_at: '2026-11-21T15:24:00Z', status: 'active' };
  assert.deepEqual(model.closedPeriods(endedMonthly, ['2026-11', '2026-10'], '2026-11', Date.parse('2026-11-21T16:00:00Z')), ['2026-11', '2026-10']);
  assert.deepEqual(model.closedPeriods(endedMonthly, ['2026-11', '2026-10'], '2026-11', Date.parse('2026-11-21T15:00:00Z')), ['2026-10']);
});

const period = load('src/lib/period.ts');

test('Automatic monthly competitions: the counter goes to the 1st of next month at midnight', () => {
  const lb = { period_mode: 'monthly', timezone: 'Europe/Lisbon', status: 'active', ends_at: null };
  const end = period.currentPeriodEnd(lb);
  const local = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(end));
  assert.equal(local, '01, 00:00');
  assert.equal(period.currentPeriodEnd({ ...lb, status: 'ended' }), null);
});

test('A competition can start later: countdown to the start, and no prizes for earlier months', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  const lb = { period_mode: 'monthly', timezone: 'Europe/Lisbon', status: 'active', starts_at: '2027-02-01T00:00:00.000Z' };
  assert.equal(period.upcomingStart(lb, now), lb.starts_at);
  assert.equal(period.upcomingStart(lb, Date.parse('2027-02-01T00:00:00Z')), null);
  assert.equal(period.upcomingStart({ ...lb, status: 'ended' }, now), null);
  assert.equal(period.startPeriodKey(lb), '2027-02');
  // Meia-noite de 1 de julho em Lisboa ainda é 30 de junho em UTC.
  assert.equal(period.startPeriodKey({ ...lb, starts_at: '2027-06-30T23:00:00Z' }), '2027-07');
  const { startDateProblem } = load('src/lib/onboarding/schema.ts', {
    '@/lib/leaderboards/reward-positions': { MAX_REWARD_POSITIONS: 20 }, '@/lib/prizes/fees': fees });
  assert.equal(startDateProblem('2026-12-01T00:00:00Z', now), null);
  assert.equal(startDateProblem('2027-01-01T00:00:00Z', now), null);
  assert.ok(startDateProblem('2026-11-01T00:00:00Z', now));
  assert.ok(startDateProblem('2027-03-01T00:00:00Z', now));
});

test('A live has a score with votes or clips; only without both it has none', () => {
  const { withPerformance, scoreOf, hasScore } = load('src/components/lives/scale.ts', { './live-clips': { demoClipsForLive: () => [] } });
  const live = (date, count = 0, average = 0) => ({ date, title: '', average, count, open: true, thumbnail: null, vod: null });
  const clip = views => ({ views, likes: 1, comments: 0, shares: 0 });
  const clips = { a: [], b: [clip(100)], c: [clip(5000), clip(900)], d: [] };
  const [none, few, many, voted] = withPerformance([live('a'), live('b'), live('c'), live('d', 1, 9)], item => clips[item.date]);
  assert.equal(hasScore(none), false); assert.equal(scoreOf(none), 0);
  assert.equal(hasScore(voted), true); assert.ok(scoreOf(voted) >= 1);
  assert.equal(hasScore(few), true); assert.ok(scoreOf(many) > scoreOf(few));
  assert.equal(hasScore(withPerformance([live('a')], () => [])[0]), false);
});

test('Channel accepts a name, with or without @, or a pasted link', () => {
  const { normalizeStreamChannel: channel } = load('src/lib/streams/public-input.ts');
  for (const input of ['teste', '@teste', 'https://www.youtube.com/@teste', 'youtube.com/@teste', 'https://youtube.com/@teste?si=abc', 'https://www.youtube.com/@teste/streams', '@https://www.youtube.com/@teste'])
    assert.equal(channel('youtube', input), 'https://www.youtube.com/@teste', input);
  for (const input of ['Teste', '@teste', 'twitch.tv/teste', 'https://m.twitch.tv/teste']) assert.equal(channel('twitch', input), 'https://www.twitch.tv/teste', input);
  assert.equal(channel('kick', 'www.kick.com/teste'), 'https://kick.com/teste');
  assert.throws(() => channel('twitch', 'kick.com/teste'));
  assert.throws(() => channel('youtube', 'https://www.youtube.com/watch?v=abc'));
  assert.equal(channel('kick', '@teste'), channel('kick', 'teste'));
});

test('A new page cannot be created with less than 100 € in prizes or less than 10 € per place', () => {
  const { onboardingSchema } = load('src/lib/onboarding/schema.ts', {
    '@/lib/leaderboards/reward-positions': { MAX_REWARD_POSITIONS: 20 }, '@/lib/prizes/fees': fees });
  const base = { period: 'monthly', startsAt: '2026-12-01T00:00:00Z', endsAt: null, timezone: 'Europe/Lisbon', platform: 'youtube', channel: '@teste' };
  const ok = rewards => onboardingSchema.safeParse({ ...base, rewards }).success;
  // Sem prémios não se cria a página.
  assert.equal(ok([]), false);
  assert.equal(ok(undefined), false);
  assert.equal(ok([{ position: 1, amountCents: 10000 }]), true);
  assert.equal(ok([{ position: 1, amountCents: 5000 }, { position: 2, amountCents: 4000 }]), false);
  assert.equal(ok([{ position: 1, amountCents: 9500 }, { position: 2, amountCents: 500 }]), false);
});
