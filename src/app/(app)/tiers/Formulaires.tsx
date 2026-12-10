"use client";
import { useActionState, useState } from "react";
import type { Tiers } from "@/lib/types";
import { ajouterPrix, creerTiers, modifierPrix, modifierTiers } from "./actions";

type Etat = { ok?: string; erreur?: string } | null;
function Retour({ etat }: { etat: Etat }) {
  if (etat?.erreur) return <p className="erreur" style={{ gridColumn: "1/-1" }}>{etat.erreur}</p>;
  if (etat?.ok) return <p className="succes" style={{ gridColumn: "1/-1" }}>{etat.ok}</p>;
  return null;
}
type Regime = "tva" | "aib" | "tva_aib" | "aucun";
const REGIMES: [Regime, string][] = [["tva", "TVA"], ["aib", "AIB uniquement"], ["tva_aib", "TVA et AIB"], ["aucun", "Ni TVA ni AIB"]];

/** Régime fiscal d'un fournisseur ou prestataire, repris sur ses bons de commande. */
function RegimeFiscal({ t, aibDefaut }: { t?: Tiers; aibDefaut: number }) {
  const initial: Regime = !t ? "tva" : t.assujetti_tva ? (Number(t.taux_aib) ? "tva_aib" : "tva") : (Number(t.taux_aib) ? "aib" : "aucun");
  const [regime, setRegime] = useState<Regime>(initial);
  const avecAib = regime === "aib" || regime === "tva_aib";
  const tauxProposes = Array.from(new Set([1, 3, 5, aibDefaut || 1, ...(t && Number(t.taux_aib) ? [Number(t.taux_aib)] : [])])).sort((a, b) => a - b);
  return (
    <fieldset style={{ gridColumn: "1/-1", border: "1px solid var(--bord, #ddd)", borderRadius: 8, padding: "8px 12px" }}>
      <legend className="note">Régime fiscal (fournisseurs et prestataires) : repris automatiquement sur les bons de commande</legend>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
        {REGIMES.map(([v, libelle]) => (
          <label key={v} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <input type="radio" name="regime" value={v} checked={regime === v} onChange={() => setRegime(v)} /> {libelle}
          </label>
        ))}
        {avecAib && (
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>Taux AIB
            <select name="taux_aib" defaultValue={String(t && Number(t.taux_aib) ? Number(t.taux_aib) : aibDefaut || 1)}>
              {tauxProposes.map((x) => <option key={x} value={x}>{x} %</option>)}
            </select>
          </label>
        )}
      </div>
    </fieldset>
  );
}

function Champs({ t, aibDefaut, type }: { t?: Tiers; aibDefaut: number; type?: Tiers["type"] }) {
  return (
    <>
      <label>IFU / NIF<input name="ifu" defaultValue={t?.ifu ?? ""} /></label>
      <label>RCCM<input name="rccm" defaultValue={t?.rccm ?? ""} /></label>
      <label>Adresse<input name="adresse" defaultValue={t?.adresse ?? ""} /></label>
      <label>Téléphone<input name="telephone" defaultValue={t?.telephone ?? ""} /></label>
      <label>E-mail<input name="email" type="email" defaultValue={t?.email ?? ""} /></label>
      <label>Contact<input name="contact" defaultValue={t?.contact ?? ""} placeholder="Nom de l'interlocuteur" /></label>
      {(t ? t.type : type) !== "client" && (!t || t.assujetti_tva !== undefined) && <RegimeFiscal t={t} aibDefaut={aibDefaut} />}
    </>
  );
}

export function FormTiers({ type, aibDefaut }: { type: Tiers["type"]; aibDefaut: number }) {
  const [etat, action, enCours] = useActionState(creerTiers, null);
  const [choix, setChoix] = useState<Tiers["type"]>(type);
  return (
    <form className="inline" action={action}>
      <label>Type
        <select id="ti-type" name="type" value={choix} onChange={(e) => setChoix(e.target.value as Tiers["type"])}>
          <option value="client">Client</option><option value="fournisseur">Fournisseur</option><option value="prestataire">Prestataire (sous-traitant)</option>
        </select>
      </label>
      <label>Nom ou raison sociale<input id="ti-nom" name="nom" required /></label>
      <Champs aibDefaut={aibDefaut} type={choix} />
      <button className="btn pri" type="submit" disabled={enCours}>Enregistrer</button>
      <p className="note" style={{ gridColumn: "1/-1" }}>Sur la fiche qui s&apos;ouvre ensuite, déposez ses documents administratifs (RCCM, IFU…) et fiscaux, puis son bordereau des prix.</p>
      <Retour etat={etat} />
    </form>
  );
}

export function FormFiche({ t, peut, aibDefaut }: { t: Tiers; peut: boolean; aibDefaut: number }) {
  const [etat, action, enCours] = useActionState(modifierTiers, null);
  return (
    <form className="inline" action={action}>
      <input type="hidden" name="id" value={t.id} />
      <fieldset disabled={!peut} style={{ display: "contents" }}>
        <label>Nom ou raison sociale<input name="nom" required defaultValue={t.nom} /></label>
        <Champs t={t} aibDefaut={aibDefaut} />
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="actif" defaultChecked={t.actif} /> Actif</label>
        {peut && <button className="btn" type="submit" disabled={enCours}>Enregistrer la fiche</button>}
      </fieldset>
      <Retour etat={etat} />
    </form>
  );
}

export function FormPrix({ tiersId, nom }: { tiersId: string; nom: string }) {
  const [etat, action, enCours] = useActionState(ajouterPrix, null);
  return (
    <form className="inline" action={action}>
      <input type="hidden" name="tiers_id" value={tiersId} />
      <input type="hidden" name="nom" value={nom} />
      <label>N° de prix (facultatif)<input id="bp-code" name="code" placeholder="ex. 2.1" /></label>
      <label style={{ gridColumn: "span 2" }}>Libellé<input id="bp-des" name="designation" required placeholder="ex. Fouille en tranchée 0,60 × 1,00 m" /></label>
      <label>Unité<input id="bp-unite" name="unite" required placeholder="ml, m³, u, ff…" list="unites" /></label>
      <datalist id="unites">{["u", "ml", "m²", "m³", "kg", "t", "ff", "jour", "h", "km"].map((u) => <option key={u} value={u} />)}</datalist>
      <label>Prix unitaire HT (FCFA)<input id="bp-pu" name="prix_unitaire_ht" type="number" min="0" required /></label>
      <button className="btn pri" type="submit" disabled={enCours}>Ajouter au bordereau</button>
      <Retour etat={etat} />
    </form>
  );
}

export function LignePrix({ id, tiersId, nom, designation, pu, actif }: { id: string; tiersId: string; nom: string; designation: string; pu: number; actif: boolean }) {
  const [etat, action, enCours] = useActionState(modifierPrix, null);
  return (
    <form action={action} className="statusline">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="tiers_id" value={tiersId} />
      <input type="hidden" name="nom" value={nom} />
      <input type="hidden" name="designation" value={designation} />
      <input name="prix_unitaire_ht" type="number" min="0" defaultValue={pu} aria-label="Prix unitaire HT" style={{ width: 120 }} />
      <label className="note" style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" name="actif" defaultChecked={actif} /> actif</label>
      <button className="btn sm" type="submit" disabled={enCours}>OK</button>
      {etat?.erreur && <span className="erreur">{etat.erreur}</span>}
      {etat?.ok && <span className="note">✓</span>}
    </form>
  );
}
