type Reminder = {
  reminderAt?: string | null;
  appointmentTime?: string | null;
  status: string;
};
export function upcoming(r: Reminder, now = Date.now()) {
  const at = Date.parse(r.reminderAt || "");
  return (
    at > now &&
    !["COMPLETED", "CANCELLED"].includes(r.status) &&
    (!r.appointmentTime || Date.parse(r.appointmentTime) > now)
  );
}
export function regionalLanguage(
  city: string,
  province = "",
  preference?: string | null
): "en" | "fr" {
  if (preference === "fr" || preference === "en") return preference;
  const norm = (v: string) =>
    v
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase();
  return norm(city) === "MONTREAL" &&
    ["", "QC", "QUEBEC"].includes(norm(province))
    ? "fr"
    : "en";
}
