-- Tests des signatures : chacun enregistre la sienne, personne ne change celle d'un autre.
\pset tuples_only on
\pset format unaligned
\set ON_ERROR_STOP 1
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not cond then raise exception 'ÉCHEC : %', msg; end if; raise notice 'ok : %', msg; end $$;
create or replace function pg_temp.echoue(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

-- 1. Le RAF (03) enregistre sa signature dans son dossier.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select enregistrer_ma_signature('00000000-0000-0000-0000-000000000003/signature-1.png');
commit;
select pg_temp.check((select signature_chemin = '00000000-0000-0000-0000-000000000003/signature-1.png' and signature_le is not null
  from profils where id = '00000000-0000-0000-0000-000000000003'), 'le RAF enregistre sa signature');

-- 2. Un fichier hors de son dossier est refusé.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
select pg_temp.check(pg_temp.echoue($$select enregistrer_ma_signature('00000000-0000-0000-0000-000000000001/signature.png')$$), 'on ne prend pas le fichier d''un autre comme signature');
select pg_temp.check(pg_temp.echoue($$select enregistrer_ma_signature('00000000-0000-0000-0000-000000000003/../x.png')$$), 'chemin avec « .. » refusé');
commit;

-- 3. Personne, même le PDG, ne change la signature d'un autre par une mise à jour directe.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select pg_temp.check(pg_temp.echoue($$update profils set signature_chemin = '00000000-0000-0000-0000-000000000001/x.png' where id = '00000000-0000-0000-0000-000000000003'$$), 'le PDG ne remplace pas la signature du RAF');
select pg_temp.check(pg_temp.echoue($$update profils set signature_chemin = auth.uid()::text || '/y.png' where id = auth.uid()$$), 'la signature ne se change pas par une mise à jour directe');
commit;
-- Les autres champs du profil se modifient toujours normalement.
begin; set local role authenticated; set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
update profils set telephone = '+223 70 00 00 03' where id = '00000000-0000-0000-0000-000000000003';
commit;
select pg_temp.check((select telephone = '+223 70 00 00 03' from profils where id = '00000000-0000-0000-0000-000000000003'), 'le reste de la fiche reste modifiable');
