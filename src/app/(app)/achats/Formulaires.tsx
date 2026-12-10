"use client";
import { useActionState, useEffect, useMemo, useState } from "react";
import { fcfa } from "@/lib/format";
import { commanderDemandes, creerBonCommande, creerDemandeAchat, deciderBonCommande, rejeterDemande } from "./actions";

type Etat = { ok?: string; erreur?: string } | null;
function Retour({ etat }: { etat: Etat }) {
  if (etat?.erreur) return <p className="erreur" style={{ gridColumn: "1/-1" }}>{etat.erreur}</p>;
  if (etat?.ok) return <p className="succes" style={{ gridColumn: "1/-1" }}>{etat.ok}</p>;
  return null;
}

export type Projet = { id: string; code: string; nom: string };
export type Fournisseur = { id: string; nom: string; assujetti_tva?: boolean; taux_aib?: number };
/** Article proposé à la saisie : catalogue du stock ou bordereau des prix d'un fournisseur. */
export type Suggestion = { designation: string; unite: string | null; pu: number | null; tiers_id: string | null; article_id: string | null };
export type LigneAchat = { designation: string; unite: string | null; quantite: number; prix: number | null; article_id: string | null };
export type DemandeEnAttente = {
  id: string; numero: string; objet: string; details: string | null; imputation: string; libelleImputation: string;
  demandeur: string; demandeurId: string; fournisseur: string | null; estime: number | null; besoinLe: string | null; lignes: LigneAchat[];
};

type Ligne = { cle: number; designation: string; unite: string; quantite: string; pu: string; article_id: string };
const nombre = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const ligneVide = (cle: number): Ligne => ({ cle, designation: "", unite: "", quantite: "", pu: "", article_id: "" });
const UNITES = ["u", "m", "ml", "m²", "m³", "kg", "t", "l", "rouleau", "paire", "carton", "ff"];

