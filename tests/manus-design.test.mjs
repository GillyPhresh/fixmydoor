import assert from "node:assert/strict";
import test from "node:test";
import { run, brief } from "../scripts/manus-design.mjs";
const env = { MANUS_API_KEY: "synthetic" };
const reply = data => Response.json({ ok: true, ...data });
test("creation requires explicit per-run approval and a local environment", async () => {
  const never = () => assert.fail("outbound call");
  for (const args of [
    ["create"],
    ["create", "--owner-approved", "file"],
    ["result", "../bad"],
  ])
    await assert.rejects(run(args, env, never));
  await assert.rejects(
    run(
      ["create", "--owner-approved"],
      { ...env, NODE_ENV: "production" },
      never
    )
  );
  await assert.rejects(
    run(
      ["create", "--owner-approved"],
      { ...env, RAILWAY_ENVIRONMENT_ID: "stage" },
      never
    )
  );
});
test("approved mock creation sends only the public brief to a private unconnected task", async () => {
  const result = await run(
    ["create", "--owner-approved"],
    env,
    async (url, init) => {
      assert.equal(url, "https://api.manus.ai/v2/task.create");
      assert.equal(init.redirect, "error");
      assert.equal(init.method, "POST");
      const body = JSON.parse(init.body);
      assert.equal(body.share_visibility, "private");
      assert.equal(body.clear_connectors, true);
      assert.equal(body.agent_profile, "lite");
      assert.deepEqual(body.message, { content: brief });
      return reply({ task_id: "synthetic-id" });
    }
  );
  assert.deepEqual(result, { task_id: "synthetic-id" });
});
test("results paginate and extract assistant text only", async () => {
  let calls = 0;
  const result = await run(["result", "sample"], env, async url => {
    calls++;
    const q = new URL(url).searchParams;
    assert.equal(q.get("task_id"), "sample");
    assert.equal(q.get("cursor"), calls === 1 ? null : "next");
    return reply({
      messages: [
        {
          type: "assistant_message",
          assistant_message: { content: "review " + calls },
        },
        { type: "user_message" },
      ],
      next_cursor: calls === 1 ? "next" : "",
    });
  });
  assert.deepEqual(result.assistant_messages, ["review 1", "review 2"]);
});
test("error output excludes provider body and credentials", async () => {
  await assert.rejects(
    run(
      ["verify"],
      env,
      async () => new Response("sensitive diagnostic", { status: 401 })
    ),
    { message: "Manus returned HTTP 401" }
  );
});
