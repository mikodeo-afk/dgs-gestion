// Catalogue des fonctions de l'application, pour la recherche (barre « Rechercher une fonction »).
// Chaque fonction dit où elle se trouve et quels droits permettent de l'utiliser. Les postes habilités
// ne sont pas écrits ici : ils sont lus dans la base (permissions_poste), pour suivre les réglages du DO.
import type { Poste } from "./types";

export type Fonction = {
  id: string;
  titre: string;
  /** Une phrase : ce que fait la fonction, ou comment la trouver sur la page. */
  description: string;
  groupe: string;
  href: string;
  /** Mots que les gens tapent (synonymes, sigles), en plus du titre. */
  mots?: string;
  /** « action » : initier ou valider quelque chose ; « page » : consulter. */
  type: "action" | "page";
  /** Un de ces droits suffit. Absent : ouvert à tout le personnel (sauf vendeurs, voir `vendeur`). */
  droits?: string[];
  /** Réservé à ces postes, quels que soient les droits (ex. valider un chantier : PDG ou DO). */
  postes?: Poste[];
  /** Ouvert aussi aux vendeurs terrain (dont le menu est réduit aux ventes et à leur fiche). */
  vendeur?: boolean;
  /** Réservé aux personnes ayant l'accès groupe (tous les pays). */
  groupe_pays?: boolean;
};

