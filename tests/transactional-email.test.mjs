import test from "node:test";
import assert from "node:assert/strict";
import { postTransactionalEmail } from "../server/transactional-email.ts";

for (const first of [429, 503, "disconnect", 403, 400, 200]) {
  test("Resend delivery after " + first, async () => {
    const calls = [];
    const retry = [429, 503, "disconnect"].includes(first);
    const result = await postTransactionalEmail(
      "synthetic",
      { subject: "Test" },
      async (_, options) => {
        calls.push(options);
        if (calls.length === 1 && first === "disconnect")
          throw new TypeError("offline");
        return new Response("{}", { status: calls.length === 1 ? first : 200 });
      },
      async () => {}
    );
    assert.equal(result.status, retry ? 200 : first);
    assert.equal(calls.length, retry ? 2 : 1);
    assert.ok(calls[0].headers["Idempotency-Key"]);
    assert.equal(
      calls[0].headers["Idempotency-Key"],
      calls.at(-1).headers["Idempotency-Key"]
    );
    assert.equal(calls[0].body, calls.at(-1).body);
  });
}
