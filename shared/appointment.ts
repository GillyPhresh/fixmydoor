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
  if (existing) {
    try {
      new Intl.DateTimeFormat("en-CA", { timeZone: existing });
      return existing;
    } catch {
      // Use the province default for invalid or legacy abbreviations.
    }
  }
  return "America/" + (cities[province] || "Toronto");
}
function localFormatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
}
export function local(date: Date, timeZone: string, formatter = localFormatter(timeZone)) {
  const parts = Object.fromEntries(
    formatter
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
// Resolve a local appointment in any IANA zone. Reject missing and repeated
// clock times at daylight-saving transitions rather than silently moving it.
export function instant(input: string, zone: string) {
  const wall = Date.parse(input + "Z");
  if (!Number.isFinite(wall)) return new Date(NaN);
  const matches = [];
  let formatter;
  try {
    formatter = localFormatter(zone);
  } catch {
    return new Date(NaN);
  }
  for (let minutes = -14 * 60; minutes <= 14 * 60; minutes += 15) {
    const candidate = new Date(wall + minutes * 60000);
    if (local(candidate, zone, formatter) === input) matches.push(candidate);
  }
  return matches.length === 1 ? matches[0] : new Date(NaN);
}
