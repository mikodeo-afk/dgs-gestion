-- DGS Gestion : signature de chaque utilisateur.
-- Chacun charge sa signature (image ou dessin à l'écran) ; elle est gardée dans le stockage privé
-- « signatures » et apposée sur les documents qu'il émet, vise ou valide (factures, PV, proformas,
-- dépenses, bons à payer, ouverture de chantier…). Tant qu'un compte n'a pas de signature,
-- l'application la lui demande à l'ouverture.
-- Le fichier est rangé dans {id du compte}/… : chacun ne dépose que dans son dossier ;
-- toute personne connectée peut lire les signatures pour afficher les documents.

alter table public.profils
  add column signature_chemin text,
  add column signature_le     timestamptz;

-- Seule la fonction enregistrer_ma_signature change la signature d'un compte.
create or replace function public.garde_signature()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and current_setting('dgs.signature', true) is distinct from 'on'
     and (new.signature_chemin is distinct from old.signature_chemin or new.signature_le is distinct from old.signature_le) then
    raise exception 'La signature se change seulement par son titulaire, depuis l''application.';
  end if;
  return new;
end $$;
create trigger garde_signature before update on public.profils
for each row execute function public.garde_signature();

-- Enregistre la signature déposée par la personne connectée (fichier dans son propre dossier).
create or replace function public.enregistrer_ma_signature(p_chemin text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.'; end if;
  if p_chemin is null or p_chemin not like auth.uid()::text || '/%' or p_chemin like '%..%' then
    raise exception 'Fichier de signature invalide.';
  end if;
  perform set_config('dgs.signature', 'on', true);
  update profils set signature_chemin = p_chemin, signature_le = now() where id = auth.uid();
  if not found then raise exception 'Compte introuvable.'; end if;
  perform set_config('dgs.signature', 'off', true);
end $$;
revoke all on function public.enregistrer_ma_signature(text) from public;
grant execute on function public.enregistrer_ma_signature(text) to authenticated;

-- Stockage privé des signatures : {id du compte}/signature-….png
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('signatures', 'signatures', false, 1048576, array['image/png','image/jpeg','image/webp'])
    on conflict (id) do nothing;
    execute $p$create policy "signatures : dépôt dans son dossier" on storage.objects for insert to authenticated
      with check (bucket_id = 'signatures' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy "signatures : lecture" on storage.objects for select to authenticated
      using (bucket_id = 'signatures')$p$;
  end if;
end $$;
