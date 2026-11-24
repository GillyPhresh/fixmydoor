// Local development CLI. Only a fixed, public-facing brief can leave this machine.
import { pathToFileURL } from "node:url";
export const brief =
  "Review the design of a bilingual Montréal home-repair service directory. Cream #F7EFE4, brown #6B4423 and gold #D4A574, with real trade photography. Sections cover repairs, properties, commercial contracts, recurring maintenance, consultations, parts, recruitment and planned regional coverage. Suggest three actionable mobile-first improvements with keyboard equivalents. Consider optional user-controlled 3D only if it helps explain a practical repair. No animated entrance. Return text only; do not publish, contact anyone or use external integrations.";
export async function run(args, env = process.env, send = fetch) {
  if (env.NODE_ENV === "production" || env.RAILWAY_ENVIRONMENT_ID)
    throw Error("Local development only.");
  const [command, option] = args;
  if (command === "brief" && args.length === 1) return brief;
  const create =
    command === "create" && option === "--owner-approved" && args.length === 2;
  const read =
    command === "result" &&
    args.length === 2 &&
    /^[a-zA-Z0-9_-]{1,128}$/.test(option);
  if (!(create || read || (command === "verify" && args.length === 1)))
    throw Error(
      "Use brief, verify, result TASK_ID, or create --owner-approved after explicit approval of this billable run."
    );
  if (!env.MANUS_API_KEY?.trim())
    throw Error("Set MANUS_API_KEY in the local environment.");
  const headers = { "x-manus-api-key": env.MANUS_API_KEY.trim() };
  async function request(path, payload) {
    const response = await send("https://api.manus.ai/v2/" + path, {
      headers: {
        ...headers,
        ...(payload ? { "content-type": "application/json" } : {}),
      },
      method: payload ? "POST" : "GET",
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(30000),
      redirect: "error",
    });
    if (!response.ok) throw Error("Manus returned HTTP " + response.status);
    const data = await response.json();
    if (data.ok !== true) throw Error("Manus did not confirm the request.");
    return data;
  }
  if (create) {
    const r = await request("task.create", {
      title: "FixMyDoor mobile design review",
      agent_profile: "lite",
      share_visibility: "private",
      clear_connectors: true,
      message: { content: brief },
    });
    if (!r.task_id)
      throw Error(
        "Creation response missing its ID. Check Manus before retrying."
      );
    return { task_id: r.task_id };
  }
  if (!read) {
    const r = await request("user.me");
    if (!r.user_id) throw Error("Missing identity confirmation.");
    return "Authenticated";
  }
  const results = [];
  const seen = new Set();
  let cursor;
  do {
    const query = new URLSearchParams({
      task_id: option,
      order: "asc",
      limit: "100",
    });
    if (cursor) query.set("cursor", cursor);
    const r = await request("task.listMessages?" + query);
    for (const m of r.messages)
      if (
        m.type === "assistant_message" &&
        typeof m.assistant_message?.content === "string"
      )
        results.push(m.assistant_message.content);
    cursor = r.next_cursor;
    if (cursor && seen.has(cursor)) throw Error("Repeated pagination cursor.");
    seen.add(cursor);
  } while (cursor);
  return { assistant_messages: results };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    console.log(JSON.stringify(await run(process.argv.slice(2)), null, 2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : "Request failed.");
    process.exitCode = 1;
  }
}
