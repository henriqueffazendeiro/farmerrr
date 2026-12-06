-- "Como funciona": o streamer pode pôr uma imagem ou um vídeo (ex.: um tutorial gravado no telemóvel)
-- no topo da janela de regras da página dele. Fica num bucket público porque a página é pública.
alter table public.leaderboards
  add column if not exists how_media_url  text,
  add column if not exists how_media_type text check (how_media_type in ('image', 'video'));

-- 50 MB: chega para um vídeo curto de telemóvel. O browser envia o ficheiro diretamente para o Storage
-- (URL de envio assinado pelo servidor), por isso o limite de 4,5 MB das funções da Vercel não se aplica.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('page-media', 'page-media', true, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'page-media: leitura pública'
  ) then
    create policy "page-media: leitura pública"
      on storage.objects for select
      to anon, authenticated
      using (bucket_id = 'page-media');
  end if;
end
$$;

-- A escrita só acontece com o service_role ou com um URL de envio assinado pelo servidor.
