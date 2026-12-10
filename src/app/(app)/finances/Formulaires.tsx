"use client";
import { useActionState, useState } from "react";
import { fcfa } from "@/lib/format";
import { ajouterFraisGeneral, emettreFacture, enregistrerFactureFournisseur } from "./actions";

type Ch = { id: string; code: string; nom: string };
export type PvSigne = { id: string; numero: string; code: string; tiers: string; objet: string; montant_ht: number };
export type BcValide = { id: string; numero: string; code: string; fournisseur: string; objet: string };
type Etat = { ok?: string; erreur?: string } | null;
function Retour({ etat }: { etat: Etat }) {
  if (etat?.erreur) return <p className="erreur" style={{ gridColumn: "1/-1" }}>{etat.erreur}</p>;
  if (etat?.ok) return <p className="succes" style={{ gridColumn: "1/-1" }}>{etat.ok}</p>;
  return null;
}

function ChoixTaxes({ tva, aib, pre, exonere, tauxAib }: { tva: number; aib: number[]; pre: string; exonere?: boolean; tauxAib?: number }) {
  const aibs = tauxAib === undefined ? aib : [tauxAib, ...aib];
  return (
    <>
      <label>TVA
        <select id={`${pre}-tva`} name="taux_tva" defaultValue={exonere ? "0" : String(tva)}>
          <option value={String(tva)}>{tva} %</option>
          <option value="0">Exonérée (0 %)</option>
        </select>
      </label>
      <label>AIB (sur le HT)
        <select id={`${pre}-aib`} name="taux_aib" defaultValue={String(aibs[0])}>
          {Array.from(new Set(aibs)).sort((a, b) => a - b).map((t) => <option key={t} value={t}>{t ? `${t} %` : "Non applicable"}</option>)}
        </select>
      </label>
    </>
  );
}

export function FormFactureClient({ pvs, tva, aib }: { pvs: PvSigne[]; tva: number; aib: number[] }) {
  const [etat, action, enCours] = useActionState(emettreFacture, null);
  if (!pvs.length) return <p className="note">Aucun PV client signé à facturer. Le chef de projet établit le PV d&apos;exécution, puis le fait signer par le client.</p>;
  return (
    <form className="inline" action={action}>
      <label>PV d&apos;exécution signé<select id="fc-pv" name="pv_id" required>{pvs.map((p) => <option key={p.id} value={p.id}>{p.numero} · {p.code} · {p.tiers} · {fcfa(p.montant_ht)} FCFA HT</option>)}</select></label>
      <label>Objet<input id="fc-objet" name="objet" required placeholder="ex. Situation n°2" /></label>
      <ChoixTaxes tva={tva} aib={aib} pre="fc" />
      <p className="note" style={{ gridColumn: "1/-1" }}>Le projet et le montant HT viennent du PV. La TVA, le TTC, l&apos;AIB retenu par le client et le net à encaisser sont calculés automatiquement.</p>
      <label>Échéance<input id="fc-ech" name="echeance" type="date" required /></label>
      <button className="btn pri" type="submit" disabled={enCours}>Émettre la facture</button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormFactureFournisseur({ chantiers, pvs, bons, tva, aib, fournisseurs }: { chantiers: Ch[]; pvs: PvSigne[]; bons: BcValide[]; tva: number; aib: number[]; fournisseurs: { id: string; nom: string; type: string; assujetti_tva?: boolean; taux_aib?: number }[] }) {
  const [etat, action, enCours] = useActionState(enregistrerFactureFournisseur, null);
  // La TVA et l'AIB proposés suivent le régime fiscal coché sur la fiche du fournisseur.
  const [tiersId, setTiersId] = useState("");
  const choisi = fournisseurs.find((x) => x.id === tiersId);
  const regimeConnu = choisi?.assujetti_tva !== undefined;
  return (
    <form className="inline" action={action}>
      <label>Fournisseur ou prestataire
        <select id="ff-fou" name="tiers_id" required value={tiersId} onChange={(e) => setTiersId(e.target.value)}>
          <option value="" disabled>Choisir…</option>
          <optgroup label="Fournisseurs">{fournisseurs.filter((x) => x.type === "fournisseur").map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>
          <optgroup label="Prestataires">{fournisseurs.filter((x) => x.type === "prestataire").map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>
        </select>
      </label>
      <label>N° de facture<input id="ff-num" name="numero" required /></label>
      <label>Objet<input id="ff-objet" name="objet" required /></label>
      <label>Imputation
        <select id="ff-ch" name="chantier_id" required>
          <option value="FG">Frais généraux (hors projet)</option>
          {chantiers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nom}</option>)}
        </select>
      </label>
      <label>PV prestataire signé (facultatif)
        <select id="ff-pv" name="pv_id" defaultValue=""><option value="">Aucun</option>{pvs.map((p) => <option key={p.id} value={p.id}>{p.numero} · {p.code} · {p.tiers}</option>)}</select>
      </label>
      <label>Bon de commande (facultatif)
        <select id="ff-bc" name="bon_commande_id" defaultValue=""><option value="">Aucun</option>{bons.map((b) => <option key={b.id} value={b.id}>{b.numero} · {b.code} · {b.fournisseur}</option>)}</select>
      </label>
      <label>Montant HT (FCFA)<input id="ff-ht" name="montant_ht" type="number" min="1" placeholder="repris du PV s'il y en a un" /></label>
      <ChoixTaxes key={tiersId} tva={tva} aib={aib} pre="ff"
        exonere={regimeConnu ? !choisi!.assujetti_tva : undefined} tauxAib={regimeConnu ? Number(choisi!.taux_aib) : undefined} />
      <label>Échéance<input id="ff-ech" name="echeance" type="date" /></label>
      <button className="btn pri" type="submit" disabled={enCours}>Enregistrer la facture</button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormFraisGeneral({ mois }: { mois: string }) {
  const [etat, action, enCours] = useActionState(ajouterFraisGeneral, null);
  return (
    <form className="inline" action={action}>
      <input type="hidden" name="mois" value={mois} />
      <label>Catégorie
        <select id="fg-cat" name="categorie">
          {["Loyer", "Électricité et eau", "Télécoms", "Véhicules", "Administration", "Divers"].map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label>Libellé<input id="fg-lib" name="libelle" required /></label>
      <label>Montant (FCFA)<input id="fg-mon" name="montant" type="number" min="1" required /></label>
      <button className="btn pri" type="submit" disabled={enCours}>Ajouter au mois</button>
      <Retour etat={etat} />
    </form>
  );
}
