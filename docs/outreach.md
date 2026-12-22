# Outreach operations

Open /admin/opportunities with a management account. The home alert counts unseen tender references on that browser. Marking them seen affects that browser only.

## Discovery

CanadaBuys open tender notices are refreshed every 12 hours while production runs. A failed refresh retries after 15 minutes. Results are suggestions based on English and French title keywords. Verify the notice reference, deadlines, technical requirements and service location with the buyer. Some notices are supply only. Buyer details are for the procurement process only.

For an additional authorized directory, set FMD_APPROVED_OPPORTUNITIES_FILE to a readable, private JSON file on the server. Supply an array of up to 5,000 entries under 2 MB. Use stable unique IDs. Example using synthetic data

    [{"id":"demo-1","name":"Example Office","type":"Property manager","region":"QC","location":"Montréal","fit":"Door repairs","signal":"Seeking quotes","source":"Authorized directory","businessEmail":"office@example.invalid","businessPhone":"5145550100"}]

The directory has no automatic connection to email delivery.

## Permission and release

Customers choose an interest and province in their portal communication preferences and explicitly accept email offers. A booking alone never qualifies. New opted-in accounts can be reviewed in Drafts. Use the language switch to see the corresponding list. Review each recipient and message, then approve the selection. Schedule shows the due time on your device and allows cancellation before dispatch.

Before activating, review the signup disclosure and public contact information with the business owner. In the Railway service variables, configure FMD_MARKETING_POSTAL_ADDRESS with a full postal address authorized for publication including Canadian postal code and FMD_MARKETING_RESEND_KEY with a dedicated sending-only secret for the verified fixmydoor.ca sender. Keep keys out of chat and source control. Verify SPF, DKIM, DMARC, provider suppressions and the unsubscribe endpoint with a controlled mailbox. Keep FMD_APPROVED_OUTREACH unset until owner approval and sender readiness. Set it to true only for the intended live service. Remove it to pause. Pausing leaves scheduled invitations on file. Cancel unwanted reservations before restarting.

The launch limit is 50 claims in a rolling 24 hours. Each recipient has a one-time reservation including known Gmail aliases. Cancellations, failed sends and expired reservations stay reserved. No automatic resend after a provider error. Check provider logs for uncertain outcomes. Provider acceptance does not establish delivery or inbox placement. Addresses shared across unrelated accounts or aliases can represent the same person. The dashboard shows the latest 200 eligible contacts. This is a limited rollout, not a bulk campaign infrastructure.

Source: https://open.canada.ca/data/en/dataset/6abd20d4-7a1c-4b38-baa2-9525d0bb2fd2 . Contains information licensed under the Open Government Licence – Canada.

## Local leads

Choose a province and source in Local leads. Pending requests and new technician applications are limited to the newest 200 per list across Canada before filtering. Respond to those specific requests in their own workflows. The Job Bank link opens an external employer tool for recruitment. It does not import applicant profiles.

The production worker checks an allowlist of supplier websites once per 24 hours per running process. Restarting resets the cache. A match means registration language appeared on the page. Check the source for actual demand, vendor requirements, service location and submission instructions. National networks appear in every region. Offer on-site work only where dispatch is available. Review opt-in drafts carries the region into the separate marketing audience. Directory entries, requests and job applications never grant marketing permission.

## Daily searches

The local Codex schedule runs on the configured PC at 07:30 local time. It searches public listings across ten provinces. Coverage depends on accessible results. Import the dated JSON report from Documents under Local leads > Daily search. This step keeps external search results outside production until a manager selects the report.

Reports contain up to 80 objects with province, kind (home, business or trade), city, need, date (YYYY-MM-DD) and original HTTPS url. Use non-identifying summaries only. Check source publication dates, current status, service coverage and permitted response channels. Links repeat only once after removal of common trackers and fragments. Reports and review decisions are retained in the management audit table. Results age out of the view after 14 days.

Review reply saves the approved text for a manual response at the original source. An approval never subscribes a person or queues marketing. Email campaigns use the separate Drafts tab with explicit opt-in and sender readiness checks.
