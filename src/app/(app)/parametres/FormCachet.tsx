"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavigateur } from "@/lib/supabase/navigateur";
import { definirCachet } from "./actions";

/** Rend transparent le fond blanc ou très clair d'une photo de cachet, en gardant ses couleurs. */
async function preparer(fichier: File): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((ok, ko) => {
    const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(fichier);
  });
  const echelle = Math.min(1, 800 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * echelle); c.height = Math.round(img.height * echelle);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const [r, g, b] = [d.data[i], d.data[i + 1], d.data[i + 2]];
    const clair = Math.min(r, g, b);
    if (clair > 225) d.data[i + 3] = 0; // fond blanc
    else if (clair > 190) d.data[i + 3] = Math.round(((225 - clair) / 35) * d.data[i + 3]); // bord adouci
  }
  ctx.putImageData(d, 0, 0);
  return await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("image"))), "image/png"));
}

export default function FormCachet({ pays, actuel }: { pays: string; actuel: string | null }) {
  const router = useRouter();
  const [fichier, setFichier] = useState<File | null>(null);
  const [apercu, setApercu] = useState<string | null>(null);
  const [etat, setEtat] = useState<{ ok?: string; erreur?: string; envoi?: boolean }>({});

  const choisir = async (f: File | undefined) => {
    setEtat({});
    if (!f) return;
    try {
      const blob = await preparer(f);
      setFichier(new File([blob], "cachet.png", { type: "image/png" }));
      setApercu(URL.createObjectURL(blob));
    } catch { setEtat({ erreur: "L'image n'a pas pu être lue." }); }
  };

  const enregistrer = async () => {
    if (!fichier) return;
    setEtat({ envoi: true });
    const chemin = `${pays}/cachet-${Date.now()}.png`;
    const { error } = await supabaseNavigateur().storage.from("cachets").upload(chemin, fichier, { contentType: "image/png" });
    if (error) { setEtat({ erreur: "Le cachet n'a pas pu être envoyé : " + error.message }); return; }
    const r = await definirCachet(chemin);
    if (r.erreur) { setEtat({ erreur: r.erreur }); return; }
    setEtat({ ok: r.ok }); setFichier(null); setApercu(null);
    router.refresh();
  };

  return (
    <div className="inline">
      <div style={{ gridColumn: "1/-1", display: "flex", gap: 24, alignItems: "center", flexWrap: "wrap" }}>
        <div className="visa"><div className="visa-titre">Cachet actuel</div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {actuel ? <img src={actuel} alt="Cachet actuel" style={{ height: 100, maxWidth: 180 }} /> : <div className="visa-vide">Aucun cachet</div>}
        </div>
        {apercu && <div className="visa"><div className="visa-titre">Nouveau cachet</div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={apercu} alt="Aperçu du nouveau cachet" style={{ height: 100, maxWidth: 180 }} />
        </div>}
      </div>
      <label>Photo ou scan du cachet (sur fond blanc)
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => choisir(e.target.files?.[0])} />
      </label>
      <button className="btn pri" type="button" disabled={!fichier || etat.envoi} onClick={enregistrer}>{etat.envoi ? "Envoi…" : "Enregistrer le cachet"}</button>
      {etat.erreur && <p className="erreur" style={{ gridColumn: "1/-1" }}>{etat.erreur}</p>}
      {etat.ok && <p className="succes" style={{ gridColumn: "1/-1" }}>{etat.ok}</p>}
    </div>
  );
}
