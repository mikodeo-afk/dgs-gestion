"use client";
import { useState } from "react";

/**
 * Transforme le document affiché (élément `cible`, par défaut « article.facture ») en vrai fichier PDF A4.
 * Sur téléphone, propose de le partager directement (WhatsApp, e-mail…) ; sinon le télécharge.
 */
export default function TelechargerPdf({ nomFichier, cible = "article.facture" }: { nomFichier: string; cible?: string }) {
  const [etat, setEtat] = useState<"" | "prep" | "erreur">("");

  async function fabriquer(): Promise<File | null> {
    const el = document.querySelector<HTMLElement>(cible);
    if (!el) return null;
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
    // Rendu à la largeur d'une page A4, quel que soit l'écran (téléphone compris).
    const canvas = await html2canvas(el, {
      scale: 2, useCORS: true, backgroundColor: "#ffffff", windowWidth: 900,
      onclone: (doc) => {
        const c = doc.querySelector<HTMLElement>(cible);
        if (c) { c.style.width = "794px"; c.style.maxWidth = "794px"; c.style.border = "none"; c.style.borderRadius = "0"; }
      },
    });
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const largeur = 210, hauteurPage = 297;
    const hauteur = (canvas.height * largeur) / canvas.width;
    const img = canvas.toDataURL("image/jpeg", 0.92);
    // Document plus long qu'une page : on le découpe en pages successives.
    for (let y = 0; y < hauteur; y += hauteurPage) {
      if (y > 0) pdf.addPage();
      pdf.addImage(img, "JPEG", 0, -y, largeur, hauteur);
    }
    return new File([pdf.output("blob")], nomFichier.endsWith(".pdf") ? nomFichier : `${nomFichier}.pdf`, { type: "application/pdf" });
  }

  async function agir(partager: boolean) {
    setEtat("prep");
    try {
      const fichier = await fabriquer();
      if (!fichier) throw new Error("document introuvable");
      if (partager && navigator.canShare?.({ files: [fichier] })) {
        await navigator.share({ files: [fichier], title: fichier.name }).catch(() => undefined);
      } else {
        const url = URL.createObjectURL(fichier);
        const a = document.createElement("a");
        a.href = url; a.download = fichier.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      setEtat("");
    } catch {
      setEtat("erreur");
    }
  }

  const partageable = typeof navigator !== "undefined" && "share" in navigator && "canShare" in navigator;
  return (
    <div className="statusline" style={{ flexWrap: "wrap", gap: 8 }}>
      <button className="btn pri" type="button" disabled={etat === "prep"} onClick={() => agir(false)}>
        {etat === "prep" ? "Préparation du PDF…" : "Télécharger le PDF"}
      </button>
      {partageable && <button className="btn" type="button" disabled={etat === "prep"} onClick={() => agir(true)}>Partager (WhatsApp, e-mail…)</button>}
      <button className="btn" type="button" onClick={() => window.print()}>Imprimer</button>
      {etat === "erreur" && <span className="erreur">Le PDF n&apos;a pas pu être créé. Utilisez « Imprimer » puis « Enregistrer en PDF ».</span>}
    </div>
  );
}
