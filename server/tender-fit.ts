const subjects = [
  [
    "Doors",
    /\b(?:doors?|doorways?|doorframes?|portes?|charnières?|hinges?|weatherstripping)\b/i,
  ],
  [
    "Furniture",
    /\b(?:furniture|furnishings|meubles?|mobilier|ébénisterie|millwork|cabinetry)\b/i,
  ],
  [
    "Property care",
    /\b(?:building repairs?|building maintenance|property maintenance|facility maintenance|handyman|carpentry|maintenance (?:de |des )?bâtiments?|menuiserie|réparation de bâtiments?|entretien immobilier|building renovations?|entretien (?:des |de )?(?:immeubles?|bâtiments?)|rénovation intérieure)\b/i,
  ],
] as const;
export const serviceFit = (text: string) =>
  subjects.find(([, rx]) => rx.test(text))?.[0];
