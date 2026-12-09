-- DGS Gestion : nouveau circuit des bons de commande (demande de Mikode, 2026-12-09).
-- Avant : le RLA initiait une demande d'achat, le RAF la transformait en bon de commande (un seul
-- montant), et seul le DO validait. Les chefs de projet et le Responsable technique n'avaient pas
-- accès aux achats.
-- Maintenant :
--   1. Le RLA, le chef de projet (PM) et le Responsable technique (RT) initient directement un bon de
--      commande, avec autant de lignes d'articles que nécessaire (désignation, quantité, unité, prix
--      unitaire HT). Le montant HT du bon est la somme des lignes.
--   2. Le bon est soumis au RAF ou au DO : l'un des deux le valide ou le rejette (droit « bc.valider »).
--   3. Personne ne valide un bon qu'il a initié. Le valideur est notifié (cloche + push), l'initiateur
--      est prévenu de la décision.
-- Le chef de projet initie pour ses projets ; les postes administratifs (RLA, RT) pour tous les
-- projets du pays et pour les frais généraux. Les demandes d'achat encore en attente restent
-- consultables et peuvent être transformées en bon de commande.

-- ---------------------------------------------------------------------------
-- Droits par poste
-- ---------------------------------------------------------------------------
update public.permissions set libelle = 'Initier un bon de commande (plusieurs lignes d''articles)' where cle = 'bc.initier';
update public.permissions set libelle = 'Valider les bons de commande (RAF ou DO)' where cle = 'bc.valider';
update public.permissions set libelle = 'Initier une demande d''achat (ancien circuit)' where cle = 'da.demander';

delete from public.permissions_poste where poste = 'raf' and cle = 'bc.initier';
delete from public.permissions_poste where poste = 'rla' and cle = 'da.demander';
insert into public.permissions_poste (poste, cle) values
  ('rla', 'bc.initier'),
  ('cp',  'bc.initier'),
  ('rt',  'bc.initier'),
  ('raf', 'bc.valider'),
  ('do',  'bc.valider')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Bons de commande sans demande d'achat préalable, et lignes d'articles
-- ---------------------------------------------------------------------------
alter table public.bons_commande alter column demande_id drop not null;

create table public.lignes_bon_commande (
  id               uuid primary key default gen_random_uuid(),
  bon_id           uuid not null references public.bons_commande(id) on delete cascade,
  ordre            int not null default 1,
  article_id       uuid references public.articles(id) on delete set null,
  designation      text not null check (trim(designation) <> ''),
  unite            text,
  quantite         numeric(14,3) not null check (quantite > 0),
  prix_unitaire_ht numeric(14,0) not null check (prix_unitaire_ht >= 0),
  montant_ht       numeric(16,0) generated always as (round(quantite * prix_unitaire_ht)) stored
);
create index on public.lignes_bon_commande (bon_id, ordre);

-- Un bon de commande ne peut viser qu'un projet ouvert (comme la demande d'achat).
drop trigger if exists exige_chantier_ouvert on public.bons_commande;
create trigger exige_chantier_ouvert before insert on public.bons_commande for each row execute function public.exige_chantier_ouvert();

-- ---------------------------------------------------------------------------
-- Qui voit les achats
-- ---------------------------------------------------------------------------
-- Les valideurs (RAF, DO) voient tout ; les initiateurs voient les achats de leurs projets
-- (tous les projets du pays pour les postes administratifs) ; chacun voit ce qu'il a initié.
create or replace function public.voit_achats(p_chantier uuid, p_demandeur uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_demandeur = auth.uid(), false)
      or public.a_droit('bc.valider')
      or ((public.a_droit('bc.initier') or public.a_droit('da.demander') or public.a_droit('fin.voir'))
          and p_chantier in (select public.mes_chantiers()))
      or (p_chantier is null and (public.a_droit('fg.voir') or public.a_droit('fg.saisir')
                                  or (public.a_droit('bc.initier') and public.est_global())))
$$;

drop policy if exists lecture on public.bons_commande;
create policy lecture on public.bons_commande for select to authenticated
  using (public.voit_achats(chantier_id, initie_par)
         or (demande_id is not null and public.voit_achats(chantier_id, (select d.demandeur_id from public.demandes_achat d where d.id = demande_id))));

alter table public.lignes_bon_commande enable row level security;
-- On voit les lignes des bons que l'on voit (la sous-requête applique les règles des bons, pays compris).
-- Les lignes ne s'écrivent que par la fonction creer_bon_commande.
create policy lecture on public.lignes_bon_commande for select to authenticated
  using (exists (select 1 from public.bons_commande b where b.id = bon_id));

