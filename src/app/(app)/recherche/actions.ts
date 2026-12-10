"use server";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { FONCTIONS, type Fonction } from "@/lib/fonctions";
import { ORDRE_POSTES, POSTES, type Poste } from "@/lib/types";

export type FonctionTrouvee = Fonction & {
  autorise: boolean;
  /** Postes qui peuvent l'utiliser (droits standards), quand l'employé n'est pas autorisé. */
  habilites: string[];
};

/** Tout le catalogue, avec pour chaque fonction : l'employé connecté peut-il l'utiliser ? sinon, quel poste le peut ? */
export async function catalogueRecherche(): Promise<FonctionTrouvee[]> {
  const s = await exigerSession();
  const { data } = await (await supabaseServeur()).from("permissions_poste").select("poste,cle");
  const parCle = new Map<string, Set<Poste>>();
  for (const r of (data ?? []) as { poste: Poste; cle: string }[]) {
    if (!parCle.has(r.cle)) parCle.set(r.cle, new Set());
    parCle.get(r.cle)!.add(r.poste);
  }
  const vendeur = s.profil.poste === "vendeur";

  return FONCTIONS.filter((f) => !f.groupe_pays || s.groupe).map((f) => {
    let postes: Poste[];
    if (f.postes) postes = f.postes;
    else if (f.droits) postes = ORDRE_POSTES.filter((p) => f.droits!.some((d) => parCle.get(d)?.has(p)));
    else postes = ORDRE_POSTES.filter((p) => p !== "vendeur");
    if (f.vendeur && !postes.includes("vendeur") && !f.droits) postes = [...postes, "vendeur"];

    let autorise: boolean;
    if (f.postes) autorise = f.postes.includes(s.profil.poste);
    else if (f.droits) autorise = f.droits.some((d) => s.peut(d));
    else autorise = !vendeur || Boolean(f.vendeur);
    if (vendeur && !f.vendeur) autorise = false;

    const habilites = autorise ? [] : f.droits || f.postes
      ? postes.map((p) => POSTES[p].nom)
      : ["Tout le personnel, sauf les vendeurs terrain"];
    return { ...f, autorise, habilites };
  });
}