export const FONCTIONS: Fonction[] = [
  // Activités
  { id: "accueil", titre: "Tableau de bord", groupe: "Activités", href: "/", type: "page",
    description: "Avancement de tous les chantiers et activité récente.", mots: "accueil synthese resume" },
  { id: "pointer", titre: "Pointer mon arrivée", groupe: "Activités", href: "/pointage", type: "action", droits: ["pointer", "pointer.terrain"],
    description: "Pointage par selfie et position, au bureau ou sur le chantier.", mots: "pointage presence arrivee selfie visage gps je pointe" },
  { id: "chantier-creer", titre: "Créer un chantier", groupe: "Activités", href: "/chantiers", type: "action", droits: ["chantier.creer"],
    description: "Ouvrir un nouveau chantier (projet), son client, son chef de projet et son rayon de pointage.", mots: "projet ouverture nouveau chantier site" },
  { id: "chantiers", titre: "Voir les chantiers", groupe: "Activités", href: "/chantiers", type: "page",
    description: "Liste des chantiers et leur avancement.", mots: "projets sites avancement" },
  { id: "chantier-valider", titre: "Valider l'ouverture d'un chantier", groupe: "Activités", href: "/chantiers", type: "action", postes: ["pdg", "do"],
    description: "Ouvrez le chantier à valider puis « Valider » (jamais celui qu'on a créé soi-même).", mots: "approuver ouverture projet" },
  { id: "quantitatifs", titre: "Saisir les activités et quantitatifs d'un chantier", groupe: "Activités", href: "/chantiers", type: "action", droits: ["chantier.creer"],
    description: "Ouvrez le chantier, section « Activités et quantitatifs ».", mots: "quantitatif bordereau quantites lignes devis" },
  { id: "tache-creer", titre: "Créer et assigner une tâche", groupe: "Activités", href: "/chantiers", type: "action", droits: ["tache.creer"],
    description: "Ouvrez le chantier, section « Tâches », pour assigner une tâche à un agent.", mots: "tache assigner affecter travail" },
  { id: "taches", titre: "Mettre à jour l'avancement de mes tâches", groupe: "Activités", href: "/taches", type: "action", droits: ["tache.maj", "tache.creer"],
    description: "Liste de vos tâches et leur pourcentage d'avancement.", mots: "taches avancement progression" },
  { id: "pv", titre: "Établir un PV d'exécution", groupe: "Activités", href: "/pv", type: "action", droits: ["pv.initier"],
    description: "PV client ou prestataire, base des factures.", mots: "proces verbal pv reception execution" },
  { id: "pv-voir", titre: "Consulter les PV d'exécution", groupe: "Activités", href: "/pv", type: "page", droits: ["pv.initier", "fin.voir", "fc.emettre", "ff.enregistrer"],
    description: "PV clients et prestataires, signés ou non.", mots: "proces verbal pv" },

  // Raccordements
  { id: "racc", titre: "Voir les raccordements", groupe: "Raccordements", href: "/raccordements", type: "page",
    description: "Dossiers à faire, réalisés et en échec.", mots: "raccordement client fibre dossiers production sav" },
  { id: "racc-rapport", titre: "Enregistrer un rapport d'installation", groupe: "Raccordements", href: "/raccordements", type: "action",
    description: "Pour les membres d'une équipe de raccordement : dossier réalisé ou en échec.", mots: "rapport installation raccordement realise echec" },
  { id: "racc-importer", titre: "Importer les dossiers de raccordement", groupe: "Raccordements", href: "/raccordements", type: "action", droits: ["racc.gerer"],
    description: "Depuis un fichier Excel ou une photo des dossiers du jour.", mots: "importer excel photo dossiers jour" },
  { id: "racc-affecter", titre: "Affecter des dossiers à une équipe", groupe: "Raccordements", href: "/raccordements", type: "action", droits: ["racc.gerer"],
    description: "Choisissez les dossiers à faire puis l'équipe.", mots: "affecter dossiers equipe raccordement" },
  { id: "racc-equipes", titre: "Gérer les équipes de raccordement", groupe: "Raccordements", href: "/raccordements?onglet=equipes", type: "action", droits: ["racc.gerer"],
    description: "Créer une équipe, ses membres et ses activités.", mots: "equipe membres chef equipe" },

  // Ventes terrain
  { id: "pvt", titre: "Ventes terrain Celtiis (PVT)", groupe: "Ventes terrain", href: "/pvt", type: "page", droits: ["pvt.voir", "pvt.saisir", "pvt.gerer", "pvt.declarer"], vendeur: true,
    description: "Ventes du mois, vendeurs, commissions et échéances du contrat.", mots: "pvt celtiis sbin ventes vendeurs commissions" },
  { id: "pvt-declarer", titre: "Déclarer mes ventes", groupe: "Ventes terrain", href: "/pvt", type: "action", droits: ["pvt.declarer", "pvt.saisir", "pvt.gerer"], vendeur: true,
    description: "Saisir une vente et mettre à jour le statut de ses lignes.", mots: "vente declarer ligne client" },
  { id: "pvt-gerer", titre: "Gérer les vendeurs, offres et avances", groupe: "Ventes terrain", href: "/pvt", type: "action", droits: ["pvt.gerer"],
    description: "Vendeurs et leurs comptes, offres, extraction SBIN, avances et facture.", mots: "vendeur compte offre avance solde extraction sbin facture" },

  // Dépenses et achats
  { id: "dep-demander", titre: "Demander une dépense", groupe: "Dépenses", href: "/depenses", type: "action", droits: ["dep.demander"],
    description: "Demande imputée à un chantier ou aux frais généraux, avec justificatif.", mots: "depense demande sortie argent caisse justificatif" },
  { id: "dep-valider", titre: "Valider une dépense", groupe: "Dépenses", href: "/depenses", type: "action", droits: ["dep.valider", "dep.valider_tout"],
    description: "Jusqu'au seuil du pays ; au-delà, PDG seul.", mots: "valider approuver depense" },
  { id: "dep-payer", titre: "Payer une dépense (bon à payer)", groupe: "Dépenses", href: "/depenses", type: "action", droits: ["dep.payer"],
    description: "Marquer payées les dépenses validées.", mots: "payer paiement bon a payer decaisser caisse" },
  { id: "da", titre: "Demande d'achat", groupe: "Achats", href: "/achats", type: "action", droits: ["da.demander"],
    description: "Demande d'achat pour un projet.", mots: "achat demande da approvisionnement" },
  { id: "bc", titre: "Initier un bon de commande", groupe: "Achats", href: "/achats", type: "action", droits: ["bc.initier"],
    description: "Bon de commande fournisseur, imputé à un projet ou aux frais généraux.", mots: "bc bon commande achat fournisseur" },
  { id: "bc-pdf", titre: "Télécharger un bon de commande (PDF)", groupe: "Achats", href: "/achats?bons=valides#bons", type: "page", droits: ["da.demander", "bc.initier", "bc.valider", "fin.voir"],
    description: "Bons de commande validés : bouton PDF pour l'imprimer ou l'envoyer au fournisseur.", mots: "bc bon commande pdf imprimer telecharger envoyer fournisseur valide" },
  { id: "docs-pdf", titre: "Télécharger un document en PDF (PV, proforma, bon à payer, dépense)", groupe: "Finances", href: "/pv", type: "page",
    droits: ["pv.initier", "pf.initier", "pf.valider", "fin.voir", "ff.enregistrer", "dep.demander", "dep.valider"],
    description: "Chaque document validé a un bouton PDF : télécharger, partager par WhatsApp ou e-mail, imprimer.", mots: "pdf telecharger partager whatsapp mail imprimer pv proforma bon payer depense" },
  { id: "bc-valider", titre: "Valider un bon de commande", groupe: "Achats", href: "/achats", type: "action", droits: ["bc.valider"],
    description: "Valider ou refuser les bons de commande en attente.", mots: "bc bon commande valider approuver" },

  // Commercial
  { id: "proforma", titre: "Initier une proforma de soumission", groupe: "Commercial", href: "/soumissions", type: "action", droits: ["pf.initier"],
    description: "Proforma de réponse à un appel d'offres ou à un client.", mots: "proforma devis soumission offre appel offres marche" },
  { id: "proforma-viser", titre: "Viser une proforma", groupe: "Commercial", href: "/soumissions", type: "action", droits: ["pf.valider"],
    description: "Visa DG ou visa DO sur les proformas.", mots: "visa viser proforma valider devis" },
  { id: "tiers", titre: "Enregistrer un client, fournisseur ou prestataire", groupe: "Commercial", href: "/tiers", type: "action", droits: ["tiers.gerer"],
    description: "Fiche, dossier administratif et bordereau des prix.", mots: "client fournisseur prestataire tiers bordereau prix ifu rccm" },
  { id: "tiers-voir", titre: "Consulter les clients et fournisseurs", groupe: "Commercial", href: "/tiers", type: "page",
    droits: ["tiers.gerer", "fin.voir", "pv.initier", "chantier.creer", "fc.emettre", "ff.enregistrer", "bc.initier", "da.demander", "pf.initier"],
    description: "Répertoire des tiers et leurs bordereaux des prix.", mots: "client fournisseur annuaire" },

  // Finances
  { id: "rentabilite", titre: "Voir la rentabilité par projet", groupe: "Finances", href: "/finances", type: "page", droits: ["fin.voir"],
    description: "Recettes, dépenses et marge de chaque chantier.", mots: "rentabilite marge benefice finances projet" },
  { id: "fc", titre: "Émettre une facture client", groupe: "Finances", href: "/finances?onglet=clients", type: "action", droits: ["fc.emettre"],
    description: "Facture HT, TVA, TTC à partir d'un PV client signé.", mots: "facture client facturer vente ttc tva" },
  { id: "fc-encaisser", titre: "Encaisser une facture client", groupe: "Finances", href: "/finances?onglet=clients", type: "action", droits: ["fc.encaisser"],
    description: "Enregistrer un règlement reçu d'un client.", mots: "encaissement reglement paiement recu client" },
  { id: "ff", titre: "Enregistrer une facture fournisseur", groupe: "Finances", href: "/finances?onglet=fournisseurs", type: "action", droits: ["ff.enregistrer"],
    description: "Facture d'achat ou de prestataire, avec TVA 18 % ou exonérée.", mots: "facture fournisseur prestataire achat" },
  { id: "avoir", titre: "Annuler une facture ou un PV (avoir)", groupe: "Finances", href: "/finances?onglet=clients", type: "action", droits: ["doc.annuler"],
    description: "Annulation avec motif et émission d'un avoir.", mots: "annuler annulation avoir correction" },
  { id: "fg", titre: "Voir les frais généraux", groupe: "Finances", href: "/finances?onglet=frais", type: "page", droits: ["fg.voir"],
    description: "Frais de fonctionnement hors projet, mois par mois.", mots: "frais generaux fonctionnement loyer charges" },
  { id: "fg-saisir", titre: "Saisir des frais généraux", groupe: "Finances", href: "/finances?onglet=frais", type: "action", droits: ["fg.saisir"],
    description: "Dépense de fonctionnement non imputée à un chantier.", mots: "frais generaux saisir charge loyer" },
  { id: "fisc", titre: "Agent comptable et calendrier fiscal", groupe: "Finances", href: "/fiscalite", type: "page", droits: ["fisc.voir", "fisc.declarer"],
    description: "Questions à l'agent comptable IA, déclarations du mois.", mots: "fiscalite impots tva its declaration agent comptable ia" },
  { id: "fisc-declarer", titre: "Enregistrer une déclaration fiscale ou sociale", groupe: "Finances", href: "/fiscalite", type: "action", droits: ["fisc.declarer"],
    description: "Marquer une déclaration comme déposée puis payée.", mots: "declaration impot cnss tva payee" },
  { id: "etats", titre: "États financiers (bilan, compte de résultat)", groupe: "Finances", href: "/fiscalite/etats", type: "page", droits: ["fisc.voir", "fisc.declarer"],
    description: "États SYSCOHADA de l'exercice.", mots: "bilan compte resultat syscohada etats financiers cloture" },

  // Logistique
  { id: "stock", titre: "Voir le stock et mon matériel", groupe: "Logistique", href: "/stock", type: "page",
    description: "Qui détient quoi, par article, mouvements.", mots: "stock magasin articles materiel" },
  { id: "stock-op", titre: "Enregistrer une entrée, sortie ou transfert de stock", groupe: "Logistique", href: "/stock", type: "action", droits: ["stock.gerer"],
    description: "Entrées, sorties, transferts et inventaires ; import Excel ou photo d'un bordereau.", mots: "entree sortie transfert inventaire bordereau livraison import excel" },
  { id: "materiel", titre: "Voir le matériel et les véhicules", groupe: "Logistique", href: "/materiel", type: "page",
    description: "Matériel de travail et matériel roulant.", mots: "materiel vehicule engin outil roulant" },
  { id: "materiel-gerer", titre: "Gérer le matériel et les véhicules", groupe: "Logistique", href: "/materiel", type: "action", droits: ["mat.gerer"],
    description: "Ajouter, affecter, carburant, entretiens et documents.", mots: "vehicule carburant entretien reparation affectation assurance visite technique" },

  // Ressources humaines
  { id: "rh", titre: "Mon espace RH et mon bulletin", groupe: "Ressources humaines", href: "/rh?onglet=paie", type: "page",
    description: "Vos présences et votre bulletin de paie.", mots: "bulletin salaire fiche paie rh" },
  { id: "presences", titre: "Saisir les présences", groupe: "Ressources humaines", href: "/rh?onglet=presences", type: "action", droits: ["pres.saisir"],
    description: "Présences du jour et contrôle des pointages par téléphone.", mots: "presence absence pointage controle retard" },
  { id: "paie-preparer", titre: "Préparer la paie", groupe: "Ressources humaines", href: "/rh?onglet=paie", type: "action", droits: ["paie.preparer"],
    description: "Préparer les bulletins du mois.", mots: "paie salaire bulletin preparer" },
  { id: "paie-valider", titre: "Valider la paie", groupe: "Ressources humaines", href: "/rh?onglet=paie", type: "action", droits: ["paie.valider"],
    description: "Valider la paie préparée.", mots: "paie salaire valider" },
  { id: "paie-payer", titre: "Payer les salaires", groupe: "Ressources humaines", href: "/rh?onglet=paie", type: "action", droits: ["paie.payer"],
    description: "Marquer les salaires payés.", mots: "paie salaire payer virement" },
  { id: "contrats", titre: "Voir les contrats et congés", groupe: "Ressources humaines", href: "/rh?onglet=contrats", type: "page", droits: ["sal.voir"],
    description: "Contrats, salaires et congés du personnel.", mots: "contrat conge salaire cdd cdi" },
  { id: "personnel", titre: "Voir le personnel / ma fiche", groupe: "Ressources humaines", href: "/personnel", type: "page", vendeur: true,
    description: "Liste du personnel, ou votre propre fiche.", mots: "personnel employes fiche agents" },
  { id: "emp-ajouter", titre: "Ajouter un employé", groupe: "Ressources humaines", href: "/personnel", type: "action", droits: ["emp.ajouter"],
    description: "Créer la fiche et le compte d'un nouvel employé.", mots: "employe recrutement embauche nouveau compte agent" },
  { id: "signature", titre: "Ma signature", groupe: "Ressources humaines", href: "/personnel", type: "action", vendeur: true,
    description: "Dessiner ou photographier votre signature, apposée sur les documents que vous visez.", mots: "signature signer visa" },

  // Administration
  { id: "droits", titre: "Mes droits", groupe: "Administration", href: "/droits", type: "page", vendeur: true,
    description: "Ce que vous pouvez faire et les droits standards de chaque poste.", mots: "droits autorisations permissions acces" },
  { id: "droits-gerer", titre: "Accorder ou retirer des droits, changer un poste", groupe: "Administration", href: "/droits", type: "action", droits: ["droits.gerer"],
    description: "Droits par personne, en plus des droits du poste.", mots: "droits accorder retirer poste role permission" },
  { id: "groupe", titre: "Donner l'accès groupe (tous les pays)", groupe: "Administration", href: "/droits", type: "action", postes: ["pdg", "do"],
    description: "Permettre à une personne de travailler au Mali et au Bénin.", mots: "acces groupe pays mali benin" },
  { id: "pays", titre: "Changer de pays", groupe: "Administration", href: "/", type: "action", groupe_pays: true,
    description: "Sélecteur « Accès groupe » en haut de l'écran.", mots: "pays mali benin changer" },
  { id: "parametres", titre: "Paramètres du pays", groupe: "Administration", href: "/parametres", type: "action", droits: ["param.gerer"],
    description: "TVA, AIB, seuil de validation, identité légale, bureau et rayon de pointage.", mots: "parametres tva aib seuil bureau identite logo" },
  { id: "notifications", titre: "Notifications", groupe: "Administration", href: "/notifications", type: "page", vendeur: true,
    description: "Opérations qui attendent votre validation et décisions reçues.", mots: "notifications alertes cloche push" },
];

