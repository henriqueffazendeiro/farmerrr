-- A página de demonstração (streamer-demo) não pertence a nenhuma conta: qualquer visitante a usa como se fosse o streamer,
-- e as alterações ficam só no browser. Por isso um creator pode ficar sem dono (owner_id null).
-- As políticas RLS (owner_id = auth.uid()) nunca dão acesso a um creator sem dono.
alter table public.creators alter column owner_id drop not null;

update public.creators c
set owner_id = null
from public.leaderboards l
where l.creator_id = c.id and l.slug = 'streamer-demo';
