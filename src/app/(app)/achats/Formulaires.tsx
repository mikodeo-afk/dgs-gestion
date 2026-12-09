"use client";
import { useActionState, useEffect, useMemo, useState } from "react";
import { fcfa } from "@/lib/format";
import { creerBonCommande, deciderBonCommande, rejeterDemande } from "./actions";

type Etat = { ok?: string; erreur?: string } | null;
function Retour({ etat }: { etat: Etat }) {
  if (etat?.erreur) return <p className="erreur" style={{ gridColumn: "1/-1" }}>{etat.erreur}</p>;
  if (etat?.ok) return <p className="succes" style={{ gridColumn: "1/-1" }}>{etat.ok}</p>;
  return null;
}

export type Projet = { id: string; code: string; nom: string };
export type Fournisseur = { id: string; nom: string };
/** Article proposé à la saisie : catalogue du stock ou bordereau des prix d'un fournisseur. */
export type Suggestion = { designation: string; unite: string | null; pu: number | null; tiers_id: string | null; article_id: string | null };

type Ligne = { cle: number; designation: string; unite: string; quantite: string; pu: string; article_id: string };
const vide = (cle: number, designation = ""): Ligne => ({ cle, designation, unite: "", quantite: "", pu: "", article_id: "" });
const nombre = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

/** Bon de commande à plusieurs lignes d'articles, initié par le RLA, le chef de projet ou le RT. */
export function FormBonCommande({ projets, fraisGeneraux, fournisseurs, suggestions, tva, demande }: {
  projets: Projet[]; fraisGeneraux: boolean; fournisseurs: Fournisseur[]; suggestions: Suggestion[]; tva: number;
  /** Demande d'achat (ancien circuit) que ce bon vient satisfaire. */
  demande?: { id: string; numero: string; objet: string; details: string | null; chantier_id: string | null };
}) {
  const [etat, action, enCours] = useActionState(creerBonCommande, null);
  const [lignes, setLignes] = useState<Ligne[]>(() => [vide(1, demande ? demande.objet + (demande.details ? ` (${demande.details})` : "") : "")]);
  const [fournisseur, setFournisseur] = useState("");
  const [exonere, setExonere] = useState(false);
  const [suivante, setSuivante] = useState(2);
  const pref = demande ? `bc-${demande.id.slice(0, 8)}` : "bc";
  // Bon enregistré : on repart d'un formulaire vide.
  useEffect(() => {
    if (!etat?.ok) return;
    setLignes([vide(1)]); setFournisseur(""); setExonere(false);
  }, [etat]);

  const tiersId = fournisseurs.find((f) => f.nom.toLowerCase() === fournisseur.trim().toLowerCase())?.id ?? null;
  // Le bordereau du fournisseur choisi d'abord, puis le catalogue du stock.
  const proposes = useMemo(() => {
    const vus = new Set<string>();
    return [...suggestions.filter((s) => s.tiers_id && s.tiers_id === tiersId), ...suggestions.filter((s) => !s.tiers_id)]
      .filter((s) => { const k = s.designation.toLowerCase(); if (vus.has(k)) return false; vus.add(k); return true; });
  }, [suggestions, tiersId]);

  const maj = (cle: number, champ: keyof Ligne, valeur: string) => setLignes((ls) => ls.map((l) => {
    if (l.cle !== cle) return l;
    const n = { ...l, [champ]: valeur };
    if (champ === "designation") {
      const s = proposes.find((p) => p.designation.toLowerCase() === valeur.trim().toLowerCase());
      n.article_id = s?.article_id ?? "";
      if (s && !l.unite && s.unite) n.unite = s.unite;
      if (s && !l.pu && s.pu != null) n.pu = String(s.pu);
    }
    return n;
  }));
  const ajouter = () => { setLignes((ls) => [...ls, vide(suivante)]); setSuivante((n) => n + 1); };
  const retirer = (cle: number) => setLignes((ls) => (ls.length > 1 ? ls.filter((l) => l.cle !== cle) : ls));

  const ht = lignes.reduce((a, l) => a + Math.round(nombre(l.quantite) * nombre(l.pu)), 0);
  const taux = exonere ? 0 : tva;
  const tvaMontant = Math.round((ht * taux) / 100);
  const json = JSON.stringify(lignes.filter((l) => l.designation.trim() || l.quantite || l.pu).map((l) => ({
    designation: l.designation.trim(), unite: l.unite.trim() || null, quantite: nombre(l.quantite), prix_unitaire_ht: nombre(l.pu), article_id: l.article_id || null,
  })));

  return (
    <form className="inline" action={action}>
      <input type="hidden" name="lignes" value={json} />
      {demande && <><input type="hidden" name="demande_id" value={demande.id} /><input type="hidden" name="demande_numero" value={demande.numero} /></>}
      <label>Imputation
        <select id={`${pref}-imp`} name="imputation" required defaultValue={demande ? (demande.chantier_id ?? "FG") : ""}>
          <option value="" disabled>— Choisir le projet ou les frais généraux —</option>
          {fraisGeneraux && <option value="FG">Frais généraux (hors projet)</option>}
          {projets.length > 0 && (
            <optgroup label="Projets">
              {projets.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nom}</option>)}
            </optgroup>
          )}
        </select>
      </label>
      <label>Fournisseur
        <input id={`${pref}-four`} name="fournisseur" required list={`${pref}-fournisseurs`} value={fournisseur} onChange={(e) => setFournisseur(e.target.value)} placeholder="Nom du fournisseur" />
      </label>
      <datalist id={`${pref}-fournisseurs`}>{fournisseurs.map((f) => <option key={f.id} value={f.nom} />)}</datalist>
      <label>Objet (facultatif)<input id={`${pref}-objet`} name="objet" defaultValue={demande?.objet ?? ""} placeholder="ex. Matériel solaire Kalaban" /></label>
      <label>Livraison prévue<input id={`${pref}-liv`} name="livraison_le" type="date" /></label>
      <label>TVA
        <select id={`${pref}-tva`} name="taux_tva" value={exonere ? "0" : "pays"} onChange={(e) => setExonere(e.target.value === "0")}>
          <option value="pays">Taux du pays ({tva} %)</option><option value="0">Exonérée (0 %)</option>
        </select>
      </label>

      <div className="tbl" style={{ gridColumn: "1/-1" }}>
        <table>
          <thead><tr><th>#</th><th>Article (désignation)</th><th>Unité</th><th className="num">Quantité</th><th className="num">Prix unitaire HT</th><th className="num">Montant HT</th><th></th></tr></thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={l.cle}>
                <td>{i + 1}</td>
                <td><input aria-label={`Désignation ligne ${i + 1}`} value={l.designation} list={`${pref}-articles`} onChange={(e) => maj(l.cle, "designation", e.target.value)} required style={{ width: "100%", minWidth: 180 }} /></td>
                <td><input aria-label={`Unité ligne ${i + 1}`} value={l.unite} list="unites-bc" onChange={(e) => maj(l.cle, "unite", e.target.value)} style={{ width: 70 }} /></td>
                <td className="num"><input aria-label={`Quantité ligne ${i + 1}`} type="number" min="0" step="any" value={l.quantite} onChange={(e) => maj(l.cle, "quantite", e.target.value)} required style={{ width: 90 }} /></td>
                <td className="num"><input aria-label={`Prix unitaire HT ligne ${i + 1}`} type="number" min="0" step="1" value={l.pu} onChange={(e) => maj(l.cle, "pu", e.target.value)} required style={{ width: 120 }} /></td>
                <td className="num">{fcfa(Math.round(nombre(l.quantite) * nombre(l.pu)))}</td>
                <td>{lignes.length > 1 && <button type="button" className="btn sm" onClick={() => retirer(l.cle)} aria-label={`Retirer la ligne ${i + 1}`}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={5} className="num">Total HT</td><td className="num"><b>{fcfa(ht)}</b></td><td></td></tr>
            <tr><td colSpan={5} className="num">TVA {taux ? `${taux} %` : "exonérée"}</td><td className="num">{fcfa(tvaMontant)}</td><td></td></tr>
            <tr><td colSpan={5} className="num">Total TTC</td><td className="num"><b>{fcfa(ht + tvaMontant)}</b></td><td></td></tr>
          </tfoot>
        </table>
        <datalist id={`${pref}-articles`}>{proposes.map((s) => <option key={(s.tiers_id ?? "") + s.designation} value={s.designation}>{s.pu != null ? `${fcfa(s.pu)} FCFA HT / ${s.unite ?? "u"}` : s.unite ?? ""}</option>)}</datalist>
        <datalist id="unites-bc">{["u", "m", "ml", "m²", "m³", "kg", "t", "l", "rouleau", "paire", "carton", "ff"].map((u) => <option key={u} value={u} />)}</datalist>
      </div>
      <button type="button" className="btn" onClick={ajouter}>+ Ajouter une ligne</button>
      <button className="btn pri" type="submit" disabled={enCours || ht <= 0}>Soumettre au RAF / DO</button>
      <Retour etat={etat} />
    </form>
  );
}

