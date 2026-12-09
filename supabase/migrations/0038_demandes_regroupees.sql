-- DGS Gestion : demandes d'achat multi-lignes regroupées en bon de commande (Mikode, 2026-12-09).
-- Complète 0036 :
--   1. Le RLA, le chef de projet (PM) et le Responsable technique (RT) initient une demande d'achat
--      avec plusieurs lignes d'articles (quantité, unité, prix estimé facultatif, fournisseur suggéré).
--      Elle est soumise au RAF et au DO.
--   2. Le RAF ou le DO coche une ou plusieurs demandes (même imputation) et les valide ensemble en un
--      seul bon de commande : il fixe le fournisseur, les prix et les quantités définitifs. Le bon
--      naît « Validé » par lui. Il peut aussi rejeter une demande, avec motif.
--   3. Personne ne valide sa propre demande. Le valideur est notifié de chaque demande ; le demandeur
--      est prévenu quand sa demande est commandée ou rejetée.

-- ---------------------------------------------------------------------------
-- Droits par poste
-- ---------------------------------------------------------------------------
update public.permissions set libelle = 'Initier une demande d''achat (plusieurs lignes d''articles)' where cle = 'da.demander';
update public.permissions set libelle = 'Valider les demandes d''achat en bon de commande (RAF ou DO)' where cle = 'bc.valider';
update public.permissions set libelle = 'Créer un bon de commande sans demande d''achat' where cle = 'bc.initier';
delete from public.permissions_poste where cle = 'bc.initier' and poste in ('rla','cp','rt');
insert into public.permissions_poste (poste, cle) values
  ('rla', 'da.demander'), ('cp', 'da.demander'), ('rt', 'da.demander'),
  ('raf', 'bc.valider'),  ('do', 'bc.valider')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Lignes des demandes et lien demande → bon de commande (plusieurs demandes par bon)
-- ---------------------------------------------------------------------------
alter table public.demandes_achat add column if not exists fournisseur_suggere text;
alter table public.demandes_achat add column if not exists bon_commande_id uuid references public.bons_commande(id) on delete set null;
create index if not exists demandes_achat_bon_idx on public.demandes_achat (bon_commande_id);

create table public.lignes_demande_achat (
  id             uuid primary key default gen_random_uuid(),
  demande_id     uuid not null references public.demandes_achat(id) on delete cascade,
  ordre          int not null default 1,
  article_id     uuid references public.articles(id) on delete set null,
  designation    text not null check (trim(designation) <> ''),
  unite          text,
  quantite       numeric(14,3) not null check (quantite > 0),
  prix_estime_ht numeric(14,0) check (prix_estime_ht >= 0)
);
create index on public.lignes_demande_achat (demande_id, ordre);
alter table public.lignes_demande_achat enable row level security;
create policy lecture on public.lignes_demande_achat for select to authenticated
  using (exists (select 1 from public.demandes_achat d where d.id = demande_id));
grant select, insert, update, delete on public.lignes_demande_achat to authenticated;

