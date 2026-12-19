export const tiers = [
  {
    id: "essential",
    name: "Home Essential",
    month: 1999,
    year: 19999,
    discount: 5,
    cap: 30,
  },
  {
    id: "premium",
    name: "Home Premium",
    month: 3999,
    year: 39999,
    discount: 10,
    cap: 60,
  },
  {
    id: "landlord",
    name: "Landlord Care",
    month: 7999,
    year: 79999,
    discount: 10,
    cap: 120,
  },
  {
    id: "commercial",
    name: "Commercial Care",
    month: 14999,
    year: 149999,
    discount: 12,
    cap: 225,
  },
] as const;
export type Tier = (typeof tiers)[number]["id"];
export type Rates = { id: Tier; month: number; year: number }[];
export const defaults: Rates = tiers.map(({ id, month, year }) => ({
  id,
  month,
  year,
}));
export function estimate(cents: number, recurring = true) {
  const card = Math.round(cents * 0.029) + 30,
    billing = recurring ? Math.round(cents * 0.007) : 0;
  return { card, billing, net: cents - card - billing };
}
export function memberSavings(tier: Tier, labour: number, used: number) {
  if (
    ![labour, used].every(
      n => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647
    )
  )
    throw Error("Invalid cents");
  const plan = tiers.find(t => t.id === tier)!;
  return Math.min(
    Math.max(0, plan.cap * 100 - used),
    Math.round((labour * plan.discount) / 100)
  );
}
export const presets = [
  ["Door repair", "Réparation de porte", 30],
  ["Door installation", "Installation de porte", 40],
  ["Furniture assembly", "Montage de meubles", 30],
  ["Furniture restoration", "Restauration de meubles", 0],
  ["Home repair", "Réparation résidentielle", 30],
  ["Emergency call-out fee", "Frais de déplacement urgent", 0],
  ["Remote consultation", "Consultation à distance", 100],
  ["Commercial agreement", "Contrat commercial", 0],
] as const;