/** Minuscules sans accents, pour comparer ce que l'on tape au catalogue. */
export function normaliser(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Mots vides ignorés dans la recherche (« un bon de commande » = « bon commande »).
const VIDES = new Set(["un", "une", "le", "la", "les", "de", "des", "du", "d", "l", "a", "au", "aux", "et", "ou", "en", "pour", "mon", "ma", "mes", "je", "comment", "faire"]);

/** Fonctions qui correspondent à la recherche, les plus pertinentes d'abord. */
export function chercher<T extends Fonction>(liste: T[], requete: string): T[] {
  const mots = normaliser(requete).split(" ").filter((m) => m && !VIDES.has(m));
  if (mots.length === 0) return liste;
  const res: { f: T; score: number }[] = [];
  for (const f of liste) {
    const titre = normaliser(f.titre);
    const reste = normaliser(`${f.groupe} ${f.mots ?? ""} ${f.description}`);
    let score = 0;
    let ok = true;
    for (const m of mots) {
      // Un mot tapé correspond au début d'un mot du catalogue (« fact » → « facture »).
      const debut = new RegExp(`(^| )${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
      if (debut.test(titre)) score += 3;
      else if (debut.test(reste)) score += 1;
      else { ok = false; break; }
    }
    if (ok) res.push({ f, score: score + (f.type === "action" ? 0.5 : 0) });
  }
  return res.sort((a, b) => b.score - a.score).map((x) => x.f);
}
