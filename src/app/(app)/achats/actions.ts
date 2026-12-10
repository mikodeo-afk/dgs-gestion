"use server";
import { revalidatePath } from "next/cache";
import { exigerDroit } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { journaliser } from "@/lib/journal";
import { fcfa } from "@/lib/format";
import { tauxDuPays } from "@/lib/parametres";

type Etat = { ok?: string; erreur?: string } | null;
const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function lireLignes(f: FormData) {
  try {
    const l = JSON.parse(txt(f, "lignes") || "[]");
    return Array.isArray(l) && l.length ? (l as Record<string, unknown>[]) : null;
  } catch { return null; }
}

export async function creerDemandeAchat(_: Etat, f: FormData): Promise<Etat> {
  await exigerDroit("da.demander");
  const lignes = lireLignes(f);
  if (!lignes) return { erreur: "Ajoutez au moins une ligne d'article." };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("creer_demande_achat", {
    p_objet: txt(f, "objet") || null, p_imputation: txt(f, "imputation") || null, p_lignes: lignes,
    p_details: txt(f, "details") || null, p_besoin_le: txt(f, "besoin_le") || null, p_fournisseur: txt(f, "fournisseur") || null,
  });
  if (error) return { erreur: error.message };
  await journaliser(`a initié la demande d'achat ${data} (${lignes.length} ligne(s))`);
  revalidatePath("/achats");
  return { ok: `Demande ${data} soumise au RAF et au DO.` };
}

/** Bon de commande direct, créé par le DG, le DO, le RAF ou le RT et validé par le RAF ou le DO (pas son créateur). */
export async function creerBonCommande(_: Etat, f: FormData): Promise<Etat> {
  await exigerDroit("bc.initier");
  const lignes = lireLignes(f);
  if (!lignes) return { erreur: "Ajoutez au moins une ligne d'article." };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("creer_bon_commande", {
    p_fournisseur: txt(f, "fournisseur"), p_objet: txt(f, "objet") || null, p_imputation: txt(f, "imputation") || null, p_lignes: lignes,
    p_taux_tva: txt(f, "taux_tva") === "0" ? 0 : (await tauxDuPays()).tva, p_livraison: txt(f, "livraison_le") || null,
  });
  if (error) return { erreur: error.message };
  const ht = lignes.reduce((a, l) => a + Math.round(Number(l.quantite) * Number(l.prix_unitaire_ht)), 0);
  await journaliser(`a créé directement le bon de commande ${data} (${fcfa(ht)} FCFA HT, ${txt(f, "fournisseur")})`);
  revalidatePath("/achats");
  return { ok: `Bon de commande ${data} créé : il attend la validation du RAF ou du DO.` };
}

export async function commanderDemandes(_: Etat, f: FormData): Promise<Etat> {
  await exigerDroit("bc.valider");
  const demandes = f.getAll("demandes").map(String).filter(Boolean);
  if (!demandes.length) return { erreur: "Cochez au moins une demande d'achat." };
  const lignes = lireLignes(f);
  if (!lignes) return { erreur: "Le bon de commande doit avoir au moins une ligne." };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("commander_demandes", {
    p_demandes: demandes, p_fournisseur: txt(f, "fournisseur"), p_lignes: lignes,
    p_taux_tva: txt(f, "taux_tva") === "0" ? 0 : (await tauxDuPays()).tva,
    p_livraison: txt(f, "livraison_le") || null, p_objet: txt(f, "objet") || null,
  });
  if (error) return { erreur: error.message };
  const ht = lignes.reduce((a, l) => a + Math.round(Number(l.quantite) * Number(l.prix_unitaire_ht)), 0);
  await journaliser(`a validé en bon de commande ${data} (${fcfa(ht)} FCFA HT, ${txt(f, "fournisseur")}) les demandes ${txt(f, "numeros")}`);
  revalidatePath("/achats");
  return { ok: `Bon de commande ${data} validé pour ${demandes.length} demande(s). Les demandeurs sont prévenus.` };
}

export async function rejeterDemande(_: Etat, f: FormData): Promise<Etat> {
  await exigerDroit("bc.valider");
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
