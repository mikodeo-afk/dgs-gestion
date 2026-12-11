import { redirect } from "next/navigation";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import FormParametre from "./FormParametre";
import FormIdentite from "./FormIdentite";
import FormCachet from "./FormCachet";
import { cachetDe } from "@/lib/signatures";
import FormBureau from "./FormBureau";
import type { Identite } from "@/lib/types";

const ORDRE = ["tva", "aib", "seuil_validation", "inps_salarie", "jours_ouvres_mois", "precision_gps_max",
  "vps", "cnss_patronal", "cnss_risque_pro", "cnss_mensuelle", "is_taux", "is_minimum", "is_annee_precedente", "patente_annuelle"];
const NOM: Record<string, string> = {
  tva: "TVA", aib: "AIB par défaut", seuil_validation: "Seuil de validation",
  inps_salarie: "Retenue sociale salariale", jours_ouvres_mois: "Jours ouvrés par mois",
  precision_gps_max: "Précision GPS du pointage",
  vps: "VPS (versement patronal)", cnss_patronal: "CNSS employeur", cnss_risque_pro: "CNSS risques professionnels",
  cnss_mensuelle: "CNSS chaque mois", is_taux: "Impôt sur les sociétés", is_minimum: "Minimum d'IS",
  is_annee_precedente: "IS de l'année précédente", patente_annuelle: "Patente de l'année",
};
const unite = (cle: string) =>
  ["seuil_validation", "is_annee_precedente", "patente_annuelle"].includes(cle) ? "FCFA"
  : cle === "jours_ouvres_mois" ? "jours" : cle === "precision_gps_max" ? "m" : cle === "cnss_mensuelle" ? "(1 = oui, 0 = trimestre)" : "%";

export default async function Parametres() {
  const s = await exigerSession();
  if (!s.peut("param.gerer")) redirect("/");
  const supabase = await supabaseServeur();
  const [{ data }, { data: profils }, { data: ident }] = await Promise.all([
    supabase.from("parametres").select("*"),
    supabase.from("profils").select("id,nom"),
    supabase.from("pays").select("*").eq("code", s.pays.code).maybeSingle(),
  ]);
  const noms = new Map((profils ?? []).map((p) => [p.id, p.nom]));
  const cachet = await cachetDe((ident as Identite | null)?.cachet_chemin);
  const liste = (data ?? []).sort((a, b) => (ORDRE.indexOf(a.cle) + 99) % 99 - (ORDRE.indexOf(b.cle) + 99) % 99);

  return (
    <>
      <div className="head">
        <div>
          <h1>Paramètres · {s.pays.nom}</h1>
          <p className="sub">Ces réglages ne concernent que {s.pays.nom}. Chaque pays a les siens. Une modification s&apos;applique aux nouvelles pièces : les factures déjà émises gardent leurs taux.</p>
        </div>
      </div>
      <section className="panel">
        <h2>Identité légale de DGS {s.pays.nom}</h2>
        <p className="note">Ces mentions figurent en en-tête de chaque facture de {s.pays.nom}.</p>
        {ident && <FormIdentite id={ident as Identite} />}
      </section>
      <section className="panel">
        <h2>Cachet de DGS {s.pays.nom}</h2>
        <p className="note">Apposé sur chaque document PDF (bons de commande, factures, PV, proformas, bons à payer, bons de dépense), après les signatures de celui qui a initié et de celui qui a validé. Le fond blanc de la photo est retiré automatiquement.</p>
        <FormCachet pays={s.pays.code} actuel={cachet} />
      </section>
      <section className="panel">
        <h2>Bureau DGS {s.pays.nom} · zone de pointage</h2>
        <p className="note">
          Tout le personnel pointe au bureau par défaut. Une personne affectée à un chantier (chef de projet du chantier ou tâche en cours)
          pointe sur ce chantier, dans le rayon fixé sur sa fiche. Pour enregistrer le bureau, ouvrez cette page sur votre téléphone
          au bureau et touchez « Utiliser ma position actuelle ».
        </p>
        {ident && <FormBureau lat={(ident as { bureau_latitude: number | null }).bureau_latitude} lon={(ident as { bureau_longitude: number | null }).bureau_longitude} rayon={(ident as { bureau_rayon?: number }).bureau_rayon ?? 200} />}
      </section>
      <section className="panel">
        <h2>Taux et seuils</h2>
        <div className="tbl">
          <table>
            <thead><tr><th>Paramètre</th><th className="num">Valeur actuelle</th><th>Modifier</th><th>Dernière modification</th></tr></thead>
            <tbody>
              {liste.map((p) => (
                <tr key={p.cle}>
                  <td><b>{NOM[p.cle] ?? p.cle}</b><br /><span className="note">{p.libelle}</span></td>
                  <td className="num">{unite(p.cle) === "FCFA" ? fcfa(p.valeur) : Number(p.valeur)} {unite(p.cle)}</td>
                  <td><FormParametre cle={p.cle} valeur={Number(p.valeur)} unite={unite(p.cle)} /></td>
                  <td className="note">{p.modifie_le ? `${dateFr(p.modifie_le)} par ${noms.get(p.modifie_par) ?? "—"}` : "Valeur d'origine"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">
          AIB : acompte sur impôt assis sur les bénéfices, calculé sur le montant HT. Sur nos factures, c&apos;est le client qui le retient ;
          sur les factures fournisseurs, c&apos;est DGS. Le taux par défaut est proposé sur chaque facture et peut y être changé
          (non applicable, 1 %, 3 % ou 5 %). Mettez 0 si l&apos;AIB ne s&apos;applique pas dans ce pays.
        </p>
      </section>
    </>
  );
}
