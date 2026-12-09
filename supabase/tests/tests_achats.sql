-- Tests du circuit des bons de commande : RLA, chef de projet (PM) ou RT initient un bon
-- multi-lignes → RAF ou DO valide. (Lancé après tests_rt.sql : le RT 30 existe.)
\pset tuples_only on
\pset format unaligned
\set ON_ERROR_STOP 1
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not cond then raise exception 'ÉCHEC : %', msg; end if; raise notice 'ok : %', msg; end $$;
create or replace function pg_temp.echoue(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

-- PDG 01, DO 02, RAF 03, CP 06 (chef de TEL-001, pas d'ENR-001), tech 10, RLA 21, RT 30.
-- Chantiers : TEL-001 = 10000000-…-001, ENR-001 = 10000000-…-002.

-- 1. Le RLA initie un bon de commande à plusieurs lignes.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000021';
select pg_temp.check(creer_bon_commande('Distributeur solaire', 'Matériel solaire Kalaban', '10000000-0000-0000-0000-000000000002',
  '[{"designation":"Câble solaire 6 mm²","quantite":500,"unite":"m","prix_unitaire_ht":2000},
    {"designation":"Connecteurs MC4","quantite":40,"unite":"u","prix_unitaire_ht":5000},
    {"designation":"Panneau 450 Wc","quantite":4,"unite":"u","prix_unitaire_ht":75000}]'::jsonb, 18, current_date + 7)
  = 'BC-' || to_char(current_date,'YYYY') || '-001', 'le RLA initie un bon de commande numéroté');
select pg_temp.check((select count(*) from lignes_bon_commande) = 3, 'le bon a trois lignes d''articles');
select pg_temp.check((select montant_ht = 1500000 and montant_tva = 270000 and montant_ttc = 1770000 and statut = 'À valider' from bons_commande),
  'le montant HT est la somme des lignes, avec TVA et TTC');
select pg_temp.check((select sum(montant_ht) from lignes_bon_commande) = 1500000, 'chaque ligne a son montant HT');
select pg_temp.check(pg_temp.echoue($$select decider_bon_commande((select id from bons_commande limit 1), true)$$), 'le RLA ne valide pas son bon de commande');
select pg_temp.check(pg_temp.echoue($$insert into lignes_bon_commande (bon_id, designation, quantite, prix_unitaire_ht) values ((select id from bons_commande limit 1),'Ajout',1,999999)$$),
  'on n''ajoute pas de ligne en écrivant dans la table');
select pg_temp.check(pg_temp.echoue($$select creer_bon_commande('X','Vide','10000000-0000-0000-0000-000000000002','[]'::jsonb)$$), 'un bon sans ligne est refusé');
select pg_temp.check(pg_temp.echoue($$select creer_bon_commande('X','Q0','10000000-0000-0000-0000-000000000002','[{"designation":"A","quantite":0,"prix_unitaire_ht":10}]'::jsonb)$$), 'une quantité nulle est refusée');
select pg_temp.check(pg_temp.echoue($$select creer_bon_commande('','Sans fournisseur','10000000-0000-0000-0000-000000000002','[{"designation":"A","quantite":1,"prix_unitaire_ht":10}]'::jsonb)$$), 'le fournisseur est obligatoire');
commit;

-- 2. Le chef de projet initie pour son projet, pas pour un autre, ni en frais généraux.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000006';
select pg_temp.check(creer_bon_commande('Fibre Pro', null, '10000000-0000-0000-0000-000000000001',
  '[{"designation":"Câble fibre 12 FO","quantite":1000,"unite":"m","prix_unitaire_ht":350},{"designation":"Boîtier FAT","quantite":10,"unite":"u","prix_unitaire_ht":25000}]'::jsonb) like 'BC-%',
  'le chef de projet initie un bon pour son projet');
select pg_temp.check((select objet from bons_commande where fournisseur = 'Fibre Pro') = 'Câble fibre 12 FO et 1 autre(s) article(s)', 'sans objet, le bon est nommé d''après ses lignes');
select pg_temp.check(pg_temp.echoue($$select creer_bon_commande('X',null,'10000000-0000-0000-0000-000000000002','[{"designation":"A","quantite":1,"prix_unitaire_ht":10}]'::jsonb)$$),
  'le chef de projet n''initie pas pour un projet hors de son périmètre');
select pg_temp.check(pg_temp.echoue($$select creer_bon_commande('X',null,'FG','[{"designation":"A","quantite":1,"prix_unitaire_ht":10}]'::jsonb)$$),
  'le chef de projet n''impute pas aux frais généraux');
select pg_temp.check((select count(*) from bons_commande) = 1, 'le chef de projet ne voit que les bons de ses projets');
commit;

-- 3. Le RT initie, y compris en frais généraux.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000030';
select pg_temp.check(creer_bon_commande('Quincaillerie du Fleuve', 'EPI équipes', 'FG',
  '[{"designation":"Casques","quantite":20,"unite":"u","prix_unitaire_ht":4000},{"designation":"Gants","quantite":20,"unite":"paire","prix_unitaire_ht":1500}]'::jsonb, 0) like 'BC-%',
  'le RT initie un bon de commande (frais généraux, TVA exonérée)');
select pg_temp.check((select chantier_id is null and montant_ttc = 110000 from bons_commande where objet = 'EPI équipes'), 'le bon reste en frais généraux');
commit;

-- 4. Les autres postes n'initient pas.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000010';
select pg_temp.check(pg_temp.echoue($$select creer_bon_commande('X',null,'10000000-0000-0000-0000-000000000001','[{"designation":"A","quantite":1,"prix_unitaire_ht":10}]'::jsonb)$$), 'un technicien n''initie pas de bon de commande');
select pg_temp.check((select count(*) from bons_commande where chantier_id is distinct from '10000000-0000-0000-0000-000000000001') = 0,
  'un technicien (avec « fin.voir ») ne voit que les bons de ses projets');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select pg_temp.check(pg_temp.echoue($$select creer_bon_commande('X',null,'FG','[{"designation":"A","quantite":1,"prix_unitaire_ht":10}]'::jsonb)$$), 'le RAF n''initie pas (il valide)');
commit;

-- 5. Le RAF ou le DO valide ; pas le PDG par défaut.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.check(pg_temp.echoue($$select decider_bon_commande((select id from bons_commande where fournisseur='Distributeur solaire'), true)$$), 'le PDG ne valide pas les bons de commande par défaut');
select pg_temp.check((select count(*) from bons_commande) = 3, 'le PDG voit les bons de commande');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select pg_temp.check((select count(*) from bons_commande) = 3 and (select count(*) from lignes_bon_commande) = 7, 'le RAF voit tous les bons et leurs lignes');
select pg_temp.check(pg_temp.echoue($$select decider_bon_commande((select id from bons_commande where fournisseur='Distributeur solaire'), false)$$), 'un rejet sans motif est refusé');
select decider_bon_commande((select id from bons_commande where fournisseur='Distributeur solaire'), true);
select pg_temp.check((select statut = 'Validé' and valide_par = '00000000-0000-0000-0000-000000000003' from bons_commande where fournisseur='Distributeur solaire'), 'le RAF valide un bon de commande');
select pg_temp.check(pg_temp.echoue($$update bons_commande set statut='Validé' where fournisseur='Fibre Pro'$$) or (select statut from bons_commande where fournisseur='Fibre Pro') = 'À valider', 'on ne valide pas un bon en modifiant la table');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
select decider_bon_commande((select id from bons_commande where fournisseur='Fibre Pro'), false, 'Demander un 2e devis');
select pg_temp.check((select statut from bons_commande where fournisseur='Fibre Pro') = 'Rejeté', 'le DO rejette un bon de commande avec motif');
select decider_bon_commande((select id from bons_commande where objet='EPI équipes'), true);
select pg_temp.check((select statut from bons_commande where objet='EPI équipes') = 'Validé', 'le DO valide un bon de commande');
commit;

-- Personne ne valide son propre bon, même avec le droit.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
insert into droits_personne (profil_id, cle, accorde) values ('00000000-0000-0000-0000-000000000003','bc.initier',true);
commit;
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select creer_bon_commande('Librairie', 'Ramettes', 'FG', '[{"designation":"Ramette A4","quantite":10,"prix_unitaire_ht":3500}]'::jsonb);
select pg_temp.check(pg_temp.echoue($$select decider_bon_commande((select id from bons_commande where objet='Ramettes'), true)$$), 'personne ne valide un bon qu''il a initié');
commit;
delete from droits_personne where cle = 'bc.initier';

-- 6. Ancien circuit : une demande d'achat en attente devient un bon de commande.
insert into demandes_achat (pays, chantier_id, objet, demandeur_id) values ('ML', '10000000-0000-0000-0000-000000000002', 'Onduleur 5 kVA', '00000000-0000-0000-0000-000000000021');
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000030';
select creer_bon_commande('Solaire Plus', null, null, '[{"designation":"Onduleur 5 kVA","quantite":1,"prix_unitaire_ht":900000}]'::jsonb, null, null,
  (select id from demandes_achat where objet = 'Onduleur 5 kVA'));
select pg_temp.check((select statut from demandes_achat where objet = 'Onduleur 5 kVA') = 'Commandée', 'la demande d''achat passe à « Commandée »');
select pg_temp.check((select chantier_id = '10000000-0000-0000-0000-000000000002' and taux_tva = 18 from bons_commande where fournisseur = 'Solaire Plus'), 'le bon reprend le projet de la demande et la TVA du pays');
commit;

-- Le DO peut accorder la validation à quelqu'un d'autre.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
insert into droits_personne (profil_id, cle, accorde) values ('00000000-0000-0000-0000-000000000006','bc.valider',true);
commit;
select pg_temp.check(a_droit('bc.valider','00000000-0000-0000-0000-000000000006'), 'le DO peut accorder la validation des bons de commande');
delete from droits_personne where cle = 'bc.valider';
\echo 'Tous les tests des achats passent.'
