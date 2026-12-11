import "server-only";
import { supabaseServeur } from "./supabase/server";

/**
 * Liens temporaires (1 heure) vers les signatures des personnes indiquées.
 * Renvoie une fonction : id du compte → adresse de l'image (ou null s'il n'a pas de signature).
 */
export async function signaturesDe(ids: (string | null | undefined)[]) {
  const uniques = [...new Set(ids.filter((x): x is string => !!x))];
  const m = new Map<string, string>();
  if (uniques.length) {
    const supabase = await supabaseServeur();
    const { data: profils } = await supabase.from("profils").select("id,signature_chemin").in("id", uniques).not("signature_chemin", "is", null);
    const chemins = (profils ?? []).map((p) => p.signature_chemin as string);
    if (chemins.length) {
      const { data: liens } = await supabase.storage.from("signatures").createSignedUrls(chemins, 3600);
      const parChemin = new Map((liens ?? []).filter((l) => l.signedUrl).map((l) => [l.path, l.signedUrl]));
      for (const p of profils ?? []) {
        const url = parChemin.get(p.signature_chemin as string);
        if (url) m.set(p.id, url);
      }
    }
  }
  return (id: string | null | undefined) => (id ? m.get(id) ?? null : null);
}

/** Lien temporaire vers l'image du cachet de la filiale (null s'il n'est pas chargé). */
export async function cachetDe(chemin: string | null | undefined) {
  if (!chemin) return null;
  const supabase = await supabaseServeur();
  const { data } = await supabase.storage.from("cachets").createSignedUrl(chemin, 3600);
  return data?.signedUrl ?? null;
}