/** Tableau de lignes d'articles avec totaux ; les lignes partent dans un champ caché « lignes » (JSON). */
function Lignes({ pref, initiales, prixRequis, champPrix, libellePrix, suggestions, tiersId, tva, aib = 0 }: {
  pref: string; initiales: LigneAchat[]; prixRequis: boolean; champPrix: "prix_estime_ht" | "prix_unitaire_ht"; libellePrix: string;
  suggestions: Suggestion[]; tiersId: string; tva: number | null; aib?: number;
}) {
  const [lignes, setLignes] = useState<Ligne[]>(() => initiales.length
    ? initiales.map((l, i) => ({ cle: i + 1, designation: l.designation, unite: l.unite ?? "", quantite: String(l.quantite), pu: l.prix == null ? "" : String(l.prix), article_id: l.article_id ?? "" }))
    : [ligneVide(1)]);
  const [suivante, setSuivante] = useState(initiales.length + 2);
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
  const ajouter = () => { setLignes((ls) => [...ls, ligneVide(suivante)]); setSuivante((n) => n + 1); };
  const retirer = (cle: number) => setLignes((ls) => (ls.length > 1 ? ls.filter((l) => l.cle !== cle) : ls));

  const ht = lignes.reduce((a, l) => a + Math.round(nombre(l.quantite) * nombre(l.pu)), 0);
  const tvaMontant = tva == null ? 0 : Math.round((ht * tva) / 100);
  const aibMontant = Math.round((ht * aib) / 100);
  const json = JSON.stringify(lignes.filter((l) => l.designation.trim() || l.quantite || l.pu).map((l) => ({
    designation: l.designation.trim(), unite: l.unite.trim() || null, quantite: nombre(l.quantite),
    [champPrix]: l.pu.trim() === "" ? null : nombre(l.pu), article_id: l.article_id || null,
  })));

  return (
    <div className="tbl" style={{ gridColumn: "1/-1" }}>
      <input type="hidden" name="lignes" value={json} />
      <table>
        <thead><tr><th>#</th><th>Article (désignation)</th><th>Unité</th><th className="num">Quantité</th><th className="num">{libellePrix}</th><th className="num">Montant HT</th><th></th></tr></thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={l.cle}>
              <td>{i + 1}</td>
              <td><input aria-label={`Désignation ligne ${i + 1}`} value={l.designation} list={`${pref}-articles`} onChange={(e) => maj(l.cle, "designation", e.target.value)} required style={{ width: "100%", minWidth: 180 }} /></td>
              <td><input aria-label={`Unité ligne ${i + 1}`} value={l.unite} list="unites-achat" onChange={(e) => maj(l.cle, "unite", e.target.value)} style={{ width: 70 }} /></td>
              <td className="num"><input aria-label={`Quantité ligne ${i + 1}`} type="number" min="0" step="any" value={l.quantite} onChange={(e) => maj(l.cle, "quantite", e.target.value)} required style={{ width: 90 }} /></td>
              <td className="num"><input aria-label={`${libellePrix} ligne ${i + 1}`} type="number" min="0" step="1" value={l.pu} onChange={(e) => maj(l.cle, "pu", e.target.value)} required={prixRequis} style={{ width: 120 }} /></td>
              <td className="num">{l.pu ? fcfa(Math.round(nombre(l.quantite) * nombre(l.pu))) : "—"}</td>
              <td>{lignes.length > 1 && <button type="button" className="btn sm" onClick={() => retirer(l.cle)} aria-label={`Retirer la ligne ${i + 1}`}>✕</button>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={5} className="num">{tva == null ? "Total estimé HT" : "Total HT"}</td><td className="num"><b>{fcfa(ht)}</b></td><td></td></tr>
          {tva != null && <>
            <tr><td colSpan={5} className="num">TVA {tva ? `${tva} %` : "exonérée"}</td><td className="num">{fcfa(tvaMontant)}</td><td></td></tr>
            <tr><td colSpan={5} className="num">Total TTC</td><td className="num"><b>{fcfa(ht + tvaMontant)}</b></td><td></td></tr>
            {aib > 0 && <>
              <tr><td colSpan={5} className="num">AIB retenu {aib} % (sur le HT)</td><td className="num">− {fcfa(aibMontant)}</td><td></td></tr>
              <tr><td colSpan={5} className="num">Net à payer au fournisseur</td><td className="num"><b>{fcfa(ht + tvaMontant - aibMontant)}</b></td><td></td></tr>
            </>}
          </>}
        </tfoot>
      </table>
      <datalist id={`${pref}-articles`}>{proposes.map((s) => <option key={(s.tiers_id ?? "") + s.designation} value={s.designation}>{s.pu != null ? `${fcfa(s.pu)} FCFA HT / ${s.unite ?? "u"}` : s.unite ?? ""}</option>)}</datalist>
      <datalist id="unites-achat">{UNITES.map((u) => <option key={u} value={u} />)}</datalist>
      <button type="button" className="btn" onClick={ajouter} style={{ marginTop: 8 }}>+ Ajouter une ligne</button>
    </div>
  );
}

const ficheFournisseur = (fournisseurs: Fournisseur[], nom: string) => fournisseurs.find((f) => f.nom.toLowerCase() === nom.trim().toLowerCase());
const idFournisseur = (fournisseurs: Fournisseur[], nom: string) => ficheFournisseur(fournisseurs, nom)?.id ?? "";

/** TVA du bon : celle de la fiche du fournisseur (non assujetti = 0 %), sinon le choix fait sur le bon. */
function TvaBon({ id, fiche, exonere, setExonere, tva }: { id: string; fiche?: Fournisseur; exonere: boolean; setExonere: (v: boolean) => void; tva: number }) {
  if (fiche?.assujetti_tva === false) {
    return <label>TVA<input id={id} value="Non assujetti (0 %) selon sa fiche" readOnly /><input type="hidden" name="taux_tva" value="0" /></label>;
  }
  return (
    <label>TVA
      <select id={id} name="taux_tva" value={exonere ? "0" : "pays"} onChange={(e) => setExonere(e.target.value === "0")}>
        <option value="pays">Taux du pays ({tva} %)</option><option value="0">Exonérée (0 %)</option>
      </select>
    </label>
  );
}
const aibDe = (fiche?: Fournisseur) => Number(fiche?.taux_aib ?? 0) || 0;
const tvaDe = (fiche: Fournisseur | undefined, exonere: boolean, tva: number) => (fiche?.assujetti_tva === false || exonere ? 0 : tva);

/** Demande d'achat à plusieurs lignes, initiée par le RLA, le chef de projet ou le RT. */
export function FormDemandeAchat({ projets, fraisGeneraux, fournisseurs, suggestions }: {
  projets: Projet[]; fraisGeneraux: boolean; fournisseurs: Fournisseur[]; suggestions: Suggestion[];
}) {
  const [etat, action, enCours] = useActionState(creerDemandeAchat, null);
  const [fournisseur, setFournisseur] = useState("");
  const [version, setVersion] = useState(0);
  // Demande enregistrée : on repart d'un formulaire vide (le message de confirmation reste affiché).
  useEffect(() => { if (etat?.ok) { setFournisseur(""); setVersion((v) => v + 1); } }, [etat]);
  return (
    <>
      <form className="inline" action={action} key={version}>
        <label>Imputation
          <select id="da-imp" name="imputation" required defaultValue="">
            <option value="" disabled>— Choisir le projet ou les frais généraux —</option>
            {fraisGeneraux && <option value="FG">Frais généraux (hors projet)</option>}
            {projets.length > 0 && <optgroup label="Projets">{projets.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nom}</option>)}</optgroup>}
          </select>
        </label>
        <label>Objet (facultatif)<input id="da-objet" name="objet" placeholder="ex. Matériel solaire Kalaban" /></label>
        <label>Fournisseur suggéré (facultatif)
          <input id="da-four" name="fournisseur" list="da-fournisseurs" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)} />
        </label>
        <datalist id="da-fournisseurs">{fournisseurs.map((f) => <option key={f.id} value={f.nom} />)}</datalist>
        <label>Nécessaire le<input id="da-date" name="besoin_le" type="date" /></label>
        <label style={{ gridColumn: "span 2" }}>Précisions<input id="da-det" name="details" placeholder="ex. marque, référence, lieu de livraison" /></label>
        <Lignes pref="da" initiales={[]} prixRequis={false} champPrix="prix_estime_ht" libellePrix="Prix estimé HT (facultatif)"
          suggestions={suggestions} tiersId={idFournisseur(fournisseurs, fournisseur)} tva={null} />
        <button className="btn pri" type="submit" disabled={enCours}>Soumettre au RAF / DO</button>
        {etat?.erreur && <Retour etat={etat} />}
      </form>
      {etat?.ok && <p className="succes">{etat.ok}</p>}
    </>
  );
}

