import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

// Reuse the same key and bytes if the provider accepted the first attempt
// but the response was lost. Never retry a permanent sender/configuration error.
export async function postTransactionalEmail(
  key: string,
  message: object,
  request = fetch,
  pause: (ms: number) => Promise<void> = wait,
  idempotencyKey:string=randomUUID()
) {
  const headers = {
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
    "Idempotency-Key": idempotencyKey,
  };
  const body = JSON.stringify(message);
  for (let attempt = 0; ; attempt++) {
    let delay = 750;
    try {
      const response = await request("https://api.resend.com/emails", {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(10000),
      });
      const result = { status: response.status, body: await response.text() };
      if (attempt || ![408, 429, 500, 502, 503, 504].includes(result.status))
        return result;
      const retryAfter = response.headers.get("retry-after");
      if (retryAfter) {
        const ms = Number(retryAfter) * 1000;
        if (!Number.isFinite(ms) || ms > 3000) return result;
        delay = Math.max(delay, ms);
      }
    } catch (error) {
      if (attempt) throw error;
    }
    await pause(delay);
  }
}
