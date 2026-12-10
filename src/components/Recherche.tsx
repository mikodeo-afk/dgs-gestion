"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { catalogueRecherche, type FonctionTrouvee } from "@/app/(app)/recherche/actions";
import { chercher } from "@/lib/fonctions";

/** Recherche d'une fonction de l'application, ouverte à tous. Une fonction hors des droits de l'employé
 *  est trouvée aussi, mais au lieu d'y aller on lui dit qu'il n'est pas autorisé et quel poste peut le faire. */
export default function Recherche() {
  const [ouvert, setOuvert] = useState(false);
  const [catalogue, setCatalogue] = useState<FonctionTrouvee[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [q, setQ] = useState("");
  const [choisi, setChoisi] = useState(0);
  const [refus, setRefus] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);
  const liste = useRef<HTMLUListElement>(null);
  const chemin = usePathname();

  // Ctrl+K (ou ⌘K) et « / » ouvrent la recherche depuis n'importe quelle page.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const cible = e.target as HTMLElement | null;
      const saisie = cible && (cible.tagName === "INPUT" || cible.tagName === "TEXTAREA" || cible.tagName === "SELECT" || cible.isContentEditable);
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !saisie)) {
        e.preventDefault();
        setOuvert(true);
      }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, []);

  // Le catalogue est chargé à la première ouverture (les droits peuvent changer : rechargé à chaque ouverture).
  useEffect(() => {
    if (!ouvert) return;
    setErreur(false);
    catalogueRecherche().then(setCatalogue).catch(() => setErreur(true));
    setTimeout(() => champ.current?.focus(), 0);
  }, [ouvert]);

  useEffect(() => { setOuvert(false); }, [chemin]);
  useEffect(() => { setChoisi(0); setRefus(null); }, [q]);

  const resultats = useMemo(() => (catalogue ? chercher(catalogue, q) : []), [catalogue, q]);

  function fermer() { setOuvert(false); setQ(""); setRefus(null); }

  function activer(f: FonctionTrouvee) {
    if (!f.autorise) { setRefus(f.id); return; }
    liste.current?.querySelector<HTMLAnchorElement>(`a[data-id="${f.id}"]`)?.click();
  }

  function clavier(e: React.KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); fermer(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setChoisi((i) => Math.min(i + 1, resultats.length - 1)); setRefus(null); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setChoisi((i) => Math.max(i - 1, 0)); setRefus(null); }
    else if (e.key === "Enter" && resultats[choisi]) { e.preventDefault(); activer(resultats[choisi]); }
  }

  useEffect(() => {
    liste.current?.querySelector(`[data-index="${choisi}"]`)?.scrollIntoView({ block: "nearest" });
  }, [choisi]);

  return (
    <>
      <button type="button" className="btn sm btn-recherche" onClick={() => setOuvert(true)} title="Rechercher une fonction (Ctrl+K)" aria-label="Rechercher une fonction">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
        </svg>
        <span>Rechercher</span>
      </button>

      {ouvert && (
        <div className="voile-recherche" onMouseDown={(e) => { if (e.target === e.currentTarget) fermer(); }}>
          <div className="fenetre-recherche" role="dialog" aria-modal="true" aria-label="Rechercher une fonction" onKeyDown={clavier}>
            <div className="champ-recherche">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={champ}
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Que voulez-vous faire ? ex. bon de commande, pointage, facture…"
                aria-label="Fonction recherchée"
                aria-controls="resultats-recherche"
                aria-activedescendant={resultats[choisi] ? `fn-${resultats[choisi].id}` : undefined}
                autoComplete="off"
                enterKeyHint="go"
              />
              <button type="button" className="btn sm" onClick={fermer}>Fermer</button>
            </div>

            {erreur ? (
              <p className="note vide-recherche">La recherche n&apos;a pas pu être chargée. Vérifiez la connexion puis réessayez.</p>
            ) : !catalogue ? (
              <p className="note vide-recherche">Chargement…</p>
            ) : resultats.length === 0 ? (
              <p className="note vide-recherche">Aucune fonction ne correspond à « {q} ». Essayez un autre mot (ex. dépense, salaire, véhicule).</p>
            ) : (
              <ul className="resultats-recherche" id="resultats-recherche" role="listbox" ref={liste}>
                {resultats.map((f, i) => (
                  <li key={f.id} id={`fn-${f.id}`} data-index={i} role="option" aria-selected={i === choisi}
                    className={`${i === choisi ? "choisi" : ""} ${f.autorise ? "" : "interdit"}`}>
                    {f.autorise ? (
                      <Link href={f.href} data-id={f.id} onClick={fermer} onMouseEnter={() => setChoisi(i)}>
                        <span className="t">{f.titre}</span>
                        <span className="m">{f.description}</span>
                        <span className="g">{f.groupe}</span>
                      </Link>
                    ) : (
                      <button type="button" onClick={() => { setChoisi(i); setRefus(refus === f.id ? null : f.id); }} aria-expanded={refus === f.id}>
                        <span className="t">{f.titre} <span className="pill-interdit">Non autorisé</span></span>
                        <span className="m">{f.description}</span>
                        <span className="g">{f.groupe}</span>
                      </button>
                    )}
                    {refus === f.id && (
                      <div className="refus" role="alert">
                        <b>Vous n&apos;êtes pas autorisé à {f.type === "action" ? "initier cette action" : "accéder à cette fonction"}.</b>
                        {f.habilites.length > 0 ? (
                          <span>Qui peut le faire : {f.habilites.join(", ")}.</span>
                        ) : (
                          <span>Aucun poste n&apos;a ce droit par défaut.</span>
                        )}
                        {!f.groupe_pays && (f.droits ? (
                          <span>Si vous en avez besoin, le PDG ou le Directeur des Opérations peut vous accorder ce droit.</span>
                        ) : null)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="note pied-recherche">↑ ↓ pour choisir, Entrée pour ouvrir, Échap pour fermer · raccourci Ctrl+K</p>
          </div>
        </div>
      )}
    </>
  );
}
