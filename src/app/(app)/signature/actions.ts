"use server";
import { revalidatePath } from "next/cache";
import { exigerSession } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/server";
import { journaliser } from "@/lib/journal";

/** Enregistre la signature que la personne connectée vient de déposer dans son dossier. */
export async function enregistrerSignature(chemin: string) {
  const s = await exigerSession();
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_ma_signature", { p_chemin: chemin });
  if (error) return { erreur: "La signature n'a pas été enregistrée : " + error.message };
  await journaliser(s.profil.signature_chemin ? "a remplacé sa signature" : "a enregistré sa signature");
  revalidatePath("/", "layout");
  return { ok: "Signature enregistrée." };
}