/** Demande d'achat de l'ancien circuit encore en attente : la commander ou la rejeter. */
export function TraiterDemande({ demande, peutCommander, ...form }: {
  demande: { id: string; numero: string; objet: string; details: string | null; chantier_id: string | null };
  peutCommander: boolean; projets: Projet[]; fraisGeneraux: boolean; fournisseurs: Fournisseur[]; suggestions: Suggestion[]; tva: number;
}) {
  const [etatRej, actionRej, enCoursRej] = useActionState(rejeterDemande, null);
  return (
    <details>
      <summary className="btn sm">Traiter</summary>
      {peutCommander && <div style={{ marginTop: 8 }}><FormBonCommande {...form} demande={demande} /></div>}
      <form className="inline" action={actionRej} style={{ marginTop: 8 }}>
        <input type="hidden" name="id" value={demande.id} /><input type="hidden" name="numero" value={demande.numero} />
        <label>Motif du rejet<input name="motif" required /></label>
        <button className="btn sm bad" type="submit" disabled={enCoursRej}>Rejeter la demande</button>
        <Retour etat={etatRej} />
      </form>
    </details>
  );
}

export function DecisionBon({ id, numero }: { id: string; numero: string }) {
  const [etat, action, enCours] = useActionState(deciderBonCommande, null);
  return (
    <form action={action} className="statusline" style={{ flexWrap: "wrap" }}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="numero" value={numero} />
      <button className="btn sm ok" name="accepte" value="1" disabled={enCours}>Valider</button>
      <input name="motif" placeholder="Motif si rejet" aria-label="Motif du rejet" style={{ width: 140 }} />
      <button className="btn sm bad" name="accepte" value="0" disabled={enCours}>Rejeter</button>
      <Retour etat={etat} />
    </form>
  );
}
