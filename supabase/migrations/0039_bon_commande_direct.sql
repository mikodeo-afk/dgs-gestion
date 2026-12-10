-- DGS Gestion : bon de commande direct, sans demande d'achat (Mikode, 2026-12-10).
-- Les demandes d'achat (0038) restent le circuit normal du terrain. Le PDG (DG), le DO, le RAF et le
-- Responsable technique (RT) peuvent aussi créer directement un bon de commande à plusieurs lignes
-- (fonction creer_bon_commande de 0036). Le bon naît « À valider » : le RAF ou le DO le valide ou le
-- rejette, jamais celui qui l'a créé (contrôle déjà présent dans decider_bon_commande).
update public.permissions set libelle = 'Créer un bon de commande directement, sans demande d''achat (DG, DO, RAF, RT)' where cle = 'bc.initier';
insert into public.permissions_poste (poste, cle) values ('pdg', 'bc.initier'), ('do', 'bc.initier'), ('raf', 'bc.initier'), ('rt', 'bc.initier')
on conflict do nothing;