/** Bon de commande direct, sans demande d'achat (DG, DO, RAF, RT), soumis à la validation du RAF ou du DO. */
export function FormBonDirect({ projets, fraisGeneraux, fournisseurs, suggestions, tva }: {
  projets: Projet[]; fraisGeneraux: boolean; fournisseurs: Fournisseur[]; suggestions: Suggestion[]; tva: number;
}) {
  const [etat, action, enCours] = useActionState(creerBonCommande, null);
  const [fournisseur, setFournisseur] = useState("");
  const [exonere, setExonere] = useState(false);
  const [version, setVersion] = useState(0);
  const fiche = ficheFournisseur(fournisseurs, fournisseur);
  useEffect(() => { if (etat?.ok) { setFournisseur(""); setExonere(false); setVersion((v) => v + 1); } }, [etat]);
  return (
    <>
      <form className="inline" action={action} key={version}>
        <label>Imputation
          <select id="bcd-imp" name="imputation" required defaultValue="">
            <option value="" disabled>— Choisir le projet ou les frais généraux —</option>
            {fraisGeneraux && <option value="FG">Frais généraux (hors projet)</option>}
            {projets.length > 0 && <optgroup label="Projets">{projets.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nom}</option>)}</optgroup>}
          </select>
        </label>
        <label>Fournisseur
          <input id="bcd-four" name="fournisseur" required list="bcd-fournisseurs" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)} />
        </label>
        <datalist id="bcd-fournisseurs">{fournisseurs.map((f) => <option key={f.id} value={f.nom} />)}</datalist>
        <label>Objet (facultatif)<input id="bcd-objet" name="objet" placeholder="ex. Achat urgent groupe électrogène" /></label>
        <label>Livraison prévue<input id="bcd-liv" name="livraison_le" type="date" /></label>
        <TvaBon id="bcd-tva" fiche={fiche} exonere={exonere} setExonere={setExonere} tva={tva} />
        <Lignes pref="bcd" initiales={[]} prixRequis champPrix="prix_unitaire_ht" libellePrix="Prix unitaire HT"
          suggestions={suggestions} tiersId={fiche?.id ?? ""} tva={tvaDe(fiche, exonere, tva)} aib={aibDe(fiche)} />
        <button className="btn pri" type="submit" disabled={enCours}>Soumettre au RAF / DO</button>
        {etat?.erreur && <Retour etat={etat} />}
      </form>
      {etat?.ok && <p className="succes">{etat.ok}</p>}
    </>
  );
}

