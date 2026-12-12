type Pair = readonly [string, string];
type Division = {
  slug: string;
  title: Pair;
  status: Pair;
  photo: string;
  intro: Pair;
  details: Pair[];
  action: Pair;
  href: string;
};
const enquiry: Pair = ["Discuss your project", "Parler de votre projet"];
const planned: Pair = ["In development", "En développement"];
export const areas: Division[] = [
  {
    slug: "door-repair", title: ["Door repair & installation", "Réparation et installation de portes"],
    status: ["Canada-wide requests · check local coverage", "Demandes partout au Canada · couverture locale à vérifier"], photo: "manus-doors",
    intro: ["Repair a sticking door, replace worn hardware or arrange installation at your property.", "Faites ajuster une porte, remplacer la quincaillerie ou installer une nouvelle porte."],
    details: [["Door alignment and hinge replacement", "Alignement et remplacement des charnières"], ["Interior and entry door installation", "Installation de portes intérieures et extérieures"], ["Locks, handles and frame repairs", "Serrures, poignées et cadres"]],
    action: ["Request door service", "Demander un service de portes"], href: "/request-a-repair?book=door-repair",
  },
  {
    slug: "furniture", title: ["Furniture services", "Services de meubles"],
    status: ["Canada-wide requests · check local coverage", "Demandes partout au Canada · couverture locale à vérifier"], photo: "manus-furniture",
    intro: ["Arrange assembly, adjustment and repairs for furniture at home or at work.", "Demandez le montage, le réglage ou la réparation de vos meubles résidentiels et de bureau."],
    details: [["Assemble wardrobes and desks", "Monter des armoires et des bureaux"], ["Repair frames and joints", "Réparer les cadres et les assemblages"], ["Adjust drawers and cabinets", "Ajuster les tiroirs et les armoires"]],
    action: ["Request furniture service", "Demander un service de meubles"], href: "/request-a-repair?book=furniture-repair",
  },
  {
    slug: "home-repairs",
    title: ["Home repairs & installation", "Réparations et installations"],
    status: ["Canada-wide requests · check local coverage", "Demandes partout au Canada · couverture locale à vérifier"],
    photo: "richard",
    intro: [
      "From a sticking door to a loose bed frame, tell us what needs attention in your home.",
      "Une porte qui frotte ou un lit qui bouge? Décrivez ce qui doit être réparé chez vous.",
    ],
    details: [
      ["Door alignment and fitting", "Réglage et pose de portes"],
      ["Furniture assembly and repairs", "Montage et réparation de meubles"],
      [
        "Carpentry and finishing enquiries reviewed by scope",
        "Demandes de menuiserie et de finition évaluées selon les travaux",
      ],
    ],
    action: ["Request a repair", "Demander une réparation"],
    href: "/request-a-repair",
  },
  {
    slug: "property-care",
    title: ["Property maintenance", "Entretien immobilier"],
    status: ["Project enquiries", "Demandes de projet"],
    photo: "installation",
    intro: [
      "Organize repair needs by property or unit. Start with a specific issue, access instructions and the timing of your next turnover.",
      "Regroupez les besoins par immeuble ou logement. Précisez le problème, les modalités d’accès et la date de la prochaine relocation.",
    ],
    details: [
      ["Rental unit turnover repairs", "Réparations entre deux locations"],
      [
        "Door, cabinetry and hardware adjustments",
        "Réglage des portes, armoires et ferrures",
      ],
      [
        "Multi-property maintenance plans in development",
        "Programmes multi-immeubles en développement",
      ],
    ],
    action: enquiry,
    href: "/request-a-repair",
  },
  {
    slug: "commercial",
    title: ["Commercial service agreements", "Ententes de service commercial"],
    status: planned,
    photo: "doors",
    intro: [
      "Planning maintenance for offices, apartment buildings and commercial facilities begins with a written scope and site contact.",
      "Pour planifier l’entretien de bureaux, d’immeubles locatifs ou de locaux commerciaux, commencez par décrire les travaux et identifier la personne responsable.",
    ],
    details: [
      [
        "Define sites and access windows",
        "Définir les sites et les plages d’accès",
      ],
      [
        "Identify recurring repairs and priorities",
        "Préciser les réparations récurrentes et les priorités",
      ],
      [
        "Review qualifications and contract terms before scheduling",
        "Vérifier les qualifications et les modalités avant la planification",
      ],
    ],
    action: enquiry,
    href: "/request-a-repair",
  },
  {
    slug: "remote",
    title: ["Remote consultations", "Consultations à distance"],
    status: ["Request a consultation", "Sur demande"],
    photo: "workshop",
    intro: [
      "Share photos of the issue and request a remote assessment before arranging an on-site visit.",
      "Transmettez des photos et demandez une évaluation à distance avant de planifier une visite.",
    ],
    details: [
      [
        "Photograph the issue from two angles",
        "Photographier le problème sous deux angles",
      ],
      [
        "Include dimensions and describe what happens",
        "Indiquer les dimensions et décrire le problème",
      ],
      [
        "Discuss whether a site visit is needed",
        "Déterminer si une visite est nécessaire",
      ],
    ],
    action: ["Request a remote consultation", "Demander une consultation"],
    href: "/request-a-repair?visit=remote",
  },
  {
    slug: "recurring",
    title: ["Recurring maintenance", "Entretien périodique"],
    status: planned,
    photo: "installation",
    intro: [
      "Prepare a seasonal checklist for the doors, fittings and furniture that need regular attention at your property.",
      "Préparez une liste saisonnière des portes, ferrures et meubles à vérifier régulièrement dans votre immeuble.",
    ],
    details: [
      [
        "List assets and service intervals",
        "Répertorier les équipements et les fréquences",
      ],
      [
        "Identify the person approving each visit",
        "Identifier la personne qui autorise chaque visite",
      ],
      [
        "Discuss a proposed schedule and written quotation",
        "Discuter du calendrier proposé et d’une soumission écrite",
      ],
    ],
    action: enquiry,
    href: "/request-a-repair",
  },
  {
    slug: "parts",
    title: ["Parts & supplier sourcing", "Pièces et approvisionnement"],
    status: ["Sourcing enquiries", "Demandes de pièces"],
    photo: "workshop",
    intro: [
      "Looking for a matching hinge, drawer slide or door fitting? Start with a photo and measurements.",
      "Vous cherchez une charnière, une coulisse ou une ferrure assortie? Commencez par une photo et les dimensions.",
    ],
    details: [
      [
        "Identify the existing hardware",
        "Identifier la quincaillerie existante",
      ],
      [
        "Check fit and availability",
        "Vérifier la compatibilité et la disponibilité",
      ],
      [
        "Request pricing before ordering",
        "Demander le prix avant de commander",
      ],
    ],
    action: [
      "Explore hardware enquiries",
      "Voir les demandes de quincaillerie",
    ],
    href: "/door-hardware-purchase",
  },
  {
    slug: "technicians",
    title: ["Technician network", "Réseau de techniciens"],
    status: ["Provider applications", "Candidatures"],
    photo: "richard",
    intro: [
      "Tell FixMyDoor about your trade, your service area and the work you are qualified to take on.",
      "Présentez votre métier, votre secteur et les travaux pour lesquels vous êtes qualifié.",
    ],
    details: [
      [
        "Describe skills and experience",
        "Présenter vos compétences et votre expérience",
      ],
      [
        "Provide qualifications for review",
        "Fournir les qualifications pour examen",
      ],
      [
        "Indicate availability and travel area",
        "Préciser vos disponibilités et votre secteur",
      ],
    ],
    action: ["Open the application", "Ouvrir la candidature"],
    href: "/technician-application",
  },
  {
    slug: "regions",
    title: ["Regional expansion", "Expansion régionale"],
    status: ["Canada-wide request intake", "Demandes acceptées partout au Canada"],
    photo: "doors",
    intro: [
      "Send a request from any Canadian province or territory. We confirm on-site work only after checking local technician qualifications and coverage.",
      "Envoyez une demande de toute province ou de tout territoire canadien. Nous confirmons les travaux sur place après vérification des qualifications et de la couverture locale.",
    ],
    details: [
      ["Evaluate local demand", "Évaluer la demande locale"],
      [
        "Review trade and insurance requirements",
        "Vérifier les exigences de qualification et d’assurance",
      ],
      [
        "Confirm regional coverage before accepting work",
        "Confirmer la couverture avant d’accepter des travaux",
      ],
    ],
    action: [
      "Check local coverage",
      "Vérifier la couverture locale",
    ],
    href: "/coverage",
  },
];