-- Le demandeur voit le bon de commande qui regroupe sa demande.
drop policy if exists lecture on public.bons_commande;
create policy lecture on public.bons_commande for select to authenticated
  using (public.voit_achats(chantier_id, initie_par)
         or (demande_id is not null and public.voit_achats(chantier_id, (select d.demandeur_id from public.demandes_achat d where d.id = demande_id)))
         or exists (select 1 from public.demandes_achat d where d.bon_commande_id = bons_commande.id and d.demandeur_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- Contrôle commun des lignes d'articles
-- ---------------------------------------------------------------------------
-- p_prix : nom du champ prix ('prix_unitaire_ht' ou 'prix_estime_ht') ; p_prix_requis : prix obligatoire.
create or replace function public.controler_lignes_achat(p_lignes jsonb, p_prix text, p_prix_requis boolean)
returns numeric language plpgsql immutable as $f$
declare v_l jsonb; v_i int := 0; v_total numeric := 0; v_q numeric; v_pu numeric;
begin
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Ajoutez au moins une ligne d''article.';
  end if;
  for v_l in select * from jsonb_array_elements(p_lignes) loop
    v_i := v_i + 1;
    if trim(coalesce(v_l->>'designation', '')) = '' then raise exception 'Ligne % : indiquez la désignation de l''article.', v_i; end if;
    begin
      v_q := (v_l->>'quantite')::numeric; v_pu := nullif(v_l->>p_prix, '')::numeric;
    exception when others then raise exception 'Ligne % : quantité ou prix invalide.', v_i;
    end;
    if v_q is null or v_q <= 0 then raise exception 'Ligne % : la quantité doit être supérieure à zéro.', v_i; end if;
    if v_pu is not null and v_pu < 0 then raise exception 'Ligne % : le prix ne peut pas être négatif.', v_i; end if;
    if p_prix_requis and v_pu is null then raise exception 'Ligne % : indiquez le prix unitaire HT.', v_i; end if;
    v_total := v_total + round(v_q * coalesce(v_pu, 0));
  end loop;
  return v_total;
end $f$;

-- Imputation choisie par l'utilisateur, contrôlée selon son périmètre. 'FG' = frais généraux.
create or replace function public.imputation_achat(p_imputation text)
returns uuid language plpgsql stable security definer set search_path = public as $f$
declare v_ch uuid;
begin
  if coalesce(trim(p_imputation), '') = '' then raise exception 'Choisissez le projet ou les frais généraux.'; end if;
  if p_imputation = 'FG' then
    if not (public.est_global() or public.a_droit('fg.saisir')) then
      raise exception 'Vous ne pouvez imputer un achat qu''à vos projets.';
    end if;
    return null;
  end if;
  select id into v_ch from chantiers where id = p_imputation::uuid and pays = public.pays_courant();
  if v_ch is null then raise exception 'Projet introuvable.'; end if;
  if not (v_ch in (select public.mes_chantiers())) then raise exception 'Ce projet n''est pas dans votre périmètre.'; end if;
  return v_ch;
end $f$;

-- ---------------------------------------------------------------------------
-- 1. Demande d'achat multi-lignes (RLA, PM, RT)
-- ---------------------------------------------------------------------------
create or replace function public.creer_demande_achat(p_objet text, p_imputation text, p_lignes jsonb,
                                                      p_details text default null, p_besoin_le date default null,
                                                      p_fournisseur text default null)
returns text language plpgsql security definer set search_path = public as $f$
declare v_ch uuid; v_total numeric; v_objet text; v_id uuid; v_num text; v_n int; v_pays text := public.pays_courant();
begin
  if not public.a_droit('da.demander') then raise exception 'Vous n''avez pas le droit d''initier une demande d''achat.'; end if;
  v_total := public.controler_lignes_achat(p_lignes, 'prix_estime_ht', false);
  v_ch := public.imputation_achat(p_imputation);
  v_n := jsonb_array_length(p_lignes);
  v_objet := coalesce(nullif(trim(coalesce(p_objet, '')), ''),
                      trim(p_lignes->0->>'designation') || case when v_n > 1 then ' et ' || (v_n - 1) || ' autre(s) article(s)' else '' end);
  insert into demandes_achat (chantier_id, objet, details, montant_estime, besoin_le, fournisseur_suggere)
  values (v_ch, v_objet, nullif(trim(coalesce(p_details, '')), ''), nullif(v_total, 0), p_besoin_le, nullif(trim(coalesce(p_fournisseur, '')), ''))
  returning id, numero into v_id, v_num;
  insert into lignes_demande_achat (demande_id, ordre, article_id, designation, unite, quantite, prix_estime_ht)
  select v_id, e.ord::int,
         (select a.id from articles a where a.id = nullif(e.l->>'article_id', '')::uuid and (a.pays = v_pays or a.pays is null)),
         trim(e.l->>'designation'), nullif(trim(coalesce(e.l->>'unite', '')), ''),
         (e.l->>'quantite')::numeric, nullif(e.l->>'prix_estime_ht', '')::numeric
  from jsonb_array_elements(p_lignes) with ordinality as e(l, ord);
  return v_num;
end $f$;

-- ---------------------------------------------------------------------------
-- 2. Le RAF ou le DO valide une ou plusieurs demandes en un seul bon de commande
-- ---------------------------------------------------------------------------
-- p_lignes : lignes définitives (prix unitaire HT obligatoire) ; vide = lignes des demandes avec leur prix estimé.
create or replace function public.commander_demandes(p_demandes uuid[], p_fournisseur text, p_lignes jsonb default null,
                                                     p_taux_tva numeric default null, p_livraison date default null,
                                                     p_objet text default null)
returns text language plpgsql security definer set search_path = public as $f$
declare
  v_pays text := public.pays_courant(); v_n int; v_imps int; v_ch uuid; v_total numeric; v_lignes jsonb;
  v_objet text; v_id uuid; v_num text;
begin
  if not public.a_droit('bc.valider') then raise exception 'Seuls le RAF et le DO valident les demandes en bon de commande.'; end if;
  if p_demandes is null or cardinality(p_demandes) = 0 then raise exception 'Cochez au moins une demande d''achat.'; end if;
  if coalesce(trim(p_fournisseur), '') = '' then raise exception 'Indiquez le fournisseur.'; end if;

  perform 1 from demandes_achat where id = any(p_demandes) order by id for update;
  select count(*), count(distinct coalesce(chantier_id::text, 'FG')), min(chantier_id::text)::uuid
    into v_n, v_imps, v_ch
  from demandes_achat where id = any(p_demandes) and pays = v_pays and statut = 'Soumise';
  if v_n <> cardinality(array(select distinct unnest(p_demandes))) then
    raise exception 'Une des demandes est introuvable ou déjà traitée.';
  end if;
  if v_imps > 1 then raise exception 'Les demandes regroupées doivent avoir la même imputation (même projet, ou toutes en frais généraux).'; end if;
  if exists (select 1 from demandes_achat where id = any(p_demandes) and demandeur_id = auth.uid()) then
    raise exception 'Vous ne pouvez pas valider votre propre demande d''achat.';
  end if;

  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    select coalesce(jsonb_agg(jsonb_build_object('designation', l.designation, 'unite', l.unite, 'quantite', l.quantite,
                                                 'prix_unitaire_ht', l.prix_estime_ht, 'article_id', l.article_id)
                              order by d.numero, l.ordre), '[]'::jsonb)
      into v_lignes
    from lignes_demande_achat l join demandes_achat d on d.id = l.demande_id where d.id = any(p_demandes);
  else
    v_lignes := p_lignes;
  end if;
  v_total := public.controler_lignes_achat(v_lignes, 'prix_unitaire_ht', true);
  if v_total <= 0 then raise exception 'Le montant total du bon de commande doit être supérieur à zéro.'; end if;

  v_objet := nullif(trim(coalesce(p_objet, '')), '');
  if v_objet is null then
    select string_agg(objet, ' + ' order by numero) into v_objet from demandes_achat where id = any(p_demandes);
  end if;

  insert into bons_commande (demande_id, chantier_id, fournisseur, objet, montant_ht, taux_tva, livraison_le, statut, valide_par, valide_le)
  values (case when v_n = 1 then p_demandes[1] end, v_ch, trim(p_fournisseur), left(v_objet, 300), v_total,
          coalesce(p_taux_tva, public.parametre('tva', v_pays), 18), p_livraison, 'Validé', auth.uid(), now())
  returning id, numero into v_id, v_num;

  insert into lignes_bon_commande (bon_id, ordre, article_id, designation, unite, quantite, prix_unitaire_ht)
  select v_id, e.ord::int,
         (select a.id from articles a where a.id = nullif(e.l->>'article_id', '')::uuid and (a.pays = v_pays or a.pays is null)),
         trim(e.l->>'designation'), nullif(trim(coalesce(e.l->>'unite', '')), ''),
         (e.l->>'quantite')::numeric, (e.l->>'prix_unitaire_ht')::numeric
  from jsonb_array_elements(v_lignes) with ordinality as e(l, ord);

  update demandes_achat set statut = 'Commandée', bon_commande_id = v_id, traite_par = auth.uid(), traite_le = now()
  where id = any(p_demandes);
  return v_num;
end $f$;

-- Un valideur rejette une demande (avec motif) ; jamais la sienne.
create or replace function public.rejeter_demande_achat(p_id uuid, p_motif text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.a_droit('bc.valider') then raise exception 'Seuls le RAF et le DO traitent les demandes d''achat.'; end if;
  if coalesce(trim(p_motif), '') = '' then raise exception 'Indiquez le motif du rejet.'; end if;
  if exists (select 1 from demandes_achat where id = p_id and demandeur_id = auth.uid()) then
    raise exception 'Vous ne pouvez pas traiter votre propre demande d''achat.';
  end if;
  update demandes_achat set statut = 'Rejetée', motif_rejet = trim(p_motif), traite_par = auth.uid(), traite_le = now()
  where id = p_id and statut = 'Soumise';
  if not found then raise exception 'Seule une demande en attente peut être rejetée.'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Notifications : la demande va au RAF et au DO ; le demandeur apprend la commande ou le rejet.
-- ---------------------------------------------------------------------------
create or replace function public.notif_demande_achat()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_bc text;
begin
  if new.statut = 'Soumise' and (tg_op = 'INSERT' or old.statut is distinct from 'Soumise') then
    perform notifier_valideurs(titulaires_droit(new.pays, 'bc.valider'), new.pays, 'demande_achat', new.id::text,
      case when tg_op = 'INSERT' then 'Demande d''achat à valider : ' else 'Demande d''achat à reprendre : ' end || coalesce(new.numero, ''),
      coalesce(nom_de(new.demandeur_id), 'Un employé') || ' : « ' || new.objet || ' »'
        || coalesce(', estimé ' || montant_txt(new.montant_estime) || ' FCFA HT', '') || '.',
      '/achats', case when tg_op = 'INSERT' then new.demandeur_id else auth.uid() end);
  elsif tg_op = 'UPDATE' and old.statut = 'Soumise' and new.statut <> 'Soumise' then
    perform cloturer_notifications(new.pays, 'demande_achat', new.id::text);
    if new.statut = 'Rejetée' then
      perform notifier_decision(new.demandeur_id, new.pays, 'demande_achat', new.id::text,
        'Demande d''achat ' || coalesce(new.numero, '') || ' rejetée',
        '« ' || new.objet || ' »' || coalesce(' : ' || new.motif_rejet, '') || '.', '/achats');
    elsif new.statut = 'Commandée' and new.bon_commande_id is not null then
      select numero || ' chez ' || fournisseur into v_bc from bons_commande where id = new.bon_commande_id;
      perform notifier_decision(new.demandeur_id, new.pays, 'demande_achat', new.id::text,
        'Demande d''achat ' || coalesce(new.numero, '') || ' validée en bon de commande',
        '« ' || new.objet || ' » : bon de commande ' || coalesce(v_bc, '') || '.', '/achats');
    end if;
  end if;
  return null;
end $$;

grant execute on function public.creer_demande_achat(text, text, jsonb, text, date, text) to authenticated;
grant execute on function public.commander_demandes(uuid[], text, jsonb, numeric, date, text) to authenticated;
revoke execute on function public.imputation_achat(text) from public, anon;
grant execute on function public.imputation_achat(text) to authenticated;
