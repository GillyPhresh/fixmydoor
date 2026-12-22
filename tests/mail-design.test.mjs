import { test } from "node:test";
import assert from "node:assert/strict";
import { bookingMail, localStamp } from "../server/mail-design.ts";
import { offerPreview } from "../server/offer-mail.ts";
const base = "https://example.invalid",
  contact = "booking@example.invalid";
const b = {
  name: "Jo <script>",
  repairType: "Door alignment",
  message: '<img onerror="bad">',
  customerToken: "private",
  serviceProvince: "QC",
  id: "a123456",
  preferredDate: "2027-01-05",
  createdAt: "2026-12-21T22:59:52Z",
  status: "PENDING",
};
test("receipt and date-only preference use the service clock across seasons", () => {
  assert.match(localStamp(b.createdAt, "QC"), /5:59.*Toronto/);
  assert.match(
    localStamp("2026-07-01T01:05:00Z", "BC"),
    /Jun.*30.*6:05.*Vancouver/
  );
  assert.match(localStamp("2026-07-01T01:05:00Z", "NL"), /10:35.*St_Johns/);
  assert.match(localStamp(b.createdAt, "QC", "America/Halifax"), /Halifax/);
});
test("payment instructions, reference and private link survive text-only inboxes", () => {
  const v = bookingMail(
    b,
    { kind: "full", cents: 15900 },
    "new",
    base,
    contact
  );
  for (const text of [v.text, v.html]) {
    assert.match(text, /Payment incomplete.*159\.00/);
    assert.match(text, /January 5, 2027/);
    assert.ok(text.includes(base + "/track/private"));
    assert.doesNotMatch(text, /instagram|technician-application/);
  }
  assert.doesNotMatch(v.html, /<img onerror|<script>/);
  assert.match(v.subject, /Payment incomplete/);
  const staff = bookingMail(
    b,
    { kind: "advance", cents: 4900 },
    "admin",
    base,
    contact,
    base + "/admin"
  );
  assert.match(staff.html, /Inspection deposit unpaid/);
  assert.doesNotMatch(staff.html, /track\/private/);
});
test("paid, processing, enquiry, cancellation and unknown never solicit a second payment", () => {
  for (const kind of [
    "paid",
    "processing",
    "review",
    "quote",
    "closed",
    "unknown",
  ]) {
    const v = bookingMail(b, { kind }, "new", base, contact);
    assert.doesNotMatch(v.html, /Review and pay|Payment incomplete/);
  }
  const fr = bookingMail(
    {
      ...b,
      mailLanguage: "fr",
      status: "CONFIRMED",
      appointmentTime: b.createdAt,
    },
    { kind: "balance", cents: 12000 },
    "status",
    base,
    contact
  );
  assert.match(fr.text, /Solde à payer/);
  assert.match(fr.html, /Rendez-vous confirmé/);
});
test("campaign previews use public links only and current plan terms", () => {
  for (const fr of [true, false]) {
    const h = offerPreview(base, contact, fr);
    for (const name of [
      "Home Essential",
      "Home Premium",
      "Landlord Care",
      "Commercial Care",
      "technician-application",
      "request-a-repair",
      "instagram.com",
      "services/recurring",
    ])
      assert.ok(h.includes(name));
    assert.doesNotMatch(h, /\/track\/|pay-service|\/admin|customerToken/);
  }
});