-- ---------------------------------------------------------------------------
-- Initier un bon de commande (RLA, PM, RT)
-- ---------------------------------------------------------------------------
-- p_imputation : 'FG' = frais généraux, sinon l'identifiant du projet ; vide = celle de la demande d'achat.
-- p_lignes : [{"designation": "...", "quantite": 2, "unite": "u", "prix_unitaire_ht": 15000, "article_id": null}, ...]
-- p_demande : demande d'achat (ancien circuit) que ce bon de commande vient satisfaire, facultative.
drop function if exists public.initier_bon_commande(uuid, text, numeric, numeric, date, text);
create or replace function public.creer_bon_commande(p_fournisseur text, p_objet text, p_imputation text, p_lignes jsonb,
                                                     p_taux_tva numeric default null, p_livraison date default null,
                                                     p_demande uuid default null)
returns text language plpgsql security definer set search_path = public as $f$
declare
  d demandes_achat; v_ch uuid; v_pays text := public.pays_courant(); v_num text; v_id uuid;
  v_l jsonb; v_i int := 0; v_total numeric := 0; v_objet text; v_q numeric; v_pu numeric; v_des text;
begin
  if not public.a_droit('bc.initier') then raise exception 'Vous n''avez pas le droit d''initier un bon de commande.'; end if;
  if coalesce(trim(p_fournisseur), '') = '' then raise exception 'Indiquez le fournisseur.'; end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Ajoutez au moins une ligne d''article.';
  end if;

  if p_demande is not null then
    select * into d from demandes_achat where id = p_demande for update;
    if not found or d.statut <> 'Soumise' then raise exception 'Demande d''achat introuvable ou déjà traitée.'; end if;
  end if;

  -- Imputation : projet du périmètre de l'initiateur, ou frais généraux.
  if coalesce(trim(p_imputation), '') = '' then
    if p_demande is null then raise exception 'Choisissez le projet ou les frais généraux.'; end if;
    v_ch := d.chantier_id;
  elsif p_imputation = 'FG' then
    v_ch := null;
  else
    select id into v_ch from chantiers where id = p_imputation::uuid and pays = v_pays;
    if v_ch is null then raise exception 'Projet introuvable.'; end if;
  end if;
  if v_ch is null then
    if not (public.est_global() or public.a_droit('fg.saisir')) then
      raise exception 'Vous ne pouvez imputer un bon de commande qu''à vos projets.';
    end if;
  elsif not (v_ch in (select public.mes_chantiers())) then
    raise exception 'Ce projet n''est pas dans votre périmètre.';
  end if;

  -- Contrôle des lignes et total HT.
  for v_l in select * from jsonb_array_elements(p_lignes) loop
    v_i := v_i + 1;
    v_des := trim(coalesce(v_l->>'designation', ''));
    if v_des = '' then raise exception 'Ligne % : indiquez la désignation de l''article.', v_i; end if;
    begin
      v_q := (v_l->>'quantite')::numeric; v_pu := (v_l->>'prix_unitaire_ht')::numeric;
    exception when others then raise exception 'Ligne % : quantité ou prix invalide.', v_i;
    end;
    if v_q is null or v_q <= 0 then raise exception 'Ligne % : la quantité doit être supérieure à zéro.', v_i; end if;
    if v_pu is null or v_pu < 0 then raise exception 'Ligne % : indiquez le prix unitaire HT.', v_i; end if;
    v_total := v_total + round(v_q * v_pu);
  end loop;
  if v_total <= 0 then raise exception 'Le montant total du bon de commande doit être supérieur à zéro.'; end if;

  v_objet := nullif(trim(coalesce(p_objet, '')), '');
  if v_objet is null and p_demande is not null then v_objet := d.objet; end if;
  if v_objet is null then
    v_objet := trim(p_lignes->0->>'designation')
      || case when v_i > 1 then ' et ' || (v_i - 1) || ' autre(s) article(s)' else '' end;
  end if;

  insert into bons_commande (demande_id, chantier_id, fournisseur, objet, montant_ht, taux_tva, livraison_le)
  values (p_demande, v_ch, trim(p_fournisseur), v_objet, v_total,
          coalesce(p_taux_tva, public.parametre('tva', v_pays), 18), p_livraison)
  returning id, numero into v_id, v_num;

  insert into lignes_bon_commande (bon_id, ordre, article_id, designation, unite, quantite, prix_unitaire_ht)
  select v_id, e.ord::int,
         (select a.id from articles a where a.id = nullif(e.l->>'article_id', '')::uuid and (a.pays = v_pays or a.pays is null)),
         trim(e.l->>'designation'), nullif(trim(coalesce(e.l->>'unite', '')), ''),
         (e.l->>'quantite')::numeric, (e.l->>'prix_unitaire_ht')::numeric
  from jsonb_array_elements(p_lignes) with ordinality as e(l, ord);

  if p_demande is not null then
    update demandes_achat set statut = 'Commandée', traite_par = auth.uid(), traite_le = now() where id = p_demande;
  end if;
  return v_num;
