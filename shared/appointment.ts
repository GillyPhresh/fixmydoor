export const zones = [
  "Toronto",
  "Vancouver",
  "Edmonton",
  "Winnipeg",
  "Halifax",
  "St_Johns",
  "Regina",
  "Whitehorse",
  "Dawson_Creek",
  "Atikokan",
  "Blanc-Sablon",
  "Inuvik",
  "Cambridge_Bay",
  "Iqaluit",
  "Rankin_Inlet",
].map(city => "America/" + city);
export function zoneFor(province: string, existing?: string) {
  const cities: Record<string, string> = {
    BC: "Vancouver",
    AB: "Edmonton",
    MB: "Winnipeg",
    SK: "Regina",
    NL: "St_Johns",
    NS: "Halifax",
    NB: "Halifax",
    PE: "Halifax",
    YT: "Whitehorse",
    NT: "Edmonton",
    NU: "Iqaluit",
  };
  return existing && zones.includes(existing)
    ? existing
    : "America/" + (cities[province] || "Toronto");
}
export function local(date: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map(p => [p.type, p.value])
  );
  return (
    parts.year +
    "-" +
    parts.month +
    "-" +
    parts.day +
    "T" +
    parts.hour +
    ":" +
    parts.minute
  );
}
// Check each Canadian offset, including Newfoundland. Reject missing and repeated clock times.
export function instant(input: string, zone: string) {
  const wall = Date.parse(input + "Z");
  if (!Number.isFinite(wall)) return new Date(NaN);
  const matches = [];
  for (let minutes = 150; minutes <= 480; minutes += 30) {
    const candidate = new Date(wall + minutes * 60000);
    if (local(candidate, zone) === input) matches.push(candidate);
  }
  return matches.length === 1 ? matches[0] : new Date(NaN);
}
