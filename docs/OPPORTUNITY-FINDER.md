# Opportunity Finder

Staff open `/admin/opportunities` from the operations dashboard. The browser uses the same-origin staff session to query `GET /api/admin/opportunities`. It refreshes once a minute while the tab is visible.

The optional server variable `FMD_APPROVED_OPPORTUNITIES_FILE` identifies a read-only JSON export from an owner-approved business source. Store it outside public assets and Git. Verify the source's licence, attribution and permission for this use before configuring it. Supply organization-level information only.

The document contains an array of records with string fields `id`, `name`, `type`, `location`, `region`, `fit`, `signal` and `source`. Use a stable source-qualified ID and include the publication name or reference in `source`. Publish updates by replacing the complete file atomically. The reader accepts up to 5,000 records and 2 MB.

The response includes `configured`, up to 100 matching records under `opportunities`, and the total match count for a configured feed. Search supports `q`, `region` and `serviceFit`. An unconfigured source produces an explicit empty state. A configured source that fails validation or cannot be read returns HTTP 503. The daily worker reads this file independently of directory searches. See [outreach operations](outreach.md) for review and scheduling details.

For regional matching, an approved record may include `serviceRegion` with a Canadian province code, city, optional three-character postal prefix (`fsa`), and category (`ASSEMBLY` or `MAINTENANCE`). The finder prioritizes leads with current local operating capacity. Unmapped records require staff review. An eligibility match does not verify a bid deadline, award, contracting licence or buyer requirements.

## Vendor enquiry evidence

Keep the source URL on the organization's own HTTPS domain. A role email can be shown for vendor enquiries only when the approved record documents an explicit invitation, a recent verification and an expiry. The worker supports up to 200 qualifying records per snapshot. Any approved records beyond this limit remain searchable. Use exact province codes or Canadian province names. Keep names, residences and individual email addresses out of this file. A synthetic example follows.

```json
[{
  "id":"example-001",
  "name":"Example Housing",
  "type":"Condo",
  "region":"QC",
  "location":"Montréal",
  "fit":"Door maintenance",
  "signal":"Vendor questions invited",
  "source":"https://example.ca/vendors",
  "businessEmail":"vendors@example.ca",
  "invitation":{
    "purpose":"VENDOR_ENQUIRIES",
    "verifiedOn":"2026-12-24",
    "expiresOn":"2026-12-31",
    "evidence":"Vendor questions invited by email"
  }
}]
```

A record that is older than 14 days or past the start of its expiry date in UTC loses email eligibility. Verify actual permission before importing. Never use a fictitious verification date. No record from this file grants permission for marketing. The daily worker also checks known public partner pages using source-specific invitation text and role addresses. It never treats public search snippets, ordinary footers, or portal-only contact details as an invitation to email.
