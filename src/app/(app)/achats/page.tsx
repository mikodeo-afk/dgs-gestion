import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { Kpi, Pastille } from "@/components/ui";
import Justificatifs from "@/components/Justificatifs";
import { documentsPar } from "@/lib/justificatifs";
import { tauxDuPays } from "@/lib/parametres";
import { DecisionBon, FormBonCommande, TraiterDemande, type Suggestion } from "./Formulaires";

const TON: Record<string, "ok" | "warn" | "bad"> = { Soumise: "warn", Commandée: "ok", Rejetée: "bad", "À valider": "warn", Validé: "ok", Rejeté: "bad" };

export default async function Achats() {
  const s = await exigerSession();
  const supabase = await supabaseServeur();
  const initie = s.peut("bc.initier");
  const [{ data: demandes }, { data: bons }, { data: lignesBc }, { data: chantiers }, { data: profils }, { data: mes }, { data: fournisseurs }, { data: articles }, { data: bordereaux }, { tva }] = await Promise.all([
    supabase.from("demandes_achat").select("*").order("cree_le", { ascending: false }),
    supabase.from("bons_commande").select("*").order("cree_le", { ascending: false }),
    supabase.from("lignes_bon_commande").select("bon_id,ordre,designation,unite,quantite,prix_unitaire_ht,montant_ht").order("ordre"),
    supabase.from("chantiers").select("id,code,nom").order("code"),
    supabase.from("profils").select("id,nom"),
    supabase.rpc("mes_chantiers"),
    initie ? supabase.from("tiers").select("id,nom").eq("type", "fournisseur").eq("actif", true).order("nom") : Promise.resolve({ data: [] as { id: string; nom: string }[] }),
    initie ? supabase.from("articles").select("id,designation,unite").eq("actif", true).is("client_id", null).order("designation") : Promise.resolve({ data: [] as { id: string; designation: string; unite: string }[] }),
    initie ? supabase.from("bordereau_prix").select("tiers_id,designation,unite,prix_unitaire_ht").eq("actif", true) : Promise.resolve({ data: [] as { tiers_id: string; designation: string; unite: string; prix_unitaire_ht: number }[] }),
    tauxDuPays(),
  ]);
  const suggestions: Suggestion[] = [
    ...(bordereaux ?? []).map((b) => ({ designation: b.designation, unite: b.unite, pu: Number(b.prix_unitaire_ht), tiers_id: b.tiers_id, article_id: null })),
    ...(articles ?? []).map((a) => ({ designation: a.designation, unite: a.unite, pu: null, tiers_id: null, article_id: a.id })),
  ];
  const lignesPar = new Map<string, NonNullable<typeof lignesBc>>();
  for (const l of lignesBc ?? []) lignesPar.set(l.bon_id, [...(lignesPar.get(l.bon_id) ?? []), l]);
  const noms = new Map((profils ?? []).map((p) => [p.id, p.nom]));
  const docsBc = await documentsPar("bon_commande");
  const deposeBc = initie || s.peut("bc.valider");
  const codes = new Map((chantiers ?? []).map((c) => [c.id, c.code]));
  const perim = new Set(((mes ?? []) as unknown as string[]).map((x) => (typeof x === "string" ? x : Object.values(x)[0] as string)));
  const projets = (chantiers ?? []).filter((c) => s.global || perim.has(c.id));
  const fg = s.global || s.peut("fg.saisir");
  const form = { projets, fraisGeneraux: fg, fournisseurs: fournisseurs ?? [], suggestions, tva };
  const da = demandes ?? [];
  const bc = bons ?? [];
  const aEtudier = da.filter((d) => d.statut === "Soumise").length;
  const aValider = bc.filter((b) => b.statut === "À valider").length;
  const engage = bc.filter((b) => b.statut === "Validé").reduce((a, b) => a + Number(b.montant_ttc), 0);

  return (
    <>
      <div className="head">
        <div>
          <h1>Achats</h1>
          <p className="sub">Le RLA, le chef de projet ou le Responsable technique initie le bon de commande, avec une ligne par article ; le RAF ou le Directeur des Opérations le valide. Personne ne valide un bon qu&apos;il a initié.</p>
        </div>
        {(initie || s.peut("bc.valider")) && aEtudier > 0 && <Pastille texte={`${aEtudier} demande(s) d'achat à traiter`} ton="warn" />}
        {s.peut("bc.valider") && aValider > 0 && <Pastille texte={`${aValider} bon(s) à valider`} ton="warn" />}
      </div>
      {initie && (
        <section className="panel">
          <h2>Nouveau bon de commande</h2>
          <FormBonCommande {...form} />
        </section>
      )}

      {da.length > 0 && <section className="panel">
        <h2>Demandes d&apos;achat (ancien circuit)</h2>
        <div className="tbl">
          <table>
            <thead><tr><th>Demande</th><th>Imputation</th><th>Initiée par</th><th className="num">Coût estimé</th><th className="num">Nécessaire le</th><th>Statut</th><th>Action</th></tr></thead>
            <tbody>
              {da.map((d) => (
                <tr key={d.id}>
                  <td><span className="code">{d.numero}</span><br />{d.objet}{d.details && <><br /><span className="note">{d.details}</span></>}</td>
                  <td>{d.chantier_id ? <span className="code">{codes.get(d.chantier_id)}</span> : <span className="dom">Frais généraux</span>}</td>
                  <td>{noms.get(d.demandeur_id)}<br /><span className="note">{dateFr(d.cree_le.slice(0, 10))}</span></td>
                  <td className="num">{d.montant_estime ? fcfa(d.montant_estime) : "—"}</td>
                  <td className="num">{d.besoin_le ? dateFr(d.besoin_le) : "—"}</td>
                  <td><Pastille texte={d.statut === "Soumise" ? "À traiter" : d.statut} ton={TON[d.statut]} />{d.motif_rejet && <><br /><span className="note">{d.motif_rejet}</span></>}</td>
                  <td>{d.statut === "Soumise" && (initie || s.peut("bc.valider")) && <TraiterDemande demande={d} peutCommander={initie} {...form} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>}

      <div className="kpis"><Kpi libelle="Engagé (bons de commande validés)" valeur={fcfa(engage)} unite="FCFA TTC" /></div>

      <section className="panel">
        <h2>Bons de commande</h2>
        <div className="tbl">
          <table>
            <thead><tr><th>Bon</th><th>Imputation</th><th>Fournisseur</th><th className="num">Montant HT</th><th className="num">TVA</th><th className="num">Montant TTC</th><th>Initié par</th><th>Statut</th><th>Bon signé</th><th>Action</th></tr></thead>
            <tbody>
              {bc.map((b) => (
                <tr key={b.id}>
                  <td><span className="code">{b.numero}</span><br />{b.objet}{b.livraison_le && <><br /><span className="note">Livraison {dateFr(b.livraison_le)}</span></>}
                    {(lignesPar.get(b.id)?.length ?? 0) > 0 && (
                      <details><summary className="note">{lignesPar.get(b.id)!.length} ligne(s) d&apos;articles</summary>
                        <table style={{ fontSize: 12.5, marginTop: 4 }}><tbody>{lignesPar.get(b.id)!.map((l) => (
                          <tr key={l.ordre}><td>{l.designation}</td><td className="num">{Number(l.quantite).toLocaleString("fr-FR")} {l.unite ?? ""}</td><td className="num">× {fcfa(l.prix_unitaire_ht)}</td><td className="num">{fcfa(l.montant_ht)}</td></tr>
                        ))}</tbody></table>
                      </details>
                    )}
                  </td>
                  <td>{b.chantier_id ? <span className="code">{codes.get(b.chantier_id)}</span> : <span className="dom">Frais généraux</span>}</td>
                  <td>{b.fournisseur}</td>
                  <td className="num">{fcfa(b.montant_ht)}</td>
                  <td className="num">{fcfa(b.montant_tva)}<br /><span className="note">{Number(b.taux_tva) ? `${Number(b.taux_tva)} %` : "Exonéré"}</span></td>
                  <td className="num"><b>{fcfa(b.montant_ttc)}</b></td>
                  <td>{noms.get(b.initie_par)}</td>
                  <td><Pastille texte={b.statut === "À valider" ? "À valider (RAF ou DO)" : b.statut} ton={TON[b.statut]} />{b.valide_par && <><br /><span className="note">par {noms.get(b.valide_par)}</span></>}{b.motif_rejet && <><br /><span className="note">{b.motif_rejet}</span></>}</td>
                  <td>{(b.statut === "Validé" || docsBc(b.id).length > 0) && <Justificatifs compact objet="bon_commande" objetId={b.id} numero={b.numero} pays={s.pays.code} fichiers={docsBc(b.id)} peutDeposer={deposeBc && b.statut === "Validé"} page="/achats" />}</td>
                  <td>{b.statut === "À valider" && s.peut("bc.valider") && b.initie_par !== s.profil.id && <DecisionBon id={b.id} numero={b.numero} />}</td>
                </tr>
              ))}
              {!bc.length && <tr><td colSpan={10} className="note">Aucun bon de commande.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
