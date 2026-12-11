-- DGS Gestion : cachet de la filiale (Mikode, 2026-12-10).
-- Chaque pays charge l'image de son cachet dans Paramètres ; il est apposé sur les documents PDF
-- (bons de commande, factures, PV, proformas, bons à payer, bons de dépense), à côté des signatures
-- de celui qui a initié et de celui qui a validé.
-- Fichier dans le stockage privé « cachets », rangé dans {code du pays}/… ; lisible par toute
-- personne connectée (pour afficher les documents), déposé seulement par qui gère les paramètres.

alter table public.pays add column if not exists cachet_chemin text;

create or replace function public.definir_cachet(p_chemin text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := public.pays_courant();
begin
  if not public.a_droit('param.gerer') then raise exception 'Vous n''avez pas le droit de modifier le cachet de la filiale.'; end if;
  if p_chemin is not null and (p_chemin not like v || '/%' or p_chemin like '%..%') then
    raise exception 'Fichier de cachet invalide.';
  end if;
  update pays set cachet_chemin = p_chemin where code = v;
end $$;
revoke all on function public.definir_cachet(text) from public;
grant execute on function public.definir_cachet(text) to authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('cachets', 'cachets', false, 2097152, array['image/png','image/jpeg','image/webp'])
    on conflict (id) do nothing;
    execute $p$drop policy if exists "cachets : dépôt" on storage.objects$p$;
    execute $p$create policy "cachets : dépôt" on storage.objects for insert to authenticated
      with check (bucket_id = 'cachets' and (storage.foldername(name))[1] = public.pays_courant() and public.a_droit('param.gerer'))$p$;
    execute $p$drop policy if exists "cachets : lecture" on storage.objects$p$;
    execute $p$create policy "cachets : lecture" on storage.objects for select to authenticated
      using (bucket_id = 'cachets')$p$;
  end if;
end $$;
