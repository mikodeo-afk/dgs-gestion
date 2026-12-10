-- DGS Gestion : bon de commande direct, sans demande d'achat, pour le RAF et le DO (Mikode, 2026-12-10).
-- Les demandes d'achat (0038) restent le circuit normal du terrain. Pour un achat urgent, le RAF ou
-- le DO peut créer directement un bon de commande à plusieurs lignes (fonction creer_bon_commande de
-- 0036). Le bon naît « À valider » : l'autre valideur (RAF ou DO) le valide ou le rejette, personne ne
-- valide un bon qu'il a créé (contrôle déjà présent dans decider_bon_commande).
update public.permissions set libelle = 'Créer un bon de commande directement, sans demande d''achat (RAF ou DO)' where cle = 'bc.initier';
insert into public.permissions_poste (poste, cle) values ('raf', 'bc.initier'), ('do', 'bc.initier')
on conflict do nothing;
