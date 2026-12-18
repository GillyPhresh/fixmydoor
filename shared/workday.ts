export function dayKey(date: Date, zone: string) {
  const pieces = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"]
    .map(key => pieces.find(p => p.type === key)?.value)
    .join("-");
}
export function visitClock(value: string, zone?: string | null) {
  if (!zone) return "Appointment time zone unavailable";
  try {
    return (
      new Intl.DateTimeFormat("en-CA", {
        timeZone: zone,
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
      }).format(new Date(value)) +
      " (" +
      zone +
      ")"
    );
  } catch {
    return "Appointment time zone unavailable";
  }
}
export function taskState(t: { done: boolean; due: string }, today: string) {
  return t.done
    ? "Completed"
    : t.due < today
      ? "Overdue"
      : t.due === today
        ? "Today"
        : "Upcoming";
}
export function noticeMatches(
  item: { state: string; billing: boolean },
  state: string,
  source: string
) {
  return (
    (source === "All" || source === (item.billing ? "Billing" : "Booking")) &&
    (state === "All" ||
      (state === "Attention"
        ? ["skipped", "failed", "queued"].includes(item.state)
        : item.state === state))
  );
}
// A point-in-time reminder. No estimated duration or client details leave the portal.
export function visitCalendar(id: string, when: string, now = new Date()) {
  const stamp = (date: Date) =>
    date.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  if (!/^[A-Za-z0-9_-]{1,48}$/.test(id)) throw new Error("Invalid visit ID");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FixMyDoor//Visits//EN",
    "BEGIN:VEVENT",
    "UID:" + id + "@fixmydoor.ca",
    "DTSTAMP:" + stamp(now),
    "DTSTART:" + stamp(new Date(when)),
    "SUMMARY:FixMyDoor service visit",
    "DESCRIPTION:Check the management portal for schedule updates.",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
