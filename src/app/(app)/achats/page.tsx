import Link from "next/link";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { Kpi, Pastille } from "@/components/ui";
import Justificatifs from "@/components/Justificatifs";
import { documentsPar } from "@/lib/justificatifs";
import { tauxDuPays } from "@/lib/parametres";
import { DecisionBon, FormBonDirect, FormDemandeAchat, ValiderDemandes, type DemandeEnAttente, type LigneAchat, type Suggestion } from "./Formulaires";

const TON: Record<string, "ok" | "warn" | "bad"> = { Soumise: "warn", Commandée: "ok", Rejetée: "bad", "À valider": "warn", Validé: "ok", Rejeté: "bad" };

type LigneLue = { ordre: number; designation: string; unite: string | null; quantite: number; article_id: string | null };

const FILTRES = [["tous", "Tous"], ["valides", "Validés"], ["attente", "À valider"], ["rejetes", "Rejetés"], ["miens", "Mes bons"]] as const;

export default async function Achats({ searchParams }: { searchParams: Promise<{ bons?: string }> }) {
  const s = await exigerSession();
  const filtre = (await searchParams).bons ?? "tous";
  const supabase = await supabaseServeur();
  const demande = s.peut("da.demander");
  const valide = s.peut("bc.valider");
  const direct = s.peut("bc.initier");
  const saisie = demande || valide || direct;
  const vide = Promise.resolve({ data: [] as never[] });
  const [{ data: demandes }, { data: lignesDa }, { data: bons }, { data: lignesBc }, { data: chantiers }, { data: profils }, { data: mes },
         { data: fournisseurs }, { data: articles }, { data: bordereaux }, { tva }] = await Promise.all([
    supabase.from("demandes_achat").select("*").order("cree_le", { ascending: false }),
    supabase.from("lignes_demande_achat").select("demande_id,ordre,designation,unite,quantite,prix_estime_ht,article_id").order("ordre"),
    supabase.from("bons_commande").select("*").order("cree_le", { ascending: false }),
    supabase.from("lignes_bon_commande").select("bon_id,ordre,designation,unite,quantite,prix_unitaire_ht,montant_ht").order("ordre"),
    supabase.from("chantiers").select("id,code,nom").order("code"),
    supabase.from("profils").select("id,nom"),
    supabase.rpc("mes_chantiers"),
    saisie ? supabase.from("tiers").select("*").eq("type", "fournisseur").eq("actif", true).order("nom") : vide,
    saisie ? supabase.from("articles").select("id,designation,unite").eq("actif", true).is("client_id", null).order("designation") : vide,
    saisie ? supabase.from("bordereau_prix").select("tiers_id,designation,unite,prix_unitaire_ht").eq("actif", true) : vide,
    tauxDuPays(),
  ]);
  const suggestions: Suggestion[] = [
    ...((bordereaux ?? []) as { tiers_id: string; designation: string; unite: string; prix_unitaire_ht: number }[])
      .map((b) => ({ designation: b.designation, unite: b.unite, pu: Number(b.prix_unitaire_ht), tiers_id: b.tiers_id, article_id: null })),
    ...((articles ?? []) as { id: string; designation: string; unite: string }[])
      .map((a) => ({ designation: a.designation, unite: a.unite, pu: null, tiers_id: null, article_id: a.id })),
  ];
  const grouper = <T extends Record<string, unknown>>(rows: T[] | null, cle: keyof T) => {
    const m = new Map<string, T[]>();
    for (const r of rows ?? []) m.set(String(r[cle]), [...(m.get(String(r[cle])) ?? []), r]);
    return m;
  };
  const lignesParBon = grouper(lignesBc, "bon_id");
  const lignesParDemande = grouper(lignesDa, "demande_id");
  const noms = new Map((profils ?? []).map((p) => [p.id, p.nom]));
  const docsBc = await documentsPar("bon_commande");
  const deposeBc = valide || s.peut("bc.initier");
  const codes = new Map((chantiers ?? []).map((c) => [c.id, c.code]));
  const perim = new Set(((mes ?? []) as unknown as string[]).map((x) => (typeof x === "string" ? x : Object.values(x)[0] as string)));
  const projets = (chantiers ?? []).filter((c) => s.global || perim.has(c.id));
  const da = demandes ?? [];
  const bc = bons ?? [];
  const numeroBc = new Map(bc.map((b) => [b.id, b.numero]));
  // « Mes bons » : ceux que j'ai établis ou validés, et ceux qui regroupent mes demandes.
  const mesBons = new Set(da.filter((d) => d.demandeur_id === s.profil.id && d.bon_commande_id).map((d) => d.bon_commande_id as string));
  const bcAffiches = bc.filter((b) => filtre === "valides" ? b.statut === "Validé" : filtre === "attente" ? b.statut === "À valider"
    : filtre === "rejetes" ? b.statut === "Rejeté" : filtre === "miens" ? (b.initie_par === s.profil.id || b.valide_par === s.profil.id || mesBons.has(b.id) || da.some((d) => d.id === b.demande_id && d.demandeur_id === s.profil.id)) : true);
  const enAttente = da.filter((d) => d.statut === "Soumise");
  const aValider = bc.filter((b) => b.statut === "À valider").length;
  const engage = bc.filter((b) => b.statut === "Validé").reduce((a, b) => a + Number(b.montant_ttc), 0);
  const imputation = (ch: string | null) => (ch ? <span className="code">{codes.get(ch)}</span> : <span className="dom">Frais généraux</span>);

  const aTraiter: DemandeEnAttente[] = enAttente.map((d) => ({
    id: d.id, numero: d.numero, objet: d.objet, details: d.details, imputation: d.chantier_id ?? "FG",
    libelleImputation: d.chantier_id ? `${codes.get(d.chantier_id) ?? "Projet"}` : "Frais généraux",
    demandeur: noms.get(d.demandeur_id) ?? "—", demandeurId: d.demandeur_id, fournisseur: d.fournisseur_suggere ?? null,
    estime: d.montant_estime ? Number(d.montant_estime) : null, besoinLe: d.besoin_le ? dateFr(d.besoin_le) : null,
    lignes: ((lignesParDemande.get(d.id) ?? []) as (LigneLue & { prix_estime_ht: number | null })[]).map((l): LigneAchat => ({
      designation: l.designation, unite: l.unite, quantite: Number(l.quantite), prix: l.prix_estime_ht == null ? null : Number(l.prix_estime_ht), article_id: l.article_id,
    })),
  }));
  const historique = valide ? da.filter((d) => d.statut !== "Soumise") : da;

  return (
    <>
      <div className="head">
        <div>
          <h1>Achats</h1>
          <p className="sub">Le RLA, le chef de projet ou le Responsable technique initie une demande d&apos;achat, avec une ligne par article. Le RAF ou le Directeur des Opérations coche une ou plusieurs demandes et les valide en un seul bon de commande. Le DG, le DO, le RAF ou le RT peut aussi créer un bon de commande directement : le RAF ou le DO le valide. Personne ne valide sa propre demande ni son propre bon.</p>
        </div>
        {valide && enAttente.length > 0 && <Pastille texte={`${enAttente.length} demande(s) à valider`} ton="warn" />}
        {valide && aValider > 0 && <Pastille texte={`${aValider} bon(s) à valider`} ton="warn" />}
      </div>

      {demande && (
        <section className="panel">
          <h2>Nouvelle demande d&apos;achat</h2>
          <FormDemandeAchat projets={projets} fraisGeneraux={s.global || s.peut("fg.saisir")} fournisseurs={fournisseurs ?? []} suggestions={suggestions} />
        </section>
      )}

      {valide && (
        <section className="panel">
          <h2>Demandes à valider en bon de commande</h2>
          {aTraiter.length
            ? <ValiderDemandes demandes={aTraiter} moi={s.profil.id} fournisseurs={fournisseurs ?? []} suggestions={suggestions} tva={tva} />
            : <p className="note">Aucune demande d&apos;achat en attente.</p>}
        </section>
      )}

      {direct && (
        <section className="panel">
          <details>
            <summary><h2 style={{ display: "inline" }}>Créer un bon de commande directement</h2> <span className="note">sans demande d&apos;achat ; validé ensuite par le RAF ou le DO (pas par vous)</span></summary>
            <FormBonDirect projets={projets} fraisGeneraux={s.global || s.peut("fg.saisir")} fournisseurs={fournisseurs ?? []} suggestions={suggestions} tva={tva} />
          </details>
        </section>
      )}

      {historique.length > 0 && <section className="panel">
        <h2>{valide ? "Demandes traitées" : "Demandes d'achat"}</h2>
        <div className="tbl">
          <table>
            <thead><tr><th>Demande</th><th>Imputation</th><th>Initiée par</th><th>Articles</th><th className="num">Estimé HT</th><th className="num">Nécessaire le</th><th>Statut</th></tr></thead>
            <tbody>
              {historique.map((d) => (
                <tr key={d.id}>
                  <td><span className="code">{d.numero}</span><br />{d.objet}{d.details && <><br /><span className="note">{d.details}</span></>}</td>
                  <td>{imputation(d.chantier_id)}</td>
                  <td>{noms.get(d.demandeur_id)}<br /><span className="note">{dateFr(d.cree_le.slice(0, 10))}</span></td>
                  <td className="note">{((lignesParDemande.get(d.id) ?? []) as LigneLue[]).map((l) => <div key={l.ordre}>{l.designation} : {Number(l.quantite).toLocaleString("fr-FR")} {l.unite ?? ""}</div>)}</td>
                  <td className="num">{d.montant_estime ? fcfa(d.montant_estime) : "—"}</td>
                  <td className="num">{d.besoin_le ? dateFr(d.besoin_le) : "—"}</td>
                  <td><Pastille texte={d.statut === "Soumise" ? "À valider (RAF ou DO)" : d.statut} ton={TON[d.statut]} />
                    {d.bon_commande_id && numeroBc.get(d.bon_commande_id) && <><br /><span className="note">Bon {numeroBc.get(d.bon_commande_id)}</span></>}
                    {d.motif_rejet && <><br /><span className="note">{d.motif_rejet}</span></>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>}

      <div className="kpis"><Kpi libelle="Engagé (bons de commande validés)" valeur={fcfa(engage)} unite="FCFA TTC" /></div>

      <section className="panel" id="bons">
        <h2>Bons de commande</h2>
        <p className="note">Une fois validé, ouvrez le bon avec « PDF » pour l&apos;imprimer ou l&apos;enregistrer en PDF et l&apos;envoyer au fournisseur.</p>
        <div className="tabs" role="tablist">
          {FILTRES.map(([k, libelle]) => (
            <Link key={k} href={`/achats?bons=${k}#bons`} role="tab" aria-selected={k === filtre} className="tab">{libelle}</Link>
          ))}
        </div>
        <div className="tbl">
          <table>
            <thead><tr><th>Bon</th><th>Imputation</th><th>Fournisseur</th><th className="num">Montant HT</th><th className="num">TVA</th><th className="num">Montant TTC</th><th>Établi par</th><th>Statut</th><th>Bon signé</th><th>Action</th></tr></thead>
            <tbody>
              {bcAffiches.map((b) => {
                const lignes = (lignesParBon.get(b.id) ?? []) as unknown as (LigneLue & { prix_unitaire_ht: number; montant_ht: number })[];
                return (
                  <tr key={b.id}>
                    <td><span className="code">{b.numero}</span>{" "}
                      {b.statut === "Validé" && <Link className="btn sm pri" href={`/achats/bon/${b.id}`} title="Imprimer ou enregistrer en PDF pour le fournisseur">PDF</Link>}
                      <br />{b.objet}{b.livraison_le && <><br /><span className="note">Livraison {dateFr(b.livraison_le)}</span></>}
                      {lignes.length > 0 && (
                        <details><summary className="note">{lignes.length} ligne(s) d&apos;articles</summary>
                          <table style={{ fontSize: 12.5, marginTop: 4 }}><tbody>{lignes.map((l) => (
                            <tr key={l.ordre}><td>{l.designation}</td><td className="num">{Number(l.quantite).toLocaleString("fr-FR")} {l.unite ?? ""}</td><td className="num">× {fcfa(l.prix_unitaire_ht)}</td><td className="num">{fcfa(l.montant_ht)}</td></tr>
                          ))}</tbody></table>
                        </details>
                      )}
                    </td>
                    <td>{imputation(b.chantier_id)}</td>
                    <td>{b.fournisseur}</td>
                    <td className="num">{fcfa(b.montant_ht)}</td>
                    <td className="num">{fcfa(b.montant_tva)}<br /><span className="note">{Number(b.taux_tva) ? `${Number(b.taux_tva)} %` : "Exonéré"}</span></td>
                    <td className="num"><b>{fcfa(b.montant_ttc)}</b>{Number(b.taux_aib) > 0 && <><br /><span className="note">AIB {Number(b.taux_aib)} % : − {fcfa(b.montant_aib)}<br />Net à payer {fcfa(b.net_a_payer)}</span></>}</td>
                    <td>{noms.get(b.initie_par)}</td>
                    <td><Pastille texte={b.statut === "À valider" ? "À valider (RAF ou DO)" : b.statut} ton={TON[b.statut]} />{b.valide_par && <><br /><span className="note">par {noms.get(b.valide_par)}</span></>}{b.motif_rejet && <><br /><span className="note">{b.motif_rejet}</span></>}</td>
                    <td>{(b.statut === "Validé" || docsBc(b.id).length > 0) && <Justificatifs compact objet="bon_commande" objetId={b.id} numero={b.numero} pays={s.pays.code} fichiers={docsBc(b.id)} peutDeposer={deposeBc && b.statut === "Validé"} page="/achats" />}</td>
                    <td>{b.statut === "À valider" && valide && b.initie_par !== s.profil.id && <DecisionBon id={b.id} numero={b.numero} />}</td>
                  </tr>
                );
              })}
              {!bcAffiches.length && <tr><td colSpan={10} className="note">Aucun bon de commande{filtre !== "tous" ? " dans ce filtre" : ""}.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