/** Le RAF ou le DO coche une ou plusieurs demandes et les valide en un seul bon de commande. */
export function ValiderDemandes({ demandes, moi, fournisseurs, suggestions, tva }: {
  demandes: DemandeEnAttente[]; moi: string; fournisseurs: Fournisseur[]; suggestions: Suggestion[]; tva: number;
}) {
  const [etat, action, enCours] = useActionState(commanderDemandes, null);
  const [choix, setChoix] = useState<string[]>([]);
  const [fournisseur, setFournisseur] = useState("");
  const [exonere, setExonere] = useState(false);
  useEffect(() => { if (etat?.ok) { setChoix([]); setFournisseur(""); setExonere(false); } }, [etat]);

  const choisies = demandes.filter((d) => choix.includes(d.id));
  const fiche = ficheFournisseur(fournisseurs, fournisseur);
  const imputation = choisies[0]?.imputation;
  const basculer = (d: DemandeEnAttente) => {
    const suivant = choix.includes(d.id) ? choix.filter((x) => x !== d.id) : [...choix, d.id];
    setChoix(suivant);
    // Fournisseur proposé : celui suggéré par les demandes cochées, s'il est le même.
    const sugg = new Set(demandes.filter((x) => suivant.includes(x.id)).map((x) => x.fournisseur).filter(Boolean) as string[]);
    if (!fournisseur && sugg.size === 1) setFournisseur([...sugg][0]);
  };

  return (
    <>
      <div className="tbl">
        <table>
          <thead><tr><th></th><th>Demande</th><th>Imputation</th><th>Initiée par</th><th>Articles</th><th className="num">Estimé HT</th><th className="num">Nécessaire le</th><th>Rejet</th></tr></thead>
          <tbody>
            {demandes.map((d) => {
              const sienne = d.demandeurId === moi;
              const coche = choix.includes(d.id);
              const autreImp = !coche && imputation !== undefined && d.imputation !== imputation;
              return (
                <tr key={d.id}>
                  <td><input type="checkbox" aria-label={`Choisir ${d.numero}`} checked={coche} disabled={sienne || autreImp} onChange={() => basculer(d)}
                    title={sienne ? "Vous ne validez pas votre propre demande" : autreImp ? "Imputation différente des demandes cochées" : "Ajouter au bon de commande"} /></td>
                  <td><span className="code">{d.numero}</span><br />{d.objet}{d.details && <><br /><span className="note">{d.details}</span></>}{d.fournisseur && <><br /><span className="note">Fournisseur suggéré : {d.fournisseur}</span></>}</td>
                  <td>{d.libelleImputation}</td>
                  <td>{d.demandeur}</td>
                  <td className="note">{d.lignes.map((l, i) => <div key={i}>{l.designation} : {Number(l.quantite).toLocaleString("fr-FR")} {l.unite ?? ""}{l.prix != null && <> × {fcfa(l.prix)}</>}</div>)}</td>
                  <td className="num">{d.estime ? fcfa(d.estime) : "—"}</td>
                  <td className="num">{d.besoinLe ?? "—"}</td>
                  <td>{!sienne && <RejetDemande id={d.id} numero={d.numero} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {choisies.length === 0 && <p className="note" style={{ marginTop: 8 }}>Cochez une ou plusieurs demandes de même imputation pour les valider en un seul bon de commande.</p>}
      {choisies.length > 0 && (
        <form className="inline" action={action} key={choix.join(",")} style={{ marginTop: 10 }}>
          {choisies.map((d) => <input key={d.id} type="hidden" name="demandes" value={d.id} />)}
          <input type="hidden" name="numeros" value={choisies.map((d) => d.numero).join(", ")} />
          <p className="note" style={{ gridColumn: "1/-1", margin: 0 }}>
            Bon de commande pour {choisies.length} demande(s) : {choisies.map((d) => d.numero).join(", ")} ({choisies[0].libelleImputation}). Ajustez les quantités et les prix définitifs.
          </p>
          <label>Fournisseur
            <input name="fournisseur" required list="bc-fournisseurs" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)} />
          </label>
          <datalist id="bc-fournisseurs">{fournisseurs.map((f) => <option key={f.id} value={f.nom} />)}</datalist>
          <label>Objet (facultatif)<input name="objet" placeholder={choisies.map((d) => d.objet).join(" + ").slice(0, 80)} /></label>
          <label>Livraison prévue<input name="livraison_le" type="date" /></label>
          <TvaBon id="bc-tva" fiche={fiche} exonere={exonere} setExonere={setExonere} tva={tva} />
          <Lignes pref="bc" initiales={choisies.flatMap((d) => d.lignes)} prixRequis champPrix="prix_unitaire_ht" libellePrix="Prix unitaire HT"
            suggestions={suggestions} tiersId={fiche?.id ?? ""} tva={tvaDe(fiche, exonere, tva)} aib={aibDe(fiche)} />
          <button className="btn pri" type="submit" disabled={enCours}>Valider en bon de commande</button>
          {etat?.erreur && <Retour etat={etat} />}
        </form>
      )}
      {etat?.ok && <p className="succes" style={{ marginTop: 8 }}>{etat.ok}</p>}
    </>
  );
}

function RejetDemande({ id, numero }: { id: string; numero: string }) {
  const [etat, action, enCours] = useActionState(rejeterDemande, null);
  return (
    <details>
      <summary className="btn sm bad">Rejeter</summary>
      <form action={action} className="statusline" style={{ marginTop: 6 }}>
        <input type="hidden" name="id" value={id} /><input type="hidden" name="numero" value={numero} />
        <input name="motif" required placeholder="Motif du rejet" aria-label="Motif du rejet" style={{ width: 150 }} />
        <button className="btn sm bad" type="submit" disabled={enCours}>Confirmer</button>
        {etat?.erreur && <span className="erreur">{etat.erreur}</span>}
      </form>
    </details>
  );
}

/** Bon de commande « À valider » (créé directement par le DG, le DO, le RAF ou le RT) : le RAF ou le DO décide, jamais son créateur. */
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