end $f$;

-- ---------------------------------------------------------------------------
-- Validation par le RAF ou le DO (jamais par l'initiateur)
-- ---------------------------------------------------------------------------
create or replace function public.decider_bon_commande(p_id uuid, p_accepte boolean, p_motif text default null)
returns void language plpgsql security definer set search_path = public as $$
declare b bons_commande;
begin
  if not public.a_droit('bc.valider') then raise exception 'Seuls le RAF et le DO valident les bons de commande.'; end if;
  select * into b from bons_commande where id = p_id for update;
  if not found then raise exception 'Bon de commande introuvable.'; end if;
  if b.statut <> 'À valider' then raise exception 'Ce bon de commande a déjà été traité.'; end if;
  if b.initie_par = auth.uid() then raise exception 'Vous ne pouvez pas valider un bon de commande que vous avez initié.'; end if;
  if not p_accepte and coalesce(trim(p_motif), '') = '' then raise exception 'Indiquez le motif du rejet.'; end if;
  update bons_commande set statut = case when p_accepte then 'Validé' else 'Rejeté' end,
         motif_rejet = case when p_accepte then null else trim(p_motif) end,
         valide_par = auth.uid(), valide_le = now()
  where id = p_id;
  -- Un bon rejeté qui venait d'une demande d'achat remet la demande en attente.
  if not p_accepte and b.demande_id is not null then
    update demandes_achat set statut = 'Soumise', traite_par = null, traite_le = null where id = b.demande_id;
  end if;
end $$;

-- Les demandes d'achat encore en attente (ancien circuit) peuvent être rejetées par un initiateur
-- de bons de commande ou par un valideur.
create or replace function public.rejeter_demande_achat(p_id uuid, p_motif text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.a_droit('bc.initier') or public.a_droit('bc.valider')) then
    raise exception 'Vous n''avez pas le droit de traiter les demandes d''achat.';
  end if;
  if coalesce(trim(p_motif), '') = '' then raise exception 'Indiquez le motif du rejet.'; end if;
  update demandes_achat set statut = 'Rejetée', motif_rejet = trim(p_motif), traite_par = auth.uid(), traite_le = now()
  where id = p_id and statut = 'Soumise';
  if not found then raise exception 'Seule une demande en attente peut être rejetée.'; end if;
end $$;

-- Notification au valideur : le texte ne suppose plus que l'initiateur est le RAF.
create or replace function public.notif_bon_commande()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_demandeur uuid;
begin
  if new.statut = 'À valider' and tg_op = 'INSERT' then
    perform notifier_valideurs(titulaires_droit(new.pays, 'bc.valider'), new.pays, 'bon_commande', new.id::text,
      'Bon de commande à valider : ' || coalesce(new.numero, '') || ' (' || montant_txt(new.montant_ttc) || ' FCFA TTC)',
      new.fournisseur || ' : « ' || new.objet || ' », initié par ' || coalesce(nom_de(new.initie_par), 'un employé') || '.',
      '/achats', new.initie_par);
  elsif tg_op = 'UPDATE' and old.statut = 'À valider' and new.statut <> 'À valider' then
    perform cloturer_notifications(new.pays, 'bon_commande', new.id::text);
    perform notifier_decision(new.initie_par, new.pays, 'bon_commande', new.id::text,
      'Bon de commande ' || coalesce(new.numero, '') || ' ' || lower(new.statut),
      new.fournisseur || ' : « ' || new.objet || ' »' || coalesce(' : ' || new.motif_rejet, '') || '.', '/achats');
    if new.statut = 'Validé' and new.demande_id is not null then
      select demandeur_id into v_demandeur from demandes_achat where id = new.demande_id;
      if v_demandeur is distinct from new.initie_par then
        perform notifier_decision(v_demandeur, new.pays, 'bon_commande', new.id::text,
          'Votre achat est commandé : ' || coalesce(new.numero, ''),
          new.fournisseur || ' : « ' || new.objet || ' ». Bon de commande validé.', '/achats');
      end if;
    end if;
  end if;
  return null;
end $$;

grant select, insert, update, delete on public.lignes_bon_commande to authenticated;
grant execute on function public.creer_bon_commande(text, text, text, jsonb, numeric, date, uuid) to authenticated;
