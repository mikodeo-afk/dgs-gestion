-- DGS Gestion : régime fiscal du fournisseur (Mikode, 2026-12-10).
-- Certains fournisseurs facturent la TVA, d'autres ne sont soumis qu'à l'AIB. On le coche sur la fiche
-- du fournisseur (ou du prestataire), et les bons de commande le reprennent au lieu du taux par défaut :
--   - fournisseur non assujetti à la TVA : TVA à 0 sur le bon ;
--   - fournisseur soumis à l'AIB : l'AIB (taux de la fiche) est retenu sur le HT, d'où le net à payer.

alter table public.tiers
  add column if not exists assujetti_tva boolean not null default true,
  add column if not exists taux_aib numeric(5,2) not null default 0 check (taux_aib >= 0 and taux_aib <= 100);
comment on column public.tiers.assujetti_tva is 'Le fournisseur facture la TVA (sinon TVA 0 sur ses bons de commande).';
comment on column public.tiers.taux_aib is 'AIB retenu sur ses achats, en % du HT (0 = non soumis).';

alter table public.bons_commande
  add column if not exists taux_aib numeric(5,2) not null default 0 check (taux_aib >= 0 and taux_aib <= 100),
  add column if not exists montant_aib numeric(14,0) generated always as (round(montant_ht * taux_aib / 100)) stored,
  add column if not exists net_a_payer numeric(14,0) generated always as
    (montant_ht + round(montant_ht * taux_tva / 100) - round(montant_ht * taux_aib / 100)) stored;

-- Le bon reprend le régime de la fiche du fournisseur (même nom, même pays). Fournisseur sans fiche :
-- TVA choisie sur le bon, pas d'AIB. Le nom « zz_ » fait passer ce trigger après garde_pays.
create or replace function public.bc_regime_fournisseur()
returns trigger language plpgsql security definer set search_path = public as $$
declare t tiers;
begin
  select * into t from tiers
  where type in ('fournisseur', 'prestataire') and lower(trim(nom)) = lower(trim(new.fournisseur))
    and (pays = coalesce(new.pays, public.pays_courant()) or pays is null)
  order by (type = 'fournisseur') desc limit 1;
  if found then
    if not t.assujetti_tva then new.taux_tva := 0; end if;
    new.taux_aib := t.taux_aib;
  else
    new.taux_aib := 0;
  end if;
  return new;
end $$;
drop trigger if exists zz_regime_fournisseur on public.bons_commande;
create trigger zz_regime_fournisseur before insert on public.bons_commande
for each row execute function public.bc_regime_fournisseur();
