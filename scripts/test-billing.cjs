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
  mod.require = name => name === 'server-only' ? {} : name in mocks ? mocks[name] : require(name);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
  return mod.exports;
}

/** Base de dados falsa: guarda a linha de `subscriptions` e o dono do creator. */
function fakeDb(row) {
  const state = { row, writes: [] };
  const db = { from(table) {
    const builder = {
      select() { return builder; }, eq() { return builder; },
      async maybeSingle() { return { data: table === 'creators' ? { owner_id: 'owner' } : state.row, error: null }; },
      async upsert(value) { state.writes.push(value); state.row = { ...state.row, ...value }; return { error: null }; },
    };
    return builder;
  } };
  return { state, db };
}

function billing(row, env = {}) {
  const { state, db } = fakeDb(row);
  for (const name of ['STRIPE_SECRET_KEY', 'STRIPE_PRICE_YEARLY']) delete process.env[name];
  Object.assign(process.env, env);
  const mod = load('src/lib/billing/stripe.ts', { '@/lib/supabase/admin': { createAdminClient: () => db }, stripe: function Stripe() {} });
  return { mod, state };
}
const configured = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PRICE_YEARLY: 'price_y' };
const sub = (over = {}) => ({ id: 'sub_1', customer: 'cus_1', status: 'trialing', metadata: { profile_id: 'owner' },
  items: { data: [{ price: { id: 'price_y' } }] }, trial_end: 1767225600, current_period_end: 1767225600, ...over });

test('Membership is configured with the Stripe key and the yearly price only', () => {
  assert.equal(billing(null).mod.billingConfigured(), false);
  assert.equal(billing(null, configured).mod.billingConfigured(), true);
});

test('Members: active yearly or courtesy access (trialing / active / past_due); everyone else pays the fee', async () => {
  for (const [status, expected] of [['trialing', true], ['active', true], ['past_due', true], ['canceled', false], ['incomplete', false]]) {
    const { mod } = billing({ status, plan: 'yearly' }, configured);
    assert.equal(await mod.isMember('owner'), expected, status);
    assert.equal(await mod.creatorIsMember('creator'), expected, status);
  }
  assert.equal(await billing({ status: 'active', plan: 'cortesia' }).mod.isMember('owner'), true, 'cortesia');
  assert.equal(await billing(null, configured).mod.isMember('owner'), false, 'sem adesão');
});

test('Stripe subscription is saved with plan, dates and mapped status', async () => {
  const { mod, state } = billing(null, configured);
  await mod.saveSubscription(sub());
  assert.deepEqual(state.writes[0], { profile_id: 'owner', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', status: 'trialing',
    plan: 'yearly', trial_ends_at: '2026-01-01T00:00:00.000Z', current_period_end: '2026-01-01T00:00:00.000Z' });
  for (const [stripeStatus, ours] of [['unpaid', 'canceled'], ['incomplete_expired', 'canceled'], ['paused', 'canceled'], ['incomplete', 'incomplete']]) {
    const h = billing(null, configured);
    await h.mod.saveSubscription(sub({ status: stripeStatus }));
    assert.equal(h.state.writes[0].status, ours, stripeStatus);
  }
});

test('An old canceled subscription never overwrites the current active one', async () => {
  const { mod, state } = billing({ stripe_subscription_id: 'sub_new', status: 'active' }, configured);
  await mod.saveSubscription(sub({ id: 'sub_old', status: 'canceled' }));
  assert.equal(state.writes.length, 0);
  await mod.saveSubscription(sub({ id: 'sub_new', status: 'past_due' }));
  assert.equal(state.writes[0].status, 'past_due');
});

test('A subscription without profile is found through the Stripe customer', async () => {
  const { mod, state } = billing({ profile_id: 'owner' }, configured);
  await mod.saveSubscription(sub({ metadata: {} }));
  assert.equal(state.writes[0].profile_id, 'owner');
});

test('Membership lasts until 7 days after the month it ends, for paying that month’s prizes', () => {
  const billing = load('src/lib/billing/stripe.ts', { '@/lib/supabase/admin': { createAdminClient: () => ({}) }, stripe: function Stripe() {} });
  const january = { status: 'active', plan: 'cortesia', current_period_end: '2027-02-01T00:00:00+00:00' };
  assert.equal(billing.memberGraceEnd(january.current_period_end).toISOString(), '2027-02-08T00:00:00.000Z');
  assert.equal(billing.isMemberRow(january, Date.parse('2027-01-15T12:00:00Z')), true);
  assert.equal(billing.isMemberRow(january, Date.parse('2027-02-07T23:00:00Z')), true);
  assert.equal(billing.isMemberRow(january, Date.parse('2027-02-08T00:00:01Z')), false);
  // Uma adesão paga cancelada a meio do mês vale até 7 dias depois do fim desse mês.
  const canceled = { status: 'canceled', plan: 'yearly', current_period_end: '2027-03-14T10:00:00Z' };
  assert.equal(billing.isMemberRow(canceled, Date.parse('2027-04-05T00:00:00Z')), true);
  assert.equal(billing.isMemberRow(canceled, Date.parse('2027-04-09T00:00:00Z')), false);
  // Sem data de fim, cortesia é para sempre; sem subscrição, não é membro.
  assert.equal(billing.isMemberRow({ status: 'active', plan: 'cortesia', current_period_end: null }), true);
  assert.equal(billing.isMemberRow(null), false);
  assert.equal(billing.isMemberRow({ status: 'incomplete', plan: 'creator', current_period_end: '2027-01-01T00:00:00Z' }, Date.parse('2027-01-02T00:00:00Z')), false);
});

test('The courtesy-ended popup shows only after a courtesy with an end date expires', () => {
  const billing = load('src/lib/billing/stripe.ts', { '@/lib/supabase/admin': { createAdminClient: () => ({}) }, stripe: function Stripe() {} });
  const end = '2027-02-01T00:00:00+00:00';
  const january = { status: 'active', plan: 'cortesia', current_period_end: end };
  assert.equal(billing.endedCourtesy(january, Date.parse('2027-01-31T23:59:00Z')), null);
  assert.equal(billing.endedCourtesy(january, Date.parse('2027-02-01T00:00:00Z')), end);
  assert.equal(billing.memberLastDay(end), '7 de fevereiro');
  // Hora de verão: o fim de junho em Lisboa são as 23:00 UTC.
  assert.equal(billing.memberLastDay('2027-06-30T23:00:00Z'), '7 de julho');
  // Cortesia sem fim, adesão paga (ativa ou acabada) ou sem subscrição: nada a avisar.
  for (const row of [{ ...january, current_period_end: null }, { ...january, plan: 'yearly' }, { ...january, plan: 'yearly', status: 'canceled' }, null])
    assert.equal(billing.endedCourtesy(row, Date.parse('2027-03-01T00:00:00Z')), null);
});
