-- Os prémios de um mês que já acabou não mudam: antes de o streamer alterar os prémios, guardam-se os que estavam
-- em vigor no fim do último mês fechado. Assim, prémios definidos em janeiro não são pedidos também para dezembro.
--
-- Cada linha vale até ao mês `period_key`, inclusive (desde a linha anterior). Sem linha para um mês, nada mudou desde
-- então e contam os prémios atuais.
create table if not exists public.reward_snapshots (
  leaderboard_id uuid not null references public.leaderboards (id) on delete cascade,
  period_key     text not null check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  rewards        jsonb not null, -- [{ position, amount_cents }]; vazio = mês sem prémios
  created_at     timestamptz not null default now(),
  primary key (leaderboard_id, period_key)
);

-- Só o servidor lê (as quantias podem estar ocultas na página pública).
alter table public.reward_snapshots enable row level security;
revoke all on public.reward_snapshots from anon, authenticated;
grant all on public.reward_snapshots to service_role;

create or replace function public.freeze_closed_rewards()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_board uuid;
  v_key   text;
begin
  if tg_op = 'DELETE' then v_board := old.leaderboard_id; else v_board := new.leaderboard_id; end if;

  -- Sem linha: a página está a ser apagada (cascade) ou não é mensal.
  select to_char((now() at time zone timezone) - interval '1 month', 'YYYY-MM') into v_key
  from public.leaderboards where id = v_board and period_mode = 'monthly';

  if v_key is not null then
    -- Só a primeira alteração depois do fecho do mês conta; as seguintes já encontram a linha.
    insert into public.reward_snapshots (leaderboard_id, period_key, rewards)
    select v_board, v_key, coalesce(jsonb_agg(jsonb_build_object('position', r.position, 'amount_cents', r.amount_cents)
      order by r.position), '[]'::jsonb)
    from public.rewards r where r.leaderboard_id = v_board
    on conflict (leaderboard_id, period_key) do nothing;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.freeze_closed_rewards() from public, anon, authenticated;

drop trigger if exists rewards_freeze_closed on public.rewards;
create trigger rewards_freeze_closed
  before insert or update or delete on public.rewards
  for each row execute function public.freeze_closed_rewards();

notify pgrst, 'reload schema';
