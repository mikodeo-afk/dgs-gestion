import { notFound, redirect } from "next/navigation";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import type { Identite } from "@/lib/types";
import Visa from "@/components/Visa";
import { cachetDe, signaturesDe } from "@/lib/signatures";
import { BarreDocument, Cachet, EnTete, Pied } from "@/components/DocumentDgs";

/** Bon à payer d'une facture fournisseur validée (ou payée). */
export default async function BonAPayer({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession();
  if (!(s.peut("fin.voir") || s.peut("ff.enregistrer") || s.peut("dep.payer"))) redirect("/");
  const { id } = await params;
  const supabase = await supabaseServeur();
  const { data: f } = await supabase.from("factures_fournisseurs")
    .select("*, chantier:chantiers(code,nom), pv:pv_execution(numero), bc:bons_commande(numero)").eq("id", id).maybeSingle();
  if (!f) notFound();
  const [{ data: ident }, { data: t }, { data: noms }, sig] = await Promise.all([
    supabase.from("pays").select("*").eq("code", f.pays).maybeSingle(),
    f.tiers_id ? supabase.from("tiers").select("nom,ifu,rccm,adresse,telephone").eq("id", f.tiers_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("profils").select("id,nom").in("id", [f.saisie_par, f.valideur_id].filter(Boolean)),
    signaturesDe([f.saisie_par, f.valideur_id]),
  ]);
  const e = (ident ?? {}) as Partial<Identite>;
  const cachet = await cachetDe(e.cachet_chemin);
  const tiers = t as { nom: string; ifu: string | null; rccm: string | null; adresse: string | null; telephone: string | null } | null;
  const nom = new Map((noms ?? []).map((p) => [p.id, p.nom]));
  const pret = f.statut === "Validée" || f.statut === "Payée";
  const tva = Number(f.taux_tva), aib = Number(f.taux_aib);
  const ch = f.chantier as { code: string; nom: string } | null;

  return (
    <>
      <BarreDocument titre={`Bon à payer · facture ${f.numero}`} retour="/finances?onglet=fournisseurs" libelleRetour="Retour aux factures fournisseurs" pret={pret}
        nomFichier={`Bon a payer ${f.fournisseur} ${f.numero}`} avertissement={`Cette facture n'a pas reçu de bon à payer (${f.statut}).`} />
      <article className="facture">
        {!pret && <div className="annulee">{f.statut === "Annulée" ? "ANNULÉE" : f.statut === "Rejetée" ? "REJETÉE" : "NON VALIDÉE"}</div>}
        {f.statut === "Payée" && <div className="annulee" style={{ color: "#1a7f37", borderColor: "#1a7f37" }}>PAYÉE</div>}
        <EnTete e={e} />
        <h2>Bon à payer</h2>
        <div className="bloc">
          <div><b>Fournisseur</b><br />{tiers?.nom ?? f.fournisseur}{tiers?.adresse && <><br />{tiers.adresse}</>}{tiers?.ifu && <><br />IFU : {tiers.ifu}</>}{tiers?.rccm && <><br />RCCM : {tiers.rccm}</>}</div>
          <div><b>Facture n°</b> {f.numero}<br />reçue le {dateFr(f.date_reception)}{f.echeance && <><br />échéance {dateFr(f.echeance)}</>}</div>
          <div><b>Imputation</b><br />{ch ? `${ch.code} · ${ch.nom}` : "Frais généraux"}{(f.bc?.numero || f.pv?.numero) && <><br />{[f.bc?.numero && `BC ${f.bc.numero}`, f.pv?.numero && `PV ${f.pv.numero}`].filter(Boolean).join(" · ")}</>}</div>
        </div>
        <p style={{ fontSize: 13 }}><b>Objet :</b> {f.objet}</p>
        <table className="tot" style={{ maxWidth: 420, marginLeft: "auto" }}>
          <tbody>
            <tr><td>Montant HT</td><td className="num">{fcfa(f.montant_ht)}</td></tr>
            <tr><td>{tva ? `TVA ${tva} %` : "TVA (exonérée)"}</td><td className="num">{fcfa(f.montant_tva)}</td></tr>
            <tr><td>Montant TTC</td><td className="num">{fcfa(f.montant_ttc)}</td></tr>
            {aib > 0 && <tr><td>AIB {aib} % retenu par DGS</td><td className="num">− {fcfa(f.montant_aib)}</td></tr>}
            <tr className="net"><td>Net à payer (FCFA)</td><td className="num">{fcfa(f.net_a_payer)}</td></tr>
          </tbody>
        </table>
        {f.statut === "Payée" && f.paye_le && <p style={{ fontSize: 12.5 }}>Payée le {dateFr(f.paye_le.slice(0, 10))}.</p>}
        <div className="visas">
          <Visa titre="Facture enregistrée par" url={sig(f.saisie_par)} nom={nom.get(f.saisie_par)} date={dateFr(f.cree_le.slice(0, 10))} />
          {f.valideur_id && <Visa titre="Bon à payer donné par" url={sig(f.valideur_id)} nom={nom.get(f.valideur_id)} date={f.valide_le ? dateFr(f.valide_le.slice(0, 10)) : null} />}
          <Cachet url={cachet} e={e} />
        </div>
        <Pied e={e} />
      </article>
    </>
  );
}
