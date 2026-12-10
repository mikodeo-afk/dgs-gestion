import { notFound, redirect } from "next/navigation";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import type { Identite } from "@/lib/types";
import Visa from "@/components/Visa";
import { cachetDe, signaturesDe } from "@/lib/signatures";
import { BarreDocument, Cachet, EnTete, Pied } from "@/components/DocumentDgs";

/** Proforma visée par le DG et le DO, à envoyer au client. */
export default async function ProformaImprimable({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession();
  if (!(s.peut("pf.initier") || s.peut("pf.valider") || s.peut("fc.emettre") || (s.global && s.peut("fin.voir")))) redirect("/");
  const { id } = await params;
  const supabase = await supabaseServeur();
  const { data: f } = await supabase.from("proformas").select("*").eq("id", id).maybeSingle();
  if (!f) notFound();
  const [{ data: ident }, { data: noms }, sig] = await Promise.all([
    supabase.from("pays").select("*").eq("code", f.pays).maybeSingle(),
    supabase.from("profils").select("id,nom").in("id", [f.initie_par, f.visa_dg_par, f.visa_do_par].filter(Boolean)),
    signaturesDe([f.initie_par, f.visa_dg_par, f.visa_do_par]),
  ]);
  const e = (ident ?? {}) as Partial<Identite>;
  const cachet = await cachetDe(e.cachet_chemin);
  const nom = new Map((noms ?? []).map((p) => [p.id, p.nom]));
  const visee = ["Validée", "Gagnée", "Perdue"].includes(f.statut);
  const tva = Number(f.taux_tva);

  return (
    <>
      <BarreDocument titre={`Proforma ${f.numero}`} retour="/soumissions" libelleRetour="Retour aux soumissions" pret={visee}
        nomFichier={`Proforma ${f.numero} - ${f.client}`} avertissement={`Cette proforma n'est pas encore visée par le DG et le DO (${f.statut}) : elle ne doit pas être envoyée.`} />
      <article className="facture">
        {!visee && <div className="annulee">{f.statut === "Rejetée" ? "REJETÉE" : "NON VISÉE"}</div>}
        <EnTete e={e} />
        <h2>Facture proforma n° {f.numero}</h2>
        <div className="bloc">
          <div><b>Client</b><br />{f.client}</div>
          <div><b>Domaine</b><br />{f.domaine}</div>
          <div><b>Date</b> : {dateFr(f.cree_le.slice(0, 10))}{f.date_limite && <><br /><b>Date limite de dépôt</b> : {dateFr(f.date_limite)}</>}</div>
        </div>
        <p style={{ fontSize: 13 }}><b>Objet :</b> {f.objet}</p>
        {f.details && <p style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{f.details}</p>}
        <table className="tot" style={{ maxWidth: 380, marginLeft: "auto" }}>
          <tbody>
            <tr><td>Total HT</td><td className="num">{fcfa(f.montant_ht)}</td></tr>
            <tr><td>{tva ? `TVA ${tva} %` : "TVA (exonérée)"}</td><td className="num">{fcfa(f.montant_tva)}</td></tr>
            <tr className="net"><td>Total TTC (FCFA)</td><td className="num">{fcfa(f.montant_ttc)}</td></tr>
          </tbody>
        </table>
        <div className="visas">
          <Visa titre="Établie par" url={sig(f.initie_par)} nom={nom.get(f.initie_par)} date={dateFr(f.cree_le.slice(0, 10))} />
          {f.visa_dg_par && <Visa titre="Visa du Directeur général" url={sig(f.visa_dg_par)} nom={nom.get(f.visa_dg_par)} date={f.visa_dg_le ? dateFr(f.visa_dg_le.slice(0, 10)) : null} />}
          {f.visa_do_par && <Visa titre="Visa du Directeur des opérations" url={sig(f.visa_do_par)} nom={nom.get(f.visa_do_par)} date={f.visa_do_le ? dateFr(f.visa_do_le.slice(0, 10)) : null} />}
          <Cachet url={cachet} e={e} />
        </div>
        <Pied e={e} />
      </article>
    </>
  );
}
