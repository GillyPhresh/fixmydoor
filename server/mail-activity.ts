type Event = { from?: string; last_event?: string; created_at?: string };
export function summarizeMail(rows: Event[], address: string) {
  const sender = address.trim().toLowerCase();
  const events = rows.filter(
    x =>
      sender &&
      (x.from || "")
        .toLowerCase()
        .replace(/^.*<([^>]+)>$/, "$1")
        .trim() === sender
  );
  const delivered = events.filter(x =>
    ["delivered", "opened", "clicked"].includes(x.last_event || "")
  ).length;
  const failed = events.filter(x =>
    ["failed", "bounced", "suppressed", "complained"].includes(
      x.last_event || ""
    )
  ).length;
  return {
    state: "connected",
    delivered,
    failed,
    pending: events.length - delivered - failed,
    latest: events[0]?.created_at ?? null,
    lastEvent: events[0]?.last_event ?? null,
  };
}
let cached:
  | { expires: number; data: ReturnType<typeof summarizeMail> }
  | undefined;
export async function mailActivity(refresh = false) {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { state: "unconfigured" };
  if (!refresh && cached && cached.expires > Date.now()) return cached.data;
  try {
    const result = await fetch("https://api.resend.com/emails?limit=100", {
      headers: { Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(5000),
    });
    if (!result.ok)
      return {
        state:
          result.status === 429
            ? "busy"
            : result.status === 403
              ? "restricted"
              : result.status === 401
                ? "unauthorized"
                : "unavailable",
      };
    const sender = (
      process.env.RESEND_FROM_EMAIL ||
      process.env.FROM_EMAIL ||
      ""
    ).replace(/^.*<([^>]+)>$/, "$1");
    const data = summarizeMail((await result.json()).data, sender);
    cached = { data, expires: Date.now() + 60000 };
    return data;
  } catch {
    return { state: "unavailable" };
  }
}
