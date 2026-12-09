"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavigateur } from "@/lib/supabase/navigateur";
import { enregistrerSignature } from "@/app/(app)/signature/actions";

/**
 * Demande à la personne connectée sa signature : dessinée au doigt ou à la souris,
 * ou importée en photo (signature sur papier blanc). Le fond blanc est rendu transparent
 * et l'image est recadrée, puis déposée dans le stockage privé « signatures ».
 * obligatoire : fenêtre qui ne se ferme qu'une fois la signature enregistrée.
 */
export default function DemandeSignature({ profilId, nom, obligatoire = false, actuelle = null }: {
  profilId: string; nom: string; obligatoire?: boolean; actuelle?: string | null;
}) {
  const [ouvert, setOuvert] = useState(obligatoire);
  if (!ouvert) {
    if (obligatoire) return null;
    return (
      <div className="signature-actuelle">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {actuelle ? <img src={actuelle} alt="Ma signature" /> : <span className="note">Aucune signature enregistrée.</span>}
        <button type="button" className="btn sm" onClick={() => setOuvert(true)}>{actuelle ? "Changer ma signature" : "Enregistrer ma signature"}</button>
      </div>
    );
  }
  return <Fenetre profilId={profilId} nom={nom} obligatoire={obligatoire} fermer={() => setOuvert(false)} />;
}

function Fenetre({ profilId, nom, obligatoire, fermer }: { profilId: string; nom: string; obligatoire: boolean; fermer: () => void }) {
  const router = useRouter();
  const toile = useRef<HTMLCanvasElement>(null);
  const trace = useRef<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<"dessin" | "image">("dessin");
  const [vide, setVide] = useState(true);
  const [apercu, setApercu] = useState<string | null>(null);
  const [image, setImage] = useState<Blob | null>(null);
  const [etat, setEtat] = useState<{ erreur?: string; envoi?: boolean }>({});

  // Toile à la taille réelle de l'écran (net sur téléphone).
  useEffect(() => {
    const c = toile.current;
    if (!c || mode !== "dessin") return;
    const r = c.getBoundingClientRect();
    const d = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * d);
    c.height = Math.round(r.height * d);
    const ctx = c.getContext("2d")!;
    ctx.scale(d, d);
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0b1a5c";
    setVide(true);
  }, [mode]);

  // Empêche la page de défiler pendant que la personne signe ou que la fenêtre est ouverte.
  useEffect(() => {
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = avant; };
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const debut = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    trace.current = point(e);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath();
    ctx.arc(trace.current.x, trace.current.y, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = "#0b1a5c";
    ctx.fill();
    setVide(false);
  };
  const bouge = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!trace.current) return;
    const p = point(e);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(trace.current.x, trace.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    trace.current = p;
  };
  const fin = () => { trace.current = null; };
  const effacer = () => {
    const c = toile.current;
    if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setVide(true);
  };

  const choisirImage = async (f: File | undefined) => {
    setEtat({});
    if (!f) return;
    if (!f.type.startsWith("image/")) { setEtat({ erreur: "Choisissez une image (photo ou capture de votre signature)." }); return; }
    try {
      const img = await charger(f);
      const c = document.createElement("canvas");
      const echelle = Math.min(1, 1200 / img.width);
      c.width = Math.round(img.width * echelle);
      c.height = Math.round(img.height * echelle);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      const propre = await nettoyer(c, true);
      if (!propre) { setEtat({ erreur: "Aucune signature n'a été trouvée sur l'image : prenez la photo sur un papier blanc, bien éclairé." }); return; }
      setImage(propre);
      setApercu(URL.createObjectURL(propre));
    } catch {
      setEtat({ erreur: "L'image n'a pas pu être lue." });
    }
  };

  const enregistrer = async () => {
    setEtat({ envoi: true });
    let blob: Blob | null = null;
    if (mode === "dessin") {
      if (!toile.current || vide) { setEtat({ erreur: "Signez dans le cadre avant d'enregistrer." }); return; }
      blob = await nettoyer(toile.current, false);
    } else blob = image;
    if (!blob) { setEtat({ erreur: mode === "dessin" ? "Signez dans le cadre avant d'enregistrer." : "Choisissez d'abord l'image de votre signature." }); return; }
    const chemin = `${profilId}/signature-${Date.now()}.png`;
    const { error } = await supabaseNavigateur().storage.from("signatures").upload(chemin, blob, { contentType: "image/png" });
    if (error) { setEtat({ erreur: "La signature n'a pas pu être envoyée : " + error.message }); return; }
    const r = await enregistrerSignature(chemin);
    if (r.erreur) { setEtat({ erreur: r.erreur }); return; }
    setEtat({});
    fermer();
    router.refresh();
  };

  return (
    <div className="voile-signature" role="dialog" aria-modal="true" aria-labelledby="titre-signature">
      <div className="fenetre-signature">
        <h2 id="titre-signature">{obligatoire ? "Enregistrez votre signature" : "Ma signature"}</h2>
        <p className="note">
          {obligatoire
            ? <>Bonjour {nom}. Votre signature sera apposée sur les documents que vous émettez, visez ou validez dans DGS Gestion (factures, PV, proformas, dépenses, bons de commande…). Elle est demandée une seule fois ; vous pourrez la changer depuis votre fiche.</>
            : <>Elle remplacera votre signature actuelle sur les prochains documents affichés.</>}
        </p>
        <div className="onglets-signature">
          <button type="button" className={`btn sm${mode === "dessin" ? " pri" : ""}`} onClick={() => { setMode("dessin"); setEtat({}); }}>Signer à l&apos;écran</button>
          <button type="button" className={`btn sm${mode === "image" ? " pri" : ""}`} onClick={() => { setMode("image"); setEtat({}); }}>Importer une photo</button>
        </div>
        {mode === "dessin" ? (
          <>
            <canvas ref={toile} className="toile-signature" onPointerDown={debut} onPointerMove={bouge} onPointerUp={fin} onPointerCancel={fin} onPointerLeave={fin} />
            <div className="statusline">
              <span className="note">Signez dans le cadre avec le doigt, un stylet ou la souris.</span>
              <button type="button" className="btn sm" onClick={effacer} disabled={vide}>Effacer</button>
            </div>
          </>
        ) : (
          <>
            <label className="btn">
              Choisir une photo de ma signature
              <input type="file" accept="image/*" hidden onChange={(e) => choisirImage(e.target.files?.[0])} />
            </label>
            <span className="note">Signez sur une feuille blanche, puis prenez-la en photo de près. Le fond blanc est retiré automatiquement.</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {apercu && <img className="apercu-signature" src={apercu} alt="Aperçu de la signature" />}
          </>
        )}
        {etat.erreur && <p className="neg">{etat.erreur}</p>}
        <div className="statusline" style={{ justifyContent: "flex-end" }}>
          {!obligatoire && <button type="button" className="btn" onClick={fermer}>Annuler</button>}
          <button type="button" className="btn pri" onClick={enregistrer} disabled={etat.envoi}>{etat.envoi ? "Enregistrement…" : "Enregistrer ma signature"}</button>
        </div>
      </div>
    </div>
  );
}

