import type { Messages } from './en';

const fr = {
  Metadata: {
    title: 'HUMURA Trading Ltd | Viande fraîche et chaîne du froid, Kamonyi',
    titleTemplate: '%s | HUMURA Trading Ltd',
    description:
      'HUMURA Trading Ltd transforme, inspecte, refroidit et livre de la viande fraîche depuis Kamonyi aux boucheries, hôtels, restaurants et grossistes de Kigali et de tout le Rwanda.',
  },
  Common: {
    skipToContent: 'Aller au contenu',
    location: 'District de Kamonyi, Rwanda',
    tagline: 'De la viande fraîche, toujours au froid.',
  },
  Nav: {
    main: 'Principale',
    coldChain: 'Chaîne du froid',
    products: 'Produits',
    delivery: 'Livraison',
  },
  LanguageSwitcher: {
    label: 'Choisir la langue',
  },
  Home: {
    eyebrow: 'Transformation de viande fraîche et distribution sous froid',
    title: "De la réception jusqu'à votre porte, au froid tout du long.",
    ctaColdChain: 'Voir la chaîne du froid',
    ctaProducts: 'Ce que nous transformons',
    blueprintAlt:
      'Schéma de la ligne : quai de réception, rail aérien, chambre froide et camion frigorifique.',
  },
  Blueprint: {
    intake: 'Réception',
    rail: 'Rail',
    chill: 'Froid',
    dispatch: 'Expédition',
  },
  ColdChain: {
    title: 'Notre chaîne du froid',
    intro: 'Six étapes maîtrisées, tracées lot par lot.',
    step: 'Étape {number}',
    intake: {
      title: 'Approvisionnement et réception',
      body: 'Les animaux sont réceptionnés et enregistrés par lots. Un lot ne contient qu’une seule espèce.',
    },
    processing: {
      title: 'Abattage respectueux',
      body: 'Traitement hygiénique sur rail aérien, espèces séparées.',
    },
    inspection: {
      title: 'Inspection vétérinaire',
      body: "Aucun lot n'est enregistré à la vente sans référence d'inspection.",
    },
    chilling: {
      title: 'Refroidissement rapide',
      body: 'La viande est refroidie rapidement puis conservée entre 0 et 4 °C.',
    },
    cutting: {
      title: 'Découpe de précision',
      body: 'Découpe, emballage et pesée. Les articles au poids variable sont facturés au poids réel.',
    },
    dispatch: {
      title: 'Expédition en camion frigorifique',
      body: 'Transport réfrigéré de Kamonyi vers Kigali et au-delà.',
    },
  },
  Products: {
    title: 'Ce que nous transformons',
    intro:
      'Le bœuf d’abord. La chèvre, le mouton et la volaille suivent les mêmes règles de froid.',
    storedAt: 'Conservé à {range}',
    beef: {
      name: 'Bœuf',
      cuts: 'Faux-filet, entrecôte, poitrine, paleron, rond, côtes et jarret.', // REVIEW-i18n
    },
    goat: {
      name: 'Chèvre (chevon)',
      cuts: 'Carcasse entière, demi, quartiers et découpes.',
    },
    mutton: {
      name: 'Mouton',
      cuts: 'Carcasse entière, demi, quartiers et découpes.',
    },
    poultry: {
      name: 'Volaille (poulet)',
      cuts: 'Poulets entiers et découpes.',
    },
  },
  Delivery: {
    title: 'Zones de livraison',
    intro: 'Livraison programmée sous froid par zone, ou retrait à l’usine.',
    kamonyi: 'District de Kamonyi',
    kigali: 'Ville de Kigali',
    southern: 'Province du Sud',
    pickup: 'Retrait à l’usine (Kamonyi)',
  },
  Footer: {
    copyright: '© {year} HUMURA Trading Ltd',
  },
  NotFound: {
    title: 'Page introuvable',
    body: 'La page demandée n’existe pas ou a été déplacée.',
    home: 'Retour à l’accueil',
  },
  ErrorPage: {
    title: 'Une erreur est survenue',
    body: 'Veuillez réessayer. Si le problème persiste, signalez-le-nous.',
    retry: 'Réessayer',
  },
  Offline: {
    title: 'Vous êtes hors ligne',
    body: 'Vérifiez votre connexion puis réessayez. Les pages qui nécessitent des données à jour ne sont pas disponibles hors ligne.',
    retry: 'Réessayer',
  },
} satisfies Messages;

export default fr;
