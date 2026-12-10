import Link from "next/link";
import type { Identite } from "@/lib/types";
import TelechargerPdf from "./TelechargerPdf";

/** En-tête des documents DGS imprimables : logo et identité légale du pays. */
export function EnTete({ e }: { e: Partial<Identite> }) {
  return (
    <div className="ent">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-dgs-fond.png" alt="DGS" />
      <div className="id">
        <b>{e.raison_sociale ?? "D General Solutions"}</b><br />
        {e.adresse && <>{e.adresse}<br /></>}
        {e.rccm && <>RCCM : {e.rccm}<br /></>}
        {e.ifu && <>IFU : {e.ifu}<br /></>}
        {e.telephone && <>Tél. : {e.telephone}<br /></>}
        {e.email && <>{e.email}</>}
      </div>
    </div>
  );
}

/** Cachet de la filiale, apposé après les signatures. */
export function Cachet({ url, e }: { url: string | null; e: Partial<Identite> }) {
  return (
    <div className="visa">
      <div className="visa-titre">Cachet {e.raison_sociale ?? "DGS"}</div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} crossOrigin="anonymous" alt="Cachet DGS" style={{ height: 100, maxWidth: 180 }} /> : <div className="visa-vide">Cachet non chargé (Paramètres)</div>}
    </div>
  );
}

export function Pied({ e }: { e: Partial<Identite> }) {
  return (
    <div className="pied">
      {e.raison_sociale ?? "D General Solutions"}{e.rccm ? ` · RCCM ${e.rccm}` : ""}{e.ifu ? ` · IFU ${e.ifu}` : ""}{e.adresse ? ` · ${e.adresse}` : ""}
    </div>
  );
}

/** Barre au-dessus du document (non imprimée) : titre, retour, et boutons PDF si le document peut partir. */
export function BarreDocument({ titre, retour, libelleRetour, nomFichier, pret, avertissement }: {
  titre: string; retour: string; libelleRetour: string; nomFichier: string; pret: boolean; avertissement?: string;
}) {
  return (
    <div className="head noprint">
      <div>
        <h1>{titre}</h1>
        <p className="sub"><Link href={retour}>← {libelleRetour}</Link></p>
        {!pret && avertissement && <p className="erreur">{avertissement}</p>}
      </div>
      {pret && <TelechargerPdf nomFichier={nomFichier} />}
    </div>
  );
}
