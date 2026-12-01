-- Convites de acesso gratuito: um link /convite/<código> de uso único. Quem cria conta (ou faz o onboarding) depois de o abrir
-- fica com a página sempre ativa, sem passar pelo Checkout (subscrição com plano 'cortesia').
create table public.courtesy_invites (
  code       text primary key,
  note       text,
  created_at timestamptz not null default now(),
  used_by    uuid references public.profiles (id) on delete set null,
  used_at    timestamptz
);

-- Sem políticas: só o servidor (service role) lê e escreve.
alter table public.courtesy_invites enable row level security;
