"use server";
import { revalidatePath } from "next/cache";
import { exigerDroit, exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { journaliser } from "@/lib/journal";
import { fcfa } from "@/lib/format";
import { tauxDuPays } from "@/lib/parametres";

type Etat = { ok?: string; erreur?: string } | null;
const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function creerBonCommande(_: Etat, f: FormData): Promise<Etat> {
  await exigerDroit("bc.initier");
  let lignes: { designation: string; quantite: number; prix_unitaire_ht: number }[];
  try { lignes = JSON.parse(txt(f, "lignes") || "[]"); } catch { return { erreur: "Les lignes d'articles sont illisibles." }; }
  if (!Array.isArray(lignes) || !lignes.length) return { erreur: "Ajoutez au moins une ligne d'article." };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("creer_bon_commande", {
    p_fournisseur: txt(f, "fournisseur"), p_objet: txt(f, "objet") || null, p_imputation: txt(f, "imputation") || null,
    p_lignes: lignes, p_taux_tva: txt(f, "taux_tva") === "0" ? 0 : (await tauxDuPays()).tva,
    p_livraison: txt(f, "livraison_le") || null, p_demande: txt(f, "demande_id") || null,
  });
  if (error) return { erreur: error.message };
  const ht = lignes.reduce((a, l) => a + Math.round(Number(l.quantite) * Number(l.prix_unitaire_ht)), 0);
  const dem = txt(f, "demande_numero");
  await journaliser(`a initié le bon de commande ${data} (${lignes.length} ligne(s), ${fcfa(ht)} FCFA HT) chez ${txt(f, "fournisseur")}${dem ? ` pour la demande ${dem}` : ""}`);
  revalidatePath("/achats");
  return { ok: `Bon de commande ${data} soumis au RAF et au DO pour validation.` };
}

export async function rejeterDemande(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  if (!s.peut("bc.initier") && !s.peut("bc.valider")) return { erreur: "Vous n'avez pas le droit de traiter les demandes d'achat." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("rejeter_demande_achat", { p_id: txt(f, "id"), p_motif: txt(f, "motif") });
  if (error) return { erreur: error.message };
  await journaliser(`a rejeté la demande d'achat ${txt(f, "numero")} : ${txt(f, "motif")}`);
  revalidatePath("/achats");
  return { ok: "Demande rejetée." };
}

export async function deciderBonCommande(_: Etat, f: FormData): Promise<Etat> {
  await exigerDroit("bc.valider");
  const supabase = await supabaseServeur();
  const accepte = txt(f, "accepte") === "1";
  const { error } = await supabase.rpc("decider_bon_commande", { p_id: txt(f, "id"), p_accepte: accepte, p_motif: txt(f, "motif") || null });
  if (error) return { erreur: error.message };
  await journaliser(`a ${accepte ? "validé" : "rejeté"} le bon de commande ${txt(f, "numero")}`);
  revalidatePath("/achats");
  return { ok: accepte ? "Bon de commande validé." : "Bon de commande rejeté : l'initiateur est prévenu." };
}
