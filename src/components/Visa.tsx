/** Signature apposée sur un document : image de la signature, nom et date. */
export default function Visa({ url, nom, titre, date, compact }: {
  url: string | null; nom?: string | null; titre?: string; date?: string | null; compact?: boolean;
}) {
  if (compact) {
    return url
      // eslint-disable-next-line @next/next/no-img-element
      ? <img className="visa-mini" src={url} alt={`Signature${nom ? ` de ${nom}` : ""}`} title={nom ?? undefined} />
      : null;
  }
  return (
    <div className="visa">
      {titre && <div className="visa-titre">{titre}</div>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} crossOrigin="anonymous" alt={`Signature${nom ? ` de ${nom}` : ""}`} /> : <div className="visa-vide">Signature non enregistrée</div>}
      {nom && <div className="visa-nom">{nom}</div>}
      {date && <div className="visa-date">{date}</div>}
    </div>
  );
}
