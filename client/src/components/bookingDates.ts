export function preferred(value?: string | null, fr = false) {
  if (!value) return fr ? "Flexible" : "Flexible";
  const match = /^(\d{4}-\d\d-\d\d)(.*)$/.exec(value);
  if (!match) return value;
  const date = new Date(match[1] + "T12:00:00Z");
  return Number.isFinite(+date)
    ? date.toLocaleDateString(fr ? "fr-CA" : "en-CA", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
      }) + match[2]
    : value;
}
export function submitted(value?: string | Date | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isFinite(+date)
    ? date.toLocaleDateString("en-CA", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "Unavailable";
}
