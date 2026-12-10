import { notFound } from "next/navigation";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import type { Identite } from "@/lib/types";
import Visa from "@/components/Visa";
import { cachetDe, signaturesDe } from "@/lib/signatures";
import { BarreDocument, Cachet, EnTete, Pied } from "@/components/DocumentDgs";

/** Bon de dépense validé (ou payé), à imprimer ou à partager. Les droits de lecture (RLS) décident de l'accès. */
export default async function BonDepense({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const supabase = await supabaseServeur();
  const { data: d } = await supabase.from("depenses").select("*, chantier:chantiers(code,nom)").eq("id", id).maybeSingle();
  if (!d) notFound();
  const [{ data: ident }, { data: noms }, sig] = await Promise.all([
    supabase.from("pays").select("*").eq("code", d.pays).maybeSingle(),
    supabase.from("profils").select("id,nom").in("id", [d.demandeur_id, d.valideur_id, d.payeur_id].filter(Boolean)),
    signaturesDe([d.demandeur_id, d.valideur_id, d.payeur_id]),
  ]);
  const e = (ident ?? {}) as Partial<Identite>;
  const cachet = await cachetDe(e.cachet_chemin);
  const nom = new Map((noms ?? []).map((p) => [p.id, p.nom]));
  const pret = d.statut === "Validée" || d.statut === "Payée";
  const ch = d.chantier as { code: string; nom: string } | null;

  return (
    <>
      <BarreDocument titre="Bon de dépense" retour="/depenses" libelleRetour="Retour aux dépenses" pret={pret}
        nomFichier={`Bon de depense ${dateFr(d.date_depense).replace(/\//g, "-")} - ${d.objet}`.slice(0, 90)} avertissement={`Cette dépense n'est pas validée (${d.statut}).`} />
      <article className="facture">
        {!pret && <div className="annulee">{d.statut === "Rejetée" ? "REJETÉE" : "NON VALIDÉE"}</div>}
        {d.statut === "Payée" && <div className="annulee" style={{ color: "#1a7f37", borderColor: "#1a7f37" }}>PAYÉE</div>}
        <EnTete e={e} />
        <h2>Bon de dépense</h2>
        <div className="bloc">
          <div><b>Bénéficiaire / demandeur</b><br />{nom.get(d.demandeur_id) ?? "—"}</div>
          <div><b>Imputation</b><br />{ch ? `${ch.code} · ${ch.nom}` : "Frais généraux"}</div>
          <div><b>Date</b> : {dateFr(d.date_depense)}</div>
        </div>
        <p style={{ fontSize: 13 }}><b>Objet :</b> {d.objet}</p>
        <table className="tot" style={{ maxWidth: 380, marginLeft: "auto" }}>
          <tbody><tr className="net"><td>Montant (FCFA)</td><td className="num">{fcfa(d.montant)}</td></tr></tbody>
        </table>
        <div className="visas">
          <Visa titre="Demandée par" url={sig(d.demandeur_id)} nom={nom.get(d.demandeur_id)} date={dateFr(d.cree_le.slice(0, 10))} />
          {d.valideur_id && <Visa titre="Validée par" url={sig(d.valideur_id)} nom={nom.get(d.valideur_id)} date={d.valide_le ? dateFr(d.valide_le.slice(0, 10)) : null} />}
          {d.payeur_id && <Visa titre="Payée par" url={sig(d.payeur_id)} nom={nom.get(d.payeur_id)} date={d.paye_le ? dateFr(d.paye_le.slice(0, 10)) : null} />}
          <Cachet url={cachet} e={e} />
        </div>
        <Pied e={e} />
      </article>
    </>
  );
}
