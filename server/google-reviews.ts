import { randomUUID } from "node:crypto";
import { GOOGLE_PLACE_ID, type GoogleReviewPage } from "../shared/google-reviews";

// Only issue opaque continuations for pages returned by the verified location.
export function reviewFeed(env = process.env, request = fetch) {
  const pages = new Map<string, { token?: string; result?: Promise<GoogleReviewPage> }>();
  let expires = 0;
  let access: Promise<string> | undefined;
  const location = env.GOOGLE_BUSINESS_LOCATION || "";
  const match = /^accounts\/\d+\/(locations\/\d+)$/.exec(location);
  const { GOOGLE_BUSINESS_CLIENT_ID: client_id, GOOGLE_BUSINESS_CLIENT_SECRET: client_secret,
    GOOGLE_BUSINESS_REFRESH_TOKEN: refresh_token } = env;

  async function json(url: string, init: RequestInit) {
    const res = await request(url, { ...init, redirect: "error", signal: AbortSignal.timeout(4500) });
    if (!res.ok) throw new Error("Reviews unavailable");
    return res.json();
  }

  async function authorize() {
    const auth = await json("https://oauth2.googleapis.com/token", {
      method: "POST", body: new URLSearchParams({ client_id: client_id!, client_secret: client_secret!,
        refresh_token: refresh_token!, grant_type: "refresh_token" })
    });
    if (!auth.access_token) throw new Error("Authorization unavailable");
    const bearer = "Bearer " + auth.access_token;
    const info = await json("https://mybusinessbusinessinformation.googleapis.com/v1/" + match![1] + "?readMask=metadata",
      { headers: { Authorization: bearer } });
    if (info.metadata?.placeId !== GOOGLE_PLACE_ID) throw new Error("Unexpected location");
    return bearer;
  }

  async function read(token: string | undefined, generation: number): Promise<GoogleReviewPage> {
    const query = new URLSearchParams({ pageSize: "3", orderBy: "updateTime desc" });
    if (token) query.set("pageToken", token);
    const headers = { Authorization: await (access ??= authorize()) };
    const data = await json("https://mybusiness.googleapis.com/v4/" + location + "/reviews?" + query, { headers });
    const reviews = (data.reviews ?? []).map((row: { reviewer?: { displayName?: string; isAnonymous?: boolean };
      starRating: string; comment?: string; createTime: string }) => ({
      author: !row.reviewer?.isAnonymous && typeof row.reviewer?.displayName === "string" ? row.reviewer.displayName : "",
      stars: ["", "ONE", "TWO", "THREE", "FOUR", "FIVE"].indexOf(row.starRating),
      text: typeof row.comment === "string" ? row.comment : "",
      date: row.createTime
    })).filter((r: GoogleReviewPage["reviews"][number]) => r.stars > 0 && Number.isFinite(Date.parse(r.date)));
    if (generation === expires && data.nextPageToken && data.nextPageToken !== token) {
      const next = randomUUID();
      pages.set(next, { token: data.nextPageToken });
      return { reviews, next };
    }
    return { reviews };
  }

  return async (cursor = ""): Promise<GoogleReviewPage | null> => {
    if (!match || !client_id || !client_secret || !refresh_token) return null;
    if (Date.now() >= expires) {
      expires = Date.now() + 300000;
      pages.clear();
      pages.set("", {});
      access = undefined;
    }
    const page = pages.get(cursor);
    if (!page) return null;
    try {
      return await (page.result ??= read(page.token, expires));
    } catch {
      return null;
    }
  };
}
