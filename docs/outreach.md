# Outreach operations

Open /admin/opportunities with a management account. The home alert counts unseen tender references on that browser. Marking them seen affects that browser only.

## Discovery

CanadaBuys open tender notices are refreshed every 12 hours while production runs. The Québec SEAO connector independently refreshes the latest weekly open data every 24 hours. HTTP 403 pauses a source for 12 hours. Other failures retry after 15 minutes. Failed sources are hidden until the next successful check. Results are suggestions based on English and French title keywords. Verify the notice reference, deadlines, technical requirements and service location with the buyer. Some notices are supply only. Buyer details are for the procurement process only.

For an additional authorized directory, set FMD_APPROVED_OPPORTUNITIES_FILE to a readable, private JSON file on the server. Supply an array of up to 5,000 entries under 2 MB. Use stable unique IDs. Example using synthetic data

    [{"id":"demo-1","name":"Example Office","type":"Property manager","region":"QC","location":"Montréal","fit":"Door repairs","signal":"Seeking quotes","source":"Authorized directory","businessEmail":"office@example.invalid","businessPhone":"5145550100"}]

The directory has no automatic connection to email delivery.

## Permission and release

Customers can opt in separately in portal communication preferences or by checking the optional promotional-email box on the guest booking form. The service-contact checkbox does not subscribe anyone. A saved booking without the promotional checkbox is not eligible. Each consent is timestamped and tied to the submitted email and selected language; an eligible recipient appears in Drafts with the consent source and date. Review each person and the full bilingual message before sending or scheduling. Guests do not need an account. Unsubscribe requests immediately suppress future invitations.

Before activating, review the signup disclosure and public contact information with the business owner. The footer uses the published business mailing address: 10158 Rue Berri, Montreal, Quebec H3L 2G6, Canada. Set FMD_MARKETING_POSTAL_ADDRESS only when an authorized replacement address should appear. Configure FMD_MARKETING_RESEND_KEY with a dedicated sending-only secret for the verified fixmydoor.ca sender. Keep keys out of chat and source control. Verify SPF, DKIM, DMARC, provider suppressions and the unsubscribe endpoint with a controlled mailbox. Keep FMD_APPROVED_OUTREACH unset until owner approval and sender readiness. Set it to true only for the intended live service. Remove it to pause. Pausing leaves scheduled invitations on file. Cancel unwanted reservations before restarting.

The launch limit is 50 claims in a rolling 24 hours. Each recipient has a one-time reservation including known Gmail aliases. Cancellations, failed sends and expired reservations stay reserved. No automatic resend after a provider error. Check provider logs for uncertain outcomes. Provider acceptance does not establish delivery or inbox placement. Addresses shared across unrelated accounts or aliases can represent the same person. The dashboard shows the latest 200 eligible contacts. This is a limited rollout, not a bulk campaign infrastructure.

Source: https://open.canada.ca/data/en/dataset/6abd20d4-7a1c-4b38-baa2-9525d0bb2fd2 . Contains information licensed under the Open Government Licence – Canada.

## Local leads

Choose a province and source in Local leads. Pending requests and new technician applications are limited to the newest 200 per list across Canada before filtering. Respond to those specific requests in their own workflows. The Job Bank link opens an external employer tool for recruitment. It does not import applicant profiles.

The production worker checks partner sites at 06:00 Montréal time, even when management is offline. Startup catches up once for the current service day. A database claim prevents duplicate runs across restarts. Interrupted runs become eligible after 15 minutes. Only the latest partner snapshot is served. A website check is separate from the posting date of a service request. A supplier registration page alone does not indicate a job or permission to email.

Open **Local leads → To reply**. Pending service requests and new technician applications use their existing protected reply flow. For a vendor enquiry, check the original source and its conditions. Open **Review enquiry → Take this enquiry → Open draft in email**. Send through the authorized work mailbox only for the stated purpose. Choose **Mark as sent** after sending, or **Release unsent draft** to hand it back. This is a manual status, without provider confirmation. Reservations are shared across managers and keyed to the business inbox. They remain held until the manager records the outcome. Public research never calls the campaign or service email sender.

Use **Source only** for opportunities requiring a form, portal or manual verification. The regional gap list counts available drafts with a specific province. National networks are shown when filtering but cannot establish local coverage. On-site service currently covers Montréal. Limit other regions to future recruitment or eligible video advice. Marketing stays in Drafts with separate consent and activation controls.

### Extended web search

The server can also run 78 [Brave Web Search](https://api-dashboard.search.brave.com/documentation/services/web-search) queries each day, one per region, language and audience. This is optional. First confirm the plan permits the expected request volume and retention of result links and that any charges are authorized. Configure the server-only secret `FMD_BRAVE_SEARCH_KEY` and set `FMD_DAILY_WEB_SEARCH=true` only on the intended production service. Leave it unset to disable provider calls. No account or service information goes into the regional queries. The API key stays on the server.

The backend displays up to 80 original links requiring review, excluding known imports, tracked websites and recent matches. It does not fetch arbitrary returned URLs. A search hit does not prove location, need, publication date, permission or an open request. Read each source and check its posting date, availability, service fit and allowed reply method. Unverified matches never contribute to the ready inbox count. No result snippets, individual profiles or contact lists are imported from search. The daily scan status shows completed queries, including partial runs. The provider stops on quota or authentication errors.

## Optional PC research reports

The separate local Codex schedule can still produce supplementary research reports. The production worker does not depend on a PC or import. Its research target is 20 fresh, verifiable public listings across all ten provinces and three territories, with up to 80 report entries. This is a target, not a promise: report fewer results when the sources do not support 20, and never invent or pad leads. The report is saved to Documents and can be imported under Local leads > Listing search & imports. Public listings remain separate from the promotional email audience.

Reports contain up to 80 objects with province or territory, kind (home, business or trade), city, need, date (YYYY-MM-DD) and original HTTPS url. Use non-identifying summaries only. Check source publication dates, current status, service coverage and permitted response channels. Links repeat only once after removal of common trackers and fragments. Reports and review decisions are retained in the management audit table. Results age out of the view after 14 days. The page shows new public listings imported today against the 20-listing research target; this is not a count of people who may be emailed.

Review reply saves the approved text for a manual response at the original source. An approval never subscribes a person or queues marketing. Email campaigns use the separate Drafts tab with explicit opt-in and sender readiness checks. Drafts shows the eligible opted-in audience against a 20-contact planning target; it cannot promise 20 contacts daily. Public contact details are not harvested or added to email campaigns. Marketing can be scheduled or sent only after a manager reviews and approves each recipient and message. Provider acceptance does not guarantee inbox placement.