function charger(f: File) {
  return new Promise<HTMLImageElement>((ok, ko) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(img.src); ok(img); };
    img.onerror = ko;
    img.src = URL.createObjectURL(f);
  });
}

/**
 * Rend le fond transparent (photo : tout ce qui est clair ; dessin : déjà transparent),
 * recadre autour de la signature et renvoie un PNG d'au plus 600 px de large.
 */
async function nettoyer(source: HTMLCanvasElement, photo: boolean): Promise<Blob | null> {
  const w = source.width, h = source.height;
  const ctx = source.getContext("2d")!;
  const px = ctx.getImageData(0, 0, w, h);
  const d = px.data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (photo) {
        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (l > 170) { d[i + 3] = 0; continue; }
        // Encre : couleur gardée, plus opaque quand le trait est foncé.
        d[i + 3] = Math.min(255, Math.round((170 - l) * 3));
      }
      if (d[i + 3] > 20) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const marge = 6;
  x0 = Math.max(0, x0 - marge); y0 = Math.max(0, y0 - marge);
  x1 = Math.min(w - 1, x1 + marge); y1 = Math.min(h - 1, y1 + marge);
  const tmp = document.createElement("canvas");
  tmp.width = w; tmp.height = h;
  tmp.getContext("2d")!.putImageData(px, 0, 0);
  const lw = x1 - x0 + 1, lh = y1 - y0 + 1;
  const echelle = Math.min(1, 600 / lw);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(lw * echelle));
  out.height = Math.max(1, Math.round(lh * echelle));
  out.getContext("2d")!.drawImage(tmp, x0, y0, lw, lh, 0, 0, out.width, out.height);
  return new Promise((ok) => out.toBlob((b) => ok(b), "image/png"));
}
