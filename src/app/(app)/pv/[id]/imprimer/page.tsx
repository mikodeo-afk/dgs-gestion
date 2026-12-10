import { notFound, redirect } from "next/navigation";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import type { Identite } from "@/lib/types";
import Visa from "@/components/Visa";
import { cachetDe, signaturesDe } from "@/lib/signatures";
import { BarreDocument, Cachet, EnTete, Pied } from "@/components/DocumentDgs";

/** PV d'exécution à envoyer au client ou au prestataire (pour signature, ou signé). */
export default async function PvImprimable({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession();
  if (!(s.peut("pv.initier") || s.peut("fin.voir") || s.peut("fc.emettre") || s.peut("ff.enregistrer"))) redirect("/");
  const { id } = await params;
  const supabase = await supabaseServeur();
  const { data: p } = await supabase.from("pv_execution").select("*, chantier:chantiers(code,nom,lieu)").eq("id", id).maybeSingle();
  if (!p) notFound();
  const [{ data: ident }, { data: lg }, { data: t }, { data: auteur }, sig] = await Promise.all([
    supabase.from("pays").select("*").eq("code", p.pays).maybeSingle(),
    supabase.from("pv_lignes").select("designation,unite,quantite,prix_unitaire_ht,montant_ht").eq("pv_id", id).order("cree_le"),
    p.tiers_id ? supabase.from("tiers").select("nom,ifu,rccm,adresse").eq("id", p.tiers_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("profils").select("nom").eq("id", p.initie_par).maybeSingle(),
    signaturesDe([p.initie_par]),
  ]);
  const e = (ident ?? {}) as Partial<Identite>;
  const cachet = await cachetDe(e.cachet_chemin);
  const tiers = t as { nom: string; ifu: string | null; rccm: string | null; adresse: string | null } | null;
  const lignes = (lg ?? []) as { designation: string; unite: string; quantite: number; prix_unitaire_ht: number; montant_ht: number }[];
  const ch = p.chantier as { code: string; nom: string; lieu: string | null } | null;
  const annule = p.statut === "Annulé";
  const qui = p.type === "client" ? "Le client" : "Le prestataire";

  return (
    <>
      <BarreDocument titre={`PV ${p.numero}`} retour={`/pv/${p.id}`} libelleRetour="Retour à la fiche du PV" pret={!annule}
        nomFichier={`PV ${p.numero} - ${p.tiers}`} avertissement="Ce PV est annulé : il ne doit pas être envoyé." />
      <article className="facture">
        {annule && <div className="annulee">ANNULÉ</div>}
        <EnTete e={e} />
        <h2>Procès-verbal d&apos;exécution n° {p.numero}</h2>
        <div className="bloc">
          <div><b>{p.type === "client" ? "Client" : "Prestataire"}</b><br />{tiers?.nom ?? p.tiers}{tiers?.adresse && <><br />{tiers.adresse}</>}{tiers?.ifu && <><br />IFU : {tiers.ifu}</>}{tiers?.rccm && <><br />RCCM : {tiers.rccm}</>}</div>
          <div><b>Projet</b><br />{ch?.code} · {ch?.nom}{ch?.lieu && <><br />{ch.lieu}</>}</div>
          <div><b>Date</b> : {dateFr(p.date_pv)}{p.avancement != null && <><br /><b>Avancement</b> : {p.avancement} %</>}{p.signe_le && <><br /><b>Signé le</b> : {dateFr(p.signe_le)}</>}</div>
        </div>
        <p style={{ fontSize: 13 }}><b>Objet :</b> {p.objet}</p>
        <table>
          <thead><tr><th>Désignation</th><th>Unité</th><th className="num">Quantité exécutée</th><th className="num">PU HT</th><th className="num">Montant HT (FCFA)</th></tr></thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={i}><td>{l.designation}</td><td>{l.unite}</td>
                <td className="num">{Number(l.quantite).toLocaleString("fr-FR", { maximumFractionDigits: 3 })}</td>
                <td className="num">{fcfa(l.prix_unitaire_ht)}</td><td className="num">{fcfa(l.montant_ht)}</td></tr>
            ))}
            {!lignes.length && <tr><td colSpan={4}>{p.objet}</td><td className="num">{fcfa(p.montant_ht)}</td></tr>}
          </tbody>
        </table>
        <table className="tot" style={{ maxWidth: 380, marginLeft: "auto" }}>
          <tbody><tr className="net"><td>Montant HT exécuté (FCFA)</td><td className="num">{fcfa(p.montant_ht)}</td></tr></tbody>
        </table>
        <p style={{ fontSize: 12.5 }}>Les parties reconnaissent que les quantités ci-dessus ont été exécutées conformément au marché.</p>
        <div className="visas">
          <Visa titre={`Pour ${e.raison_sociale ?? "D General Solutions"}`} url={sig(p.initie_par)} nom={auteur?.nom} date={dateFr(p.date_pv)} />
          <Cachet url={cachet} e={e} />
          <div className="visa"><div className="visa-titre">{qui} (lu et approuvé, signature et cachet)</div><div className="visa-vide" style={{ height: 70 }}></div><div className="visa-nom">{p.tiers}</div></div>
        </div>
        <Pied e={e} />
      </article>
    </>
  );
}
