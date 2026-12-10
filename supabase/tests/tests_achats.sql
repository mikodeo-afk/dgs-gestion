-- Tests du circuit des achats : RLA, chef de projet (PM) ou RT initient une demande multi-lignes →
-- le RAF ou le DO regroupe une ou plusieurs demandes et les valide en un bon de commande.
-- (Lancé après tests_rt.sql : le RT 30 existe.)
\pset tuples_only on
\pset format unaligned
\set ON_ERROR_STOP 1
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not cond then raise exception 'ÉCHEC : %', msg; end if; raise notice 'ok : %', msg; end $$;
create or replace function pg_temp.echoue(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

-- PDG 01, DO 02, RAF 03, CP 06 (chef de TEL-001, pas d'ENR-001), tech 10, RLA 21, RT 30.
-- Chantiers : TEL-001 = 10000000-…-001, ENR-001 = 10000000-…-002.

-- 1. Le RLA initie une demande à plusieurs lignes.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000021';
select pg_temp.check(creer_demande_achat('Matériel solaire Kalaban', '10000000-0000-0000-0000-000000000002',
  '[{"designation":"Câble solaire 6 mm²","quantite":500,"unite":"m","prix_estime_ht":2000},
    {"designation":"Connecteurs MC4","quantite":40,"unite":"u"}]'::jsonb, null, current_date + 7, 'Distributeur solaire')
  = 'DA-' || to_char(current_date,'YYYY') || '-001', 'le RLA initie une demande d''achat numérotée');
select pg_temp.check((select count(*) from lignes_demande_achat) = 2, 'la demande a deux lignes d''articles');
select pg_temp.check((select montant_estime = 1000000 and statut = 'Soumise' and fournisseur_suggere = 'Distributeur solaire' from demandes_achat), 'le coût estimé est la somme des lignes chiffrées');
select pg_temp.check(pg_temp.echoue($$select creer_demande_achat('Vide','FG','[]'::jsonb)$$), 'une demande sans ligne est refusée');
select pg_temp.check(pg_temp.echoue($$select commander_demandes(array[(select id from demandes_achat limit 1)], 'X')$$), 'le RLA ne valide pas de bon de commande');
select pg_temp.check(pg_temp.echoue($$insert into lignes_demande_achat (demande_id, designation, quantite) values ((select id from demandes_achat limit 1),'Ajout',1)$$),
  'on n''ajoute pas de ligne en écrivant dans la table');
commit;

-- 2. Le chef de projet initie pour son projet seulement.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000006';
select pg_temp.check(creer_demande_achat(null, '10000000-0000-0000-0000-000000000001',
  '[{"designation":"Câble fibre 12 FO","quantite":1000,"unite":"m","prix_estime_ht":350},{"designation":"Boîtier FAT","quantite":10,"unite":"u","prix_estime_ht":25000}]'::jsonb) like 'DA-%',
  'le chef de projet initie une demande pour son projet');
select pg_temp.check((select objet from demandes_achat where objet like 'Câble fibre%') = 'Câble fibre 12 FO et 1 autre(s) article(s)', 'sans objet, la demande est nommée d''après ses lignes');
select pg_temp.check(pg_temp.echoue($$select creer_demande_achat('X','10000000-0000-0000-0000-000000000002','[{"designation":"A","quantite":1}]'::jsonb)$$), 'le chef de projet n''initie pas hors de son périmètre');
select pg_temp.check(pg_temp.echoue($$select creer_demande_achat('X','FG','[{"designation":"A","quantite":1}]'::jsonb)$$), 'le chef de projet n''impute pas aux frais généraux');
select pg_temp.check((select count(*) from demandes_achat) = 1, 'le chef de projet ne voit que les demandes de ses projets');
commit;

-- 3. Le RT initie une demande sur ENR-001 et une en frais généraux.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000030';
select creer_demande_achat('Panneaux', '10000000-0000-0000-0000-000000000002', '[{"designation":"Panneau 450 Wc","quantite":4,"unite":"u","prix_estime_ht":75000}]'::jsonb);
select creer_demande_achat('EPI équipes', 'FG', '[{"designation":"Casques","quantite":20,"unite":"u"},{"designation":"Gants","quantite":20,"unite":"paire"}]'::jsonb);
select pg_temp.check((select count(*) from demandes_achat where demandeur_id = auth.uid()) = 2, 'le RT initie des demandes, y compris en frais généraux');
commit;

-- 4. Les autres postes n'initient pas.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000010';
select pg_temp.check(pg_temp.echoue($$select creer_demande_achat('X','10000000-0000-0000-0000-000000000001','[{"designation":"A","quantite":1}]'::jsonb)$$), 'un technicien n''initie pas de demande d''achat');
commit;

-- 5. Le RAF regroupe deux demandes du même projet en un bon de commande validé.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select pg_temp.check((select count(*) from demandes_achat where statut = 'Soumise') = 4 and (select count(*) from lignes_demande_achat) = 7, 'le RAF voit toutes les demandes et leurs lignes');
select pg_temp.check(pg_temp.echoue($$select commander_demandes(array[(select id from demandes_achat where objet='Panneaux'),(select id from demandes_achat where objet='EPI équipes')], 'X',
  '[{"designation":"A","quantite":1,"prix_unitaire_ht":10}]'::jsonb)$$), 'on ne regroupe pas des demandes d''imputations différentes');
select pg_temp.check(pg_temp.echoue($$select commander_demandes(array[(select id from demandes_achat where objet='Matériel solaire Kalaban')], 'X')$$),
  'sans prix pour chaque ligne, le bon est refusé');
select pg_temp.check(commander_demandes(array[(select id from demandes_achat where objet='Matériel solaire Kalaban'),(select id from demandes_achat where objet='Panneaux')],
  'Distributeur solaire',
  '[{"designation":"Câble solaire 6 mm²","quantite":500,"unite":"m","prix_unitaire_ht":1900},{"designation":"Connecteurs MC4","quantite":40,"unite":"u","prix_unitaire_ht":5000},
    {"designation":"Panneau 450 Wc","quantite":4,"unite":"u","prix_unitaire_ht":75000}]'::jsonb, 18, current_date + 10) = 'BC-' || to_char(current_date,'YYYY') || '-001',
  'le RAF valide deux demandes en un seul bon de commande');
select pg_temp.check((select statut = 'Validé' and valide_par = auth.uid() and montant_ht = 1450000 and montant_ttc = 1711000 and chantier_id = '10000000-0000-0000-0000-000000000002'
                      from bons_commande), 'le bon naît validé, au projet des demandes, avec HT, TVA et TTC');
select pg_temp.check((select count(*) from lignes_bon_commande) = 3, 'le bon reprend toutes les lignes');
select pg_temp.check((select count(*) from demandes_achat where statut = 'Commandée' and bon_commande_id is not null) = 2, 'les deux demandes passent à « Commandée » et pointent vers le bon');
select pg_temp.check(pg_temp.echoue($$select commander_demandes(array[(select id from demandes_achat where objet='Panneaux')], 'X', '[{"designation":"A","quantite":1,"prix_unitaire_ht":10}]'::jsonb)$$),
  'une demande déjà commandée ne l''est pas deux fois');
commit;

-- Le demandeur voit le bon qui regroupe sa demande.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000021';
select pg_temp.check((select count(*) from bons_commande) = 1 and (select count(*) from lignes_bon_commande) = 3, 'le RLA voit le bon de commande de sa demande');
commit;

-- 6. Le DO valide une demande seule avec ses prix estimés ; il rejette l'autre.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
select commander_demandes(array[(select id from demandes_achat where objet like 'Câble fibre%')], 'Fibre Pro');
select pg_temp.check((select montant_ht = 600000 and demande_id is not null and valide_par = auth.uid() from bons_commande where fournisseur = 'Fibre Pro'), 'le DO valide une demande avec ses prix estimés');
select pg_temp.check(pg_temp.echoue($$select rejeter_demande_achat((select id from demandes_achat where objet='EPI équipes'), '')$$), 'un rejet sans motif est refusé');
select rejeter_demande_achat((select id from demandes_achat where objet='EPI équipes'), 'Stock suffisant');
select pg_temp.check((select statut from demandes_achat where objet='EPI équipes') = 'Rejetée', 'le DO rejette une demande avec motif');
commit;

-- 7. Le PDG ne valide pas par défaut ; personne ne valide sa propre demande.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000030';
select creer_demande_achat('Ramettes', 'FG', '[{"designation":"Ramette A4","quantite":10,"prix_estime_ht":3500}]'::jsonb);
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.check(pg_temp.echoue($$select commander_demandes(array[(select id from demandes_achat where objet='Ramettes')], 'Librairie')$$), 'le PDG ne valide pas les demandes par défaut');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
insert into droits_personne (profil_id, cle, accorde) values ('00000000-0000-0000-0000-000000000003','da.demander',true);
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select creer_demande_achat('Toner', 'FG', '[{"designation":"Toner","quantite":2,"prix_estime_ht":40000}]'::jsonb);
select pg_temp.check(pg_temp.echoue($$select commander_demandes(array[(select id from demandes_achat where objet='Toner')], 'Librairie')$$), 'personne ne valide sa propre demande');
select pg_temp.check(pg_temp.echoue($$select commander_demandes(array[(select id from demandes_achat where objet='Toner'),(select id from demandes_achat where objet='Ramettes')], 'Librairie')$$),
  'ni dans un regroupement');
select commander_demandes(array[(select id from demandes_achat where objet='Ramettes')], 'Librairie', null, 0);
select pg_temp.check((select montant_ttc = 35000 and chantier_id is null from bons_commande where fournisseur = 'Librairie'), 'bon en frais généraux, TVA exonérée');
commit;
delete from droits_personne where cle = 'da.demander';

-- Le DO peut accorder la validation à quelqu'un d'autre.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
insert into droits_personne (profil_id, cle, accorde) values ('00000000-0000-0000-0000-000000000006','bc.valider',true);
commit;
select pg_temp.check(a_droit('bc.valider','00000000-0000-0000-0000-000000000006'), 'le DO peut accorder la validation des demandes d''achat');
delete from droits_personne where cle = 'bc.valider';
-- Bon de commande direct (0039) : DG, DO, RAF et RT le créent ; le RAF ou le DO le valide, jamais son créateur.
select pg_temp.check(a_droit('bc.initier','00000000-0000-0000-0000-000000000001') and a_droit('bc.initier','00000000-0000-0000-0000-000000000030')
  and a_droit('bc.initier','00000000-0000-0000-0000-000000000003') and a_droit('bc.initier','00000000-0000-0000-0000-000000000002'), 'DG, DO, RAF et RT créent un bon de commande directement');
select pg_temp.check(not a_droit('bc.initier','00000000-0000-0000-0000-000000000021') and not a_droit('bc.initier','00000000-0000-0000-0000-000000000010'), 'ni le RLA ni le technicien');

-- Régime fiscal du fournisseur (0040) : repris sur le bon de commande.
insert into tiers (pays, type, nom, assujetti_tva, taux_aib) values
  ((select pays from profils where id = '00000000-0000-0000-0000-000000000003'), 'fournisseur', 'Quincaillerie du Marché', false, 1),
  ((select pays from profils where id = '00000000-0000-0000-0000-000000000003'), 'fournisseur', 'Grossiste TVA', true, 0);
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000030';
select creer_bon_commande('quincaillerie du marché ', 'Clous et fil', 'FG', '[{"designation":"Clous","quantite":10,"unite":"kg","prix_unitaire_ht":10000}]'::jsonb, 18);
select pg_temp.check((select taux_tva = 0 and taux_aib = 1 and montant_ttc = 100000 and montant_aib = 1000 and net_a_payer = 99000 and statut = 'À valider'
  from bons_commande where objet = 'Clous et fil'), 'fournisseur soumis à l''AIB seulement : TVA 0, AIB 1 % retenu, net à payer');
select creer_bon_commande('Grossiste TVA', 'Ciment', 'FG', '[{"designation":"Ciment","quantite":10,"unite":"sac","prix_unitaire_ht":5000}]'::jsonb, 18);
select pg_temp.check((select taux_tva = 18 and taux_aib = 0 and net_a_payer = 59000 from bons_commande where objet = 'Ciment'), 'fournisseur à la TVA : TVA du bon, pas d''AIB');
select creer_bon_commande('Vendeur sans fiche', 'Divers', 'FG', '[{"designation":"Divers","quantite":1,"prix_unitaire_ht":1000}]'::jsonb, 0);
select pg_temp.check((select taux_tva = 0 and taux_aib = 0 from bons_commande where objet = 'Divers'), 'fournisseur sans fiche : TVA choisie, pas d''AIB');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.check(pg_temp.echoue($$select decider_bon_commande((select id from bons_commande where objet='Clous et fil'), true)$$), 'le DG ne valide pas les bons de commande');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select decider_bon_commande((select id from bons_commande where objet='Clous et fil'), true);
select pg_temp.check((select statut = 'Validé' from bons_commande where objet = 'Clous et fil'), 'le RAF valide le bon créé par le RT');
select creer_bon_commande('Grossiste TVA', 'Urgent RAF', 'FG', '[{"designation":"Sable","quantite":1,"prix_unitaire_ht":1000}]'::jsonb);
select pg_temp.check(pg_temp.echoue($$select decider_bon_commande((select id from bons_commande where objet='Urgent RAF'), true)$$), 'le RAF ne valide pas son propre bon');
commit;

\echo 'Tous les tests des achats passent.'
