import test from "node:test";
import assert from "node:assert/strict";
import { emailService } from "../server/email.ts";
import { instant } from "../shared/appointment.ts";

test("remote notices link only to the private visit and separate customer notes in both languages", async t => {
  const captured = [];
  t.mock.method(emailService, "canSendEmail", () => true);
  t.mock.method(emailService, "sendEmail", async message => { captured.push(message); return true; });
  const call = {
    scheduledAt: new Date("2030-03-01T18:00:00Z"), durationMinutes: 20,
    meetingUrl: "https://meet.google.com/abc-defg-hij",
    customerSummary: "Customer note <script>unsafe</script>",
    outcome: "PRIVATE-MANAGEMENT-ONLY",
  };
  for (const mailLanguage of ["fr", "en"]) {
    const booking = {
      id: "fixture", name: "Test", email: "video@example.invalid", customerToken: "synthetic-private-token",
      timeZone: "America/Toronto", serviceProvince: "QC", repairType: "door-repair", mailLanguage,
      createdAt: new Date(),
    };
    for (const kind of ["confirmation", "reminder24", "reminder2", "completed"]) {
      await emailService.sendRemoteConsultationNotice(booking, call, kind, kind);
      const { html, text = "" } = captured.at(-1);
      assert.match(html, /\/track\/synthetic-private-token/);
      assert.doesNotMatch(html + text, /meet\.google\.com|PRIVATE-MANAGEMENT-ONLY|<script>unsafe/);
      assert.equal(html.includes("Customer note"), kind === "completed");
    }
  }
  assert.equal(captured.length, 8);
  assert.equal(new Set(captured.map(m => m.subject)).size, 8);
});

test("video slots reject repeated and missing local times and preserve half-hour offsets", () => {
  assert.ok(Number.isNaN(+instant("2027-03-14T02:30", "America/Toronto")));
  assert.ok(Number.isNaN(+instant("2027-11-07T01:30", "America/Toronto")));
  assert.equal(instant("2027-01-04T10:00", "America/St_Johns").toISOString(), "2027-01-04T13:30:00.000Z");
});
