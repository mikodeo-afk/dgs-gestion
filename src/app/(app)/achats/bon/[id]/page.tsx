import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import type { Identite } from "@/lib/types";
import TelechargerPdf from "@/components/TelechargerPdf";
import Visa from "@/components/Visa";
import { Cachet } from "@/components/DocumentDgs";
import { cachetDe, signaturesDe } from "@/lib/signatures";

/** Bon de commande imprimable (ou à enregistrer en PDF) pour l'envoyer au fournisseur. */
export default async function BonImprimable({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const supabase = await supabaseServeur();
  // Les droits de lecture (RLS) décident : on n'imprime que les bons que l'on voit.
  const { data: b } = await supabase.from("bons_commande").select("*, chantier:chantiers(code,nom,lieu)").eq("id", id).maybeSingle();
  if (!b) notFound();
  const [{ data: ident }, { data: lg }, { data: fou }, { data: noms }, { data: das }, sig] = await Promise.all([
    supabase.from("pays").select("*").eq("code", b.pays).maybeSingle(),
    supabase.from("lignes_bon_commande").select("ordre,designation,unite,quantite,prix_unitaire_ht,montant_ht").eq("bon_id", id).order("ordre"),
    supabase.from("tiers").select("nom,ifu,rccm,adresse,telephone,email,contact").in("type", ["fournisseur", "prestataire"]).ilike("nom", b.fournisseur.trim()).limit(1),
    supabase.from("profils").select("id,nom").in("id", [b.initie_par, b.valide_par].filter(Boolean)),
    supabase.from("demandes_achat").select("numero").or(`bon_commande_id.eq.${id}${b.demande_id ? `,id.eq.${b.demande_id}` : ""}`).order("numero"),
    signaturesDe([b.initie_par, b.valide_par]),
  ]);
  const e = (ident ?? {}) as Partial<Identite>;
  const cachet = await cachetDe(e.cachet_chemin);
  const f = (fou ?? [])[0] as { nom: string; ifu: string | null; rccm: string | null; adresse: string | null; telephone: string | null; email: string | null; contact: string | null } | undefined;
  const nom = new Map((noms ?? []).map((p) => [p.id, p.nom]));
  const lignes = (lg ?? []) as { ordre: number; designation: string; unite: string | null; quantite: number; prix_unitaire_ht: number; montant_ht: number }[];
  const tva = Number(b.taux_tva), aib = Number(b.taux_aib ?? 0);
  const valide = b.statut === "Validé";
  const ch = b.chantier as { code: string; nom: string; lieu: string | null } | null;
  const demandes = (das ?? []).map((d) => d.numero).filter((n, i, t) => t.indexOf(n) === i);

  return (
    <>
      <div className="head noprint">
        <div>
          <h1>Bon de commande {b.numero}</h1>
          <p className="sub"><Link href="/achats">← Retour aux achats</Link></p>
          {!valide && <p className="erreur">Ce bon n&apos;est pas validé ({b.statut}) : il ne doit pas être envoyé au fournisseur.</p>}
        </div>
        {valide && <TelechargerPdf nomFichier={`Bon de commande ${b.numero} - ${b.fournisseur}`} />}
      </div>
      <article className="facture">
        {!valide && <div className="annulee">{b.statut === "Rejeté" ? "REJETÉ" : "NON VALIDÉ"}</div>}
        <div className="ent">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-dgs-fond.png" alt="DGS" />
          <div className="id">
            <b>{e.raison_sociale ?? "D General Solutions"}</b><br />
            {e.adresse && <>{e.adresse}<br /></>}
            {e.rccm && <>RCCM : {e.rccm}<br /></>}
            {e.ifu && <>IFU : {e.ifu}<br /></>}
            {e.telephone && <>Tél. : {e.telephone}<br /></>}
            {e.email && <>{e.email}</>}
          </div>
        </div>

        <h2>Bon de commande n° {b.numero}</h2>
        <div className="bloc">
          <div><b>Fournisseur</b><br />{f?.nom ?? b.fournisseur}{f?.adresse && <><br />{f.adresse}</>}{f?.ifu && <><br />IFU : {f.ifu}</>}{f?.rccm && <><br />RCCM : {f.rccm}</>}{f?.telephone && <><br />Tél. : {f.telephone}</>}{f?.contact && <><br />À l&apos;attention de {f.contact}</>}</div>
          <div><b>Imputation</b><br />{ch ? <>{ch.code} · {ch.nom}{ch.lieu && <><br />{ch.lieu}</>}</> : "Frais généraux"}</div>
          <div><b>Date</b> : {dateFr((b.valide_le ?? b.cree_le).slice(0, 10))}{b.livraison_le && <><br /><b>Livraison prévue</b> : {dateFr(b.livraison_le)}</>}{demandes.length > 0 && <><br /><b>Demande(s)</b> : {demandes.join(", ")}</>}</div>
        </div>

        <p style={{ fontSize: 13 }}><b>Objet :</b> {b.objet}</p>
        <table>
          <thead><tr><th>#</th><th>Désignation</th><th>Unité</th><th className="num">Quantité</th><th className="num">PU HT</th><th className="num">Montant HT (FCFA)</th></tr></thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={l.ordre}>
                <td>{i + 1}</td><td>{l.designation}</td><td>{l.unite ?? ""}</td>
                <td className="num">{Number(l.quantite).toLocaleString("fr-FR", { maximumFractionDigits: 3 })}</td>
                <td className="num">{fcfa(l.prix_unitaire_ht)}</td><td className="num">{fcfa(l.montant_ht)}</td>
              </tr>
            ))}
            {!lignes.length && <tr><td></td><td colSpan={4}>{b.objet}</td><td className="num">{fcfa(b.montant_ht)}</td></tr>}
          </tbody>
        </table>

        <table className="tot" style={{ maxWidth: 380, marginLeft: "auto" }}>
          <tbody>
            <tr><td>Total HT</td><td className="num">{fcfa(b.montant_ht)}</td></tr>
            <tr><td>{tva ? `TVA ${tva} %` : "TVA (non applicable)"}</td><td className="num">{fcfa(b.montant_tva)}</td></tr>
            <tr><td><b>Total TTC</b></td><td className="num"><b>{fcfa(b.montant_ttc)}</b></td></tr>
            {aib > 0 && <tr><td>AIB {aib} % (retenu à la source)</td><td className="num">− {fcfa(b.montant_aib)}</td></tr>}
            <tr className="net"><td>Net à payer (FCFA)</td><td className="num">{fcfa(aib > 0 ? b.net_a_payer : b.montant_ttc)}</td></tr>
          </tbody>
        </table>

        <p style={{ fontSize: 12.5 }}>Merci de rappeler le n° {b.numero} sur le bon de livraison et sur la facture.</p>

        <div className="visas">
          <Visa titre="Établi par" url={sig(b.initie_par)} nom={nom.get(b.initie_par)} date={dateFr(b.cree_le.slice(0, 10))} />
          {b.valide_par && <Visa titre="Validé par" url={sig(b.valide_par)} nom={nom.get(b.valide_par)} date={b.valide_le ? dateFr(b.valide_le.slice(0, 10)) : null} />}
          <Cachet url={cachet} e={e} />
        </div>

        <div className="pied">
          {e.raison_sociale ?? "D General Solutions"}{e.rccm ? ` · RCCM ${e.rccm}` : ""}{e.ifu ? ` · IFU ${e.ifu}` : ""}{e.adresse ? ` · ${e.adresse}` : ""}
        </div>
      </article>
    </>
  );
}
