# Engineering status

## Project gallery

The About page now opens `/projects`. The original `/#before-after` bookmark opens the same bilingual gallery. Published gallery images appear separately from service examples. Run `node tests/projects-layout.mjs` against the local preview to check navigation and the photo viewer.

## Mobile and desktop section checks

Run `node tests/section-navigation.mjs` after the production build. The local browser sweep uses a simulated manager, empty lists and deliberately unavailable endpoints. It checks the mobile menu, password dialog dismissal, admin navigation without full document loads, browser errors and page width. It covers 33 management destinations and 17 public or portal routes at 360 and 1366 pixels. It does not submit real forms or exercise every action within a section.

Management links and search keep the navigation shell mounted. Filtered booking requests select workflow fields first and fetch full records for the current page in the same database transaction. Commercial search cancels superseded requests before dispatch during rapid typing.

## Navigation performance

Public booking and management navigation reuse the loaded application. Management rechecks the session when changing sections and requests current data in parallel. Checkout, portal links and tracking links retain native navigation. Run `node tests/navigation-speed.mjs` after building to check browser history, document loads and session checks on mobile and desktop with synthetic data and a 150 ms server delay.

## Invoice and email design · December 29, 2026

InvoiceSheet and the shared mail card use the compact official logo and a consistent mobile layout. Invoices show the outstanding balance, payment history and itemized quantities. Guest print views hide payment controls. Billing notices distinguish refunds, payments received and balances due. Materials requests label proposed costs separately.

Local Chromium checks covered 60 email layouts from 320 to 1440 px and invoice screens at 320, 390 and 1366 px, including French and print styles. Fixtures use simulated delivery. To reproduce, run the production build followed by `node --import tsx tests/mail-layout.mjs` and `node --import tsx tests/recovery-layout.mjs`.

## Remote consultation experience · December 27, 2026

Guests can book a 20-minute assessment at /request-a-repair?visit=remote. The service catalogue controls the CAD price. Suggested weekday call times are 9 a.m., 11 a.m., 1 p.m. and 3 p.m. Montréal time for the next 60 days. Guests see the times in their chosen zone. A preference does not reserve the time. One shared consultation calendar prevents overlapping calls. Management can choose another agreed time in the customer’s zone.

Open Service management → Consultations, select the request and check the Stripe receipt. Create a unique Google Meet link in the company account, paste it and confirm the appointment. Unsettled, manual, test and refunded payments do not unlock a meeting. The private tracking page shows Join consultation. Rescheduling is free when both the current and new times are at least 24 hours away. Management reviews cancellations and refunds. The notice queue replaces reminders after a move and skips missed reminders. Confirmation and eligible reminders at 24 hours and two hours link to the private booking page.

After the call, enter internal notes and a separate customer summary. Completing the session closes the appointment and removes the join link. Do not record calls by default. Use New quotation for additional work and issue a separate invoice after acceptance. Verify technician coverage before promising an on-site visit.

Local checks use synthetic bookings, simulated Stripe settlement, isolated mail capture and mobile, tablet and desktop browser sessions. They do not verify delivery to a real inbox, payment processing by a live card or attendance at an actual meeting. Promotional consent and review are separate from consultation notices. See [outreach operations](outreach.md) for the delivery settings.

## Opportunity Finder partner enquiries

In Admin → Opportunity Finder → Local leads, use To reply for individual enquiries. Check the published purpose, review the message and choose Take this enquiry. Open in Gmail or the device mail app, verify the sending account and send manually. Record Mark as sent only after sending. Release an unsent draft for another manager. The Sent view keeps the currently verified address visible without inviting a repeat enquiry.

Documents separates applications that require forms or attachments. Confirm eligibility and attach the files in the mail app. Source only includes portals and pages without a currently verified contact for this purpose. A partner page does not establish demand for work or permission to send advertising. Marketing opt-ins remain separate.

The daily directory refresh at 06:00 Montréal time checks reviewed role addresses in context. A directory rules revision rechecks pages while retaining that day’s web search budget and results. Check the aggregate Opportunity scan ready log and run tests/opportunity-worker.test.mjs plus tests/outreach-layout.mjs against an isolated build.

## National intake, job verification and staff billing

Guest service requests and technician applications are open in all provinces and territories. Unstaffed requests wait for coverage review. Keep the Montréal default assignment local and retain service-specific video eligibility.

For phone and email intake use Admin → Add booking → Save request. For an agreed labour price, review the draft invoice, verify the billing email and issue the private Stripe link. Use itemized quotations for mixed work or materials. A draft collects no money and sends no message. Confirm settlement in invoice history.

Management must verify the service entrance pin in Dispatch. The assigned technician starts the job, takes an after-work photo and submits a current high-accuracy location. The server checks a 50 m radius and a maximum reported uncertainty of 30 m. It stores the distance, accuracy and pin timestamp with the photo reference. Browser location and camera inputs are evidence for review, not proof against tampering.

Field cash is limited to the exact purchase in a technician report with written customer consent and separate management approval. Require a receipt for that purchase and management reconciliation. Completion review enqueues a 14-day customer confirmation link. Earnings require a settled invoice, matching job evidence and explicit customer confirmation. Disputed or unanswered work remains on hold. Review existing jobs that lack evidence before rollout, and never backfill unverified approvals.

Run tests/national-layout.mjs after building the client. Set FMD_INTAKE_BROWSER=1 for the local synthetic intake and invoice browser checks. The additive SQLite migration is 20261224120000_job_completion_safety.

## Opportunity Finder release · December 26, 2026

The 06:00 Montréal worker checks supplier invitations, catches up after restarts and stores its latest shared review list using the existing audit records. Service requests and technician applications keep their authorized reply flow. Partner enquiries require a manager to reserve the inbox and send from their mail app. The worker only logs aggregate source counts and never initiates email. Live verification should check both Railway revisions, database health, access controls and the first production scan summary.

This code-only release keeps the staff Stripe payment flow from `4644f77`. No payment settings, schema, volumes or billing changes are included. Both environments have the optional Brave queries disabled. See [outreach operations](outreach.md) for provider requirements.

## Stripe Connect readiness

The management earnings page checks platform identity, Canadian currency, platform charges and payouts, and read access to connected accounts and transfers. It counts linked approved technicians separately. It cannot certify write access or successful payouts. Approved technicians can review their own verification on the earnings statement. Express accounts must match the stored technician ID, country and account ID. The read-only checks never register accounts or initiate funds movement.

Owner activation requires the Stripe platform profile and a dedicated restricted live key in the production fixmydoorservices service only. Use FMD_CONNECT_KEY as a raw value, with platform account read, connected accounts read/write, account links write and transfers read. No payout or transfer writes. Do not replace payment or subscription keys. Only an approved technician may request a hosted onboarding link. Verify a linked account through that technician's portal. Complete onboarding privately with Stripe. Readiness and transfer reconciliation do not send funds or verify bank arrival. To disable the integration, remove only the Connect variable and redeploy.


## Payments and rewards automation

- /admin?tab=earnings shows service receipts and paid subscription invoices in CAD. Net includes only verified Stripe charge balance transactions, after recorded service refunds and original charge fees. It excludes separate Billing fees, disputes, payouts, subscription refunds and other balance adjustments. Review Stripe for settlement totals. Every 15 minutes the worker retries missing fee data, eight records at a time. On access denial, review restricted key read permissions for Payment Intents, Charges and Balance Transactions, plus Invoices for billing. Never expose credentials to the client.
- Connect is optional. FMD_CONNECT_KEY enables existing Express onboarding and management reconciliation. Transfer matching searches the latest 100 destination transfers and requires one live CAD match with the job reference in metadata.job, the approved amount and no reversal. Confirmation reads the transfer again. This workflow never sends funds. Commission defaults to a 20% minimum on approved labour. Recheck the agreement before approval.
- /portal#portal-rewards shows referral credit. CA$10 accrues for each qualifying first linked fully paid completed job. Rates are based on completion date. A refunded source no longer qualifies. Past use offsets future credits. Credit applies up to CA$10 and 20% of labour per eligible repair. The higher of credit and plan savings applies. Declined, expired and voided offers release reserved credit. Pending fixed invoices reserve it until void. No cash redemption.
- Signed-in individual customers should book with their portal email. Guest checkout remains available at public rates. Automatic adjustments are made on fixed repairs or when a new CAD quote is sent with zero tax and no deposit agreement. Remote assessments and inspection advances are excluded from fixed discounts. Enter original labour amounts. Add [manual-discount] to internal notes for any custom reduction. Built-in draft promotions are detected separately. Review old drafts before sending. Existing invoices stay unchanged.
- Verification uses synthetic fixtures only. No schema changes. Both deployments follow main. Prior release 0404e69. Avoid rolling back a live credit ledger without reconciling issued offers.


## Batch N · Customer loyalty, referrals and membership benefits

Customers use /portal#portal-rewards. Management uses /admin?tab=rewards. Organization administrators can access benefits under invoices. Each three completed jobs with fully collected CAD invoices or each qualifying referral earns one written maintenance review request. Referral qualification requires a linked booking with the customer's code on the referred customer's first qualifying job. Guest bookings must first be linked to the customer. Matching phone or email and duplicate referrals are excluded. Only aggregate referral counts are shown. Each request uses one milestone, including declined requests. A completed review is a written response in the portal, with no cash or account credit. Eligibility is rechecked at approval and completion. Active unexpired plan members can estimate existing per-repair capped labour savings and request scheduling priority on pending bookings. Quote discounts and appointment changes still require management action. No plan prices, billing operations, integrations or database schema changed.

## Batch M · Earnings, commission and payout management

Management → Earnings & payouts (/admin?tab=earnings). Search by technician, invoice or job, filter by allocation month (Toronto) and stage. Completed, fully collected CAD jobs use agreed labour only and an editable whole percentage (20% initial suggestion). New approvals include invoice lines in the version check. Changed allocations are excluded pending review. Approval does not transfer money. Verify an existing Stripe transfer when Connect is configured, or record a completed full bank transfer per job using its unique reference. Keep bank proof separately. The system stores a reference digest and final four characters and cannot independently verify bank settlement. Technician statements show only their own approved amounts and milestones. No automated disbursement or provider changes.

## Batch L · Reminder review

Management → Work queue → Review push reminders (/admin?tab=queue&reminders=1). Seven days of eligible visits, planned local reminder times and credential-checked device counts. History shows up to 200 device sends in the last seven days. Weekly and daily summaries link to their first visit. Older notices may lack audience metadata. Needs review flags missing registrations with upcoming alerts, send failures, expired attempts and provider acceptance without a receipt after 15 minutes. A receipt records the browser posting a notification, not a person reading it. CEO and CTO can assign audited internal follow-ups. Automatic pushes are excluded from email retry. No new messaging providers or schema changes.

## Batch K · Dispatch and automatic appointment reminders

Work queue → Technicians → Dispatch & schedule shows assignment checks, technician responses and scheduled visits with local time. Live service checks appointments every 30 seconds. Monday at 05:00 covers the remaining Monday–Sunday schedule, each day at 05:00 covers that day, and preparation runs two hours before each visit. Summaries group by recipient and service time zone. The 15-minute sending window limits late alerts and permits retries. No manual timer is needed. Each device must enable push. Richard receives owner-assigned bookings, eligible approved technicians receive accepted scheduled assignments, and opted-in clients receive confirmed booking reminders. Existing email reminders stay separate. Test with synthetic registrations and a fake sender. Provider acceptance and device receipt are separate.

## Batch J · Payment review

Management → Payment review (/admin?tab=payments) lists CAD invoices in issued, partially paid and paid states. Deposit coverage uses recorded invoice payments against the agreed deposit and UTC due date. Deposit totals are included in invoice balances. Discrepancies flag mismatched recorded amounts, status conflicts, duplicate pending sessions or pending sessions on settled invoices, and invalid deposit amounts. Negative payment entries are credits. The refunds filter includes credits or attempts with recorded refunds. Billing history shows queue creation, attempts and provider acceptance where recorded. Failed or skipped notices may have been superseded. This view reads local records only and never retries a payment or message.

## Batch I · Quote pipeline

Open /admin?tab=pipeline for active requests with no linked quotation or consultation, quote expiry and accepted quotes without invoices. Intake older than 24 hours is highlighted. Verify manual amounts and customer associations first. Sent quotes expiring today through day seven use Toronto dates. Linked job status takes precedence over booking status when identifying finished work. CAD totals show face values before filters. Follow-up assignments share the executive Work Queue and never issue an invoice, accept a quote or notify a customer.

## Batch H · Account review

Management → Account review (/admin?tab=accounts) searches customer names, cities and invoice numbers. Active requests without a customer ID stay in Unlinked for manual verification. The account timeline includes linked requests, quotes, invoices and recorded payments with creation dates and current statuses. Outstanding CAD includes only positive remaining balances on issued or partially paid invoices. Toronto calendar dates define current, 1–30, 31–60 and 61+ days overdue. The directory totals reflect accounts matching the search. Review is read-only and requires management and compliance access.

## Batch G · Visit exceptions and follow-ups

Visit planner → Attention flags assignment and schedule gaps, confirmed visits past their start time, incomplete preparation within 24 hours and follow-ups due today or overdue in the service time zone. Follow-ups lists all unresolved tasks sorted by earliest due date. Search by CEO or CTO, city, customer, issue or action. Each visit supports one open item per type (parts, access, return visit). Record only internal operational details. Resolving a blocker unlocks the corresponding readiness check. Tasks persist across rescheduling and prevent final review until resolved. Return visits require separate scheduling through the booking workflow. Refresh to see the other manager’s edits. No messaging, billing or appointment mutations.

## Batch F · Visit planner

At /admin?tab=visits executives can browse confirmed and in-progress appointments by service-local date (initial date uses Toronto), search active visits, and track access, materials and staff preparation. Completed bookings have a separate closeout review for work, customer follow-up and billing with linked invoice shortcuts. Review completion is internal only. Uncheck any final step to reopen a review. Checklist revisions are recorded in AuditEvent, require a current booking and checklist version, and reset for a changed appointment. No outbound communications, payment updates, dispatch changes or new providers.

## Appointment confirmation

Management can select Richard per eligible Saint-Constant or Dollard-des-Ormeaux visit. Automatic assignment remains limited to Montréal. The server checks postal coverage, service restrictions, suspensions and a two-hour window before saving and queuing email together. The request screen displays conflicts inline and reads back uncertain saves without resending.

## Batch C · Canadian discovery and mobile preparation

Regional pages link to local services and render city or province metadata and breadcrumbs. Verify production with node --import tsx scripts/check-canada-seo.mjs. Executives can import a Search Console Pages.csv locally, prepare regional campaign messages and apply a valid offer to new draft line prices. Review all unit prices, re-enter tax and verify eligibility before saving. Referrals are attributed by code without cash rewards.

Technicians can opt into a single password-protected schedule snapshot on a personal device. Save online first, then bookmark /portal-offline.html or use the portal app shortcut. The read-only copy contains references, categories, times and saved status. No address, contact details or private API responses are cached. It locks when hidden and expires after 24 hours when reopened. A new copy replaces the old one. Remove it before sharing a device.

Android and iOS use installable web apps. For phone acceptance, install from Chrome on Android or Safari Share on iOS. Check rear camera and gallery selection, swipe days, save a test shift and reopen offline, then verify a consented test alert on a locked phone. Native store submission requires a separately signed build and developer accounts.


## Batch B management, growth and reliability

Business centre → Insights includes the regional tile map, customer directory, recent activity, login failures, daily snapshots after 07:00 Toronto and offer review. Quote prompts use creation age (72 hours) and current SENT status. Feedback uses the existing signed completion form. Portal prompts are in-app. Existing billing and appointment channels remain separate. Campaign links are for manual review and sharing. Referral and offer codes are untrusted booking annotations. Verify each request before setting a quoted price. No referral payments or automatic discounts.

Business centre → Security enables individual authenticator enrollment. Save all six recovery codes privately before leaving setup. Encrypted authenticators require the existing SESSION_SECRET. Plan re-enrollment before rotating that secret. Never paste codes or keys in tickets. Failed management sign-ins for recognized accounts appear in Insights. Login alert counts use the preceding 24 hours.

Search Console needs FMD_GSC_SERVICE_ACCOUNT with read access to sc-domain:fixmydoor.ca. The n8n digest uses the existing FMD_N8N_REPORT_KEY endpoint. Neither credential is provided by the repository. Review the verified Google Business Profile directly before publishing changes. Provider campaigns, WhatsApp and SMS remain off.

The fmd-reliability workflow can be run manually. Enable FMD_MONITOR=enabled as a GitHub repository variable for scheduled checks, subject to available runner minutes. It checks health and runs disposable restore tests. It has no access to production archives. Keep actual recovery verification under the separate storage and recovery procedure.


## Portal scheduling and commission review

Personal customers can add Canadian properties and print quotations. Open portals announce arrival transitions. Approved technicians can block device-local days for timed dispatch, see upcoming document expiries and view aggregate ratings. Existing assignments must be resolved first. Unscheduled offers still need a scheduling check.
Commission reporting uses the allocation month in Toronto and current approved splits. Entered costs are temporary. Payout approval is an internal audit record tied to the payment snapshot and never transfers money.


## Management workday

Business centre summary links filter the current report by device-local visits today, open tasks due through today in Toronto, and recent failed emails. Limits apply to the next 40 visits, 150 tasks and 100 notices per type. Managers can filter tasks by owner, email by delivery state and type, and confirmed visits by local day. Calendar downloads include a stable booking ID and UTC start without customer contact details. They do not sync, send invitations or change appointments.

## Responsive interface and service discovery

The public header includes bilingual service search with accent-insensitive matching. Public information cards, management sign-in, portal login and dashboard controls share a Bootstrap Sass layer. Selected-service bookings show a single step indicator. Password visibility is local to each sign-in form.

## Reminders and technician earnings

New confirmed booking updates schedule consented email reminders 24 and 2 hours before the appointment when at least 30 minutes remain before the reminder. Status and schedule changes cancel old reminders. Use the customer portal invoice print dialog to save a PDF.

In Money, the technician earnings section uses fully collected CAD jobs. Confirm eligible labour and agreed commercial terms per job before recording the reporting split. The editable 20% example does not initiate a payout. Reconcile records flagged after invoice changes.

## Business centre — December 18, 2026

Both managers can use /admin?tab=business to review monthly CAD payments, outstanding invoices, notice attempts, scheduled visits and shared tasks. The ledger excludes sandbox transactions. It does not represent bank deposits or profit.

Only new invoice issues and recorded payments and refunds enqueue transactional billing email. The worker checks for an active linked billing account and respects booking opt-outs. Review skipped notices manually. Use the overdue button for one reminder per invoice per seven days. No historical billing messages are backfilled.

The optional scripts/operations-digest.n8n.json workflow is inactive. On a trusted n8n host import it and bind HTTP Header Auth with X-FMD-Report matching a unique production FMD_N8N_REPORT_KEY of at least 32 random characters. Run manually and check counts before enabling the 08:00 Toronto schedule. It returns aggregate counts only and has no external recipients. Remove the key to disable access.


## Canada-wide technician marketplace · December 12

National intake and regional dispatch are implemented on the isolated `codex/fixmydoor-expansion-v1` branch. Customers can send requests from all 10 provinces and 3 territories with city and postal-area details. If no verified local capacity exists, the request is stored as an enquiry and no on-site appointment is promised. Technicians can apply from all 13 jurisdictions with service area, postal prefix, travel radius and requested service categories; applications remain pending staff screening. Staff control active regional coverage and qualification grants.

After a quote is accepted, dispatch ranks technicians by postal-area centroid distance and filters for approved account, active portal access, availability, current category and regional grant, service radius, unexpired qualifications, and conflicting pending offers. The closest eligible technician receives a time-limited offer; a decline or timeout offers it to the next eligible technician. Without a match, the job stays ready for staff. Distance is an approximate straight-line postal-area estimate, not road routing. Province-wide grants work for job access and completion.

Local verification on December 12: TypeScript, all 58 Node tests, Prisma generation and validation, production build, and seven Playwright scenarios passed. Chromium screenshots show the home, coverage, customer-request confirmation, technician application and regional staff controls at 375 px; tablet and desktop home layouts were also checked. Railway checks immediately before the homepage refresh confirmed that both `fixmydoorservices` and `fixmydoor-staging` source `GillyPhresh/fixmydoor@main` and were successful on `b285b4408a1378a5945128f29b881c5ec08af70d`. They keep separate production and synthetic staging volumes and credentials. Every `main` release must still be checked for matching full SHAs and successful health in both environments.

## Homepage and footer refresh · December 12

The public homepage follows the supplied service-directory reference: bilingual Canada-aware hero copy, a scrollable service-category rail, six real-photo service cards, and a five-item trust strip. The shared footer now uses the matching warm dark-brown style with service, company, contact, coverage, social and legal links. Existing official app mark and the approved licensed photo kit are retained. The responsive browser preview at 375, 768 and 1440 px showed no horizontal overflow, six service cards, five footer groups and no page errors; all service-card photos loaded. `corepack pnpm check` and `corepack pnpm build` passed. No database schema, booking, dispatch, payment, or messaging behavior changed. The website source rule sends the same `main` revision to production and isolated staging; verify both deployments after the release.

## December 6 regional service activation

The public coverage checker is at `/coverage`. Staff manage geographic service rules and compare demand with recruitment at `/admin/coverage`. The additive migration creates an empty coverage table and two nullable booking fields. No location is activated by migration. Staff review licensing, insurance and operating evidence before recording an activation. A matching approved, available technician must also hold a current grant. Suspensions override broader activations. Existing in-progress job completion and financial records are preserved. Synthetic Montréal activation and unsupported Toronto requests were exercised locally in Chromium at desktop and mobile sizes.


## December 5 reference design release

The public home, photographic service directory, repair wizard and role-specific workspaces use the owner’s December visual references. The booking form and dashboards use the existing Express authentication, booking, quotation, payment and attachment handlers. Example names, telephone numbers and balances from the boards are excluded. Public service coverage distinguishes Montréal operations from planned regions. The six-step wizard and customer, business, technician and operations interfaces passed local desktop and mobile Chromium checks with synthetic data. All 53 regression tests passed. The release adds no SQLite migration relative to the active staging revision eb033b9. The previous successful staging deployment is d763eced-e4ee-4025-9487-fa6bfccb6d9d. Production cutover depends on a verified production recovery point as documented in the transition guide.

## Service directory and Manus development integration

The local expansion directory at `/services` links to eight bilingual activity pages. Existing booking, sourcing and application routes handle requests. Commercial agreements, recurring plans and regional expansion are marked as in development. Local browser evidence is under `%USERPROFILE%/.codex/visualizations/2026/11/24/fixmydoor-divisions`. The official Manus v2 identity check passed. Paid design review is paused by owner decision. See `docs/MANUS-DESIGN.md` for the fixed brief, approval requirement and development CLI.

## Service landing page · owner review

The opt-in local preview at `/entrance.html` uses FixMyDoor service photographs and a two-field request form. The former motion-review bookmark opens the current design. See `docs/APEX-PREVIEW.md` for the browser checks and release scope.

## Revenue management · Phase 2B

Staff open **Invoices** and **Overview** at `/admin/commercial`. An accepted quotation is the single billable source for a job, remote consultation or maintenance occurrence. The invoice freezes its CAD-cent totals, recipient and itemized prices. Staff can edit a draft, record verified GST/QST registration and allocations, issue or void an unpaid invoice, or record a referenced offline receipt. The ledger rejects overpayments and duplicate receipt references. A signed seven-day customer link carries its token in a URL fragment. The invoice page removes the fragment, fetches customer-visible fields and supports browser printing.

A remote booking must have an accepted quotation before staff schedule it. Staff choose whether the invoice must be paid first. Property agreements store the approval reference, scope, interval, end date and agreed price. Generating one period creates its quotation and dispatch job in the same transaction. Recurrence stays anchored to the original day across short months. Open its quotation to invoice the occurrence. Staff initiate scheduling and billing.

The payment adapter is synthetic and requires test runtime or isolated staging plus a dedicated signing secret. Its events use timestamped HMAC verification, unique event IDs and transactional balance updates. Stripe merchant onboarding, hosted Checkout and external provider verification remain outstanding. For staging acceptance, load only the isolated staging credentials into the process and run `node scripts/verify-revenue-staging.mjs`. This creates synthetic records and exercises provider simulation without moving money. Production release remains separately gated.

## Commercial expansion · 2026-11-23

Phase 2 application commit `b5a457e1b0021f57ec73eeda08cff5e258e6d568` is running on isolated Railway staging, deployment `53248876-77fe-453d-b8d4-df125ed2bf96`. Live HTTPS tests verified that the Phase 1 synthetic quotation persisted after migration and that dispatch, eligibility, conflict rejection, suspension, private photo access and job completion passed. Local checks passed on Node 24.21.0, including TypeScript, Prisma validation, the production build and all 31 tests with desktop and phone browser coverage enabled. Production remains separately approval-gated.

Phase 1 commit `51f0795` ran on the existing isolated staging service as deployment `a3e7ab61-49ae-4436-9f0f-01003730d525`. Synthetic staff login, remote intake, property and customer linking, quotation creation, sending and acceptance passed over HTTPS. Anonymous access returned 401 with noindex, and robots.txt disallowed crawling. Previous isolated security deployment `bd56fe05-1509-479e-9ddf-d505b898ae59` remains the staging rollback reference. Preserve its volume when reverting the application.

Phase 2 adds the **Service delivery** section under `/admin/commercial`. Open an accepted quotation to create its job. Staff review technician profiles and document the category, geographic scope, evidence reference and expiry before assignment. Only assembly and general maintenance are dispatchable in this pilot. Qualification documents stay with the authorized custodian. Job photos use private SQLite storage and staff authorization. Staff can attach photos before closing a job. The customer tracking link shows only the explicitly entered completion summary for completed linked work. Completing a job records no payment or invoice.

The delivery migration adds five tables and associated indexes. Roll back the application independently of its additive schema. Preserve delivery records and private photographs for the next compatible deployment. Production release and data migration require separate authorization.

## Baseline

React/Vite + Express modular monolith, Prisma 4.16 + SQLite, Docker/Railway. Production main remains 025c5f9756aa8556af5a1a2a36e74fd0c3f33ddf. Work only in fixmydoor-p0-secure / codex/fixmydoor-security-p0. Original workspace and untracked runtime fixtures are preserved.

Phase 5.1 staging browser-tested revision: `a55d8a01e268a2cd78aef77c6c8c5d65a44598da`, deployment `488d9aea-a648-44bf-98e0-ccfefe176bc8` (SUCCESS). Phase 5.2 verified live recovery on `74313ebca5e4b4f0375b4a6a8d1140827596fb47`. The follow-up commit restores normal startup and records evidence. Project/environment/service IDs are in AGENTS.md. SQLite and private attachment BLOBs persist on the independent `/data` volume. The health JSON `environment: "production"` indicates `NODE_ENV`.

## Current milestone

Prepare security release candidate; production remains approval-gated. Node 24 upgrade, shared Express development API, photo upload race/preview fix, browser suite, release/incident/architecture docs implemented. Removed unused Vitest/debug tool dependencies. The release audit identified 14 high, 12 moderate and 2 low findings in the development/build dependency graph. Compatible patch updates and focused pnpm overrides are now recorded in the pinned pnpm 10 lockfile. Full and production audits both report zero advisories. The project pins pnpm 10.4.1; use `corepack pnpm` because the machine-wide pnpm 11 warns that it ignores the older `package.json#pnpm` configuration.

## Verified release evidence

- Dependency update locally verified: pinned-pnpm full audit and production audit both report 0/0/0/0/0 known advisories; typecheck, Prisma generation/validation and 16/16 tests pass. Node 24.22.3 host production build and Docker image build pass. The updated Docker image applies all 10 migrations and reports status up to date on a disposable SQLite database.
- The updated dependency build is deployed to isolated staging (`a55d8a0`, `488d9aea…`) and healthy with the SQLite database connected. Playwright passed all 5/5 tests on desktop 1440px, phone 375px and tablet 768px, covering language/navigation, bookings with and without a photo, admin, authorized attachment access, tracking privacy and invalid-upload containment. Synthetic staging only; no real messages were sent.
- 16/16 Node tests passed on host and Linux Node 24. The final worker regression used read-only mounts of updated tests/public files in the clean runtime image; the final Railway image built the committed worker changes.
- 5/5 Playwright tests passed against this staging revision: 1440 desktop, 375 phone, 768 tablet, navigation, French switch, real form requests with/without photograph, admin, tracking and failed-upload containment.
- 15 canonical routes and 8 aliases passed HTTP checks. Basic Auth, private-image denial without staff, robots and analytics/verification isolation passed.
- Staging restart retained six synthetic bookings, the same booking ID and private attachment SHA256. Startup logs show 10 migrations with none pending, completed compatibility check and healthy database.
- New Docker image inspection found no `/app/runtime`, uploads, env files, browser reports, or the two untracked synthetic SQLite/WAL fixtures. The image includes the full locked dependency tree; the full audit reports zero known advisories for that tree.

## Remaining release gates

Phase 5.7 real Cloudflare R2 synthetic recovery passed on 2026-11-22 UTC. `fixmydoor-staging-backups` is private Standard storage with United States jurisdiction and no custom domain. The disposable Node 24 runner uploaded and independently retrieved the encrypted fixture, verified ciphertext SHA-256, restored two filesystem media files and a private SQLite attachment, verified ten migrations, and passed SQLite integrity, foreign keys, tracking identifier and restored app checks. Cloudflare denied unsigned retrieval, writer retrieval and reader writes. Cloudflare returned HTTP 403 for an expired session while the valid control read passed. See [SECURITY-OPERATIONS.md](SECURITY-OPERATIONS.md) for the object key. Production backup authorization is pending. Final online-gate staging candidate `34091eda21961e57dd52dbca2cdeef1307d8e6a8` deployed successfully as `bc9430a0-fbd5-451a-824d-9b52f483ceb6` with the drill disabled.

Production backup preparation verified the existing R2 bucket as private Standard in Western Europe with no jurisdiction restriction or completed-object expiration. The Railway staging offline drill recovered committed WAL and media through a temporary maintenance startup. It measured a 2.978-second gate and a 10.2-second bracket between successful external health probes around cutover failures. Normal staging startup was restored and health and authenticated homepage returned HTTP 200. A separate 120 MiB local capacity drill took 97.7 seconds to capture and encrypt. The refreshed production settings plan contains only the three approved changes. Both revoked R2 staging parent credentials and a newly derived session returned HTTP 401. Local test-credential removal is pending because the shell action was blocked by automatic review. See [PRODUCTION-TRANSITION.md](PRODUCTION-TRANSITION.md) for the production execution and approval gates.

Phase 5.8 validated the split snapshot and seal on the Railway staging volume with a 120 MiB fixture. The Node 20 app was healthy in 2.682 seconds from wrapper start. Tar and encryption completed after health returned, and the external probe bracket was 9.352 seconds. The encrypted archive restored ten migrations and passed SQLite, booking, media and app checks. The authorized production procedure, EU destination proposal, section 17 worksheet and guarded retention review are in [PRODUCTION-TRANSITION.md](PRODUCTION-TRANSITION.md). Production access, provisioning, backup and independent recovery remain gated.

Phase 5.9 verified live production metadata at `29809266-fe37-4e27-abfa-e46ce5b2aa92`, GitHub `main` source `025c5f9756aa8556af5a1a2a36e74fd0c3f33ddf`, and Ready volume `9c9c26fd-c8c4-4a84-8ac2-ac698925a24e` mounted at `/data`. Read-only plan preview still contains only the three approved settings. The synthetic EU verifier is built and tested locally, with actual bucket provisioning and provider round-trip pending direct Cloudflare authorization. The active all-bucket UniEco admin token remains unchanged. Its consumers and last use are unverified. Staging remains on `bd56fe05-1509-479e-9ddf-d505b898ae59` at `34091eda21961e57dd52dbca2cdeef1307d8e6a8`.

The rebuilt exact production source passed the isolated Node 20 and Node 24 handoff with nine legacy migrations, unchanged schema on the second boot, committed WAL, restored media, and connected database health in 4.126 seconds. The legacy startup still invokes migrations, runtime compatibility and reminder/promotion sweeps. Verify production schema metadata and safe outbound controls under the maintenance authorization before restarting the service. No production data was accessed.

The separate recovery-only legacy bundle passed an isolated Docker rehearsal. It rejected a mismatched schema fingerprint, reached connected health in 1.723 seconds with the expected fingerprint, preserved the schema and migration history, and left a due reminder and missing client ID unchanged at startup. It sent no startup email and accepted one synthetic booking that produced exactly two mocked transactional messages. Hosted staging and production were left unchanged. EU bucket provisioning and the real synthetic provider round trip remain pending direct Cloudflare confirmation.

**Phase 5.7 online backup gate verified in staging.** On commit `4f50b329f17c8ca5af6b2454de4f9f5f24275c9f`, deployment `b1c640fe-e488-4dd4-948c-f59b6de068e1`, the isolated staging drill changed journal mode from delete to WAL, started serving, captured and reopened the CMS media gate, then passed encrypted restore, integrity, foreign keys, ten migrations and restored-app checks. The initial drill rejected non-WAL capture. Automated tests passed 25/25. Final Docker startup leaves the drill disabled. The owner reports Cloudflare is signed in, but browser sign-in does not establish an authorized staging bucket or scoped R2 S3 credentials. No real-provider object or production recovery point has been verified.

**Phase 5.6 real R2 destination remains unverified.** The dedicated staging and production bucket names, temporary credential scopes and synthetic acceptance command are ready. No Cloudflare credentials or provisioning approval are available. The isolated staging maintenance gate on `c96fea40167d0062fb66a5cdba3593a446444659` (deployment `71acefa4-8b38-4866-b4ce-3116e54003cf`) ran the encrypted SQLite and loopback S3 drill before the app started listening. Automated tests exercise duplicate suppression and process timeout. Daily capture while serving traffic still needs a tested application-wide write gate. The normal startup command is restored in the follow-up.

**Phase 5.5 external transfer passed against a loopback S3 fake in staging.** Deployment `419cfd0f-5e03-4e62-b35b-74e6ed91be5b` tested encrypted transfer, interrupted retry, independent retrieval and restored application checks. Full unit and integration suite passed 21/21. Real R2 credentials, retention and transfer are unverified. No suitable external bucket has been confirmed. Production requires owner approval for the private destination, custody, data scope and Node 24 maintenance method. The production settings preview remains confined to the three approved fields. See the [recovery runbook](SECURITY-OPERATIONS.md#external-backup-runner-and-independent-monitor).

**Phase 5.4 portable recovery passed in staging.** The encrypted SQLite/media artifact restored with integrity and foreign keys OK, ten migrations, and a successful restored-application smoke test. The production configuration plan still contains only the three approved settings. Production has no recovery point. See [the two backup paths](PRODUCTION-TRANSITION.md#phase-54-decision) and [the portable recovery runbook](SECURITY-OPERATIONS.md#independent-production-backup-approval-gate).

**Phase 5.3 production preparation is incomplete.** The owner approved the backup and configuration operations. Railway rejected the manual backup because the workspace lacks Pro backup entitlement. Read-back showed no recovery points and no schedules, so the prerequisite for applying the configuration was unmet. Production remains on main at `025c5f9`. The owner must resolve backup eligibility or amend the backup prerequisite. The security candidate remains `1dcd2ef30fce7338b8d9f62346b804f1aa754a71` on successful staging deployment `e765fa2f-e694-4641-b534-9dba0549bda9`. See [PRODUCTION-TRANSITION.md](PRODUCTION-TRANSITION.md) for the API error and scope.

**STAGING RECOVERY PASSED. PRODUCTION RELEASE GATED.** Deployment `9abd67e0-216a-4ef3-a2e2-693b16084b05` backed up and restored the actual staging SQLite schema in temporary storage with no change to its source database. Eight bookings, three attachments and ten migrations passed validation. The restored app passed tracking and media checks. Existing staging media was empty. Synthetic filesystem media, a committed WAL fixture, missing attachments and damaged copies were verified in rehearsal tests. The normal Docker startup was restored for the final candidate.

High / time-sensitive: read-only Railway inspection confirmed serving service `fixmydoorservices` remains on branch `main`, latest successful deployment `29809266-fe37-4e27-abfa-e46ce5b2aa92` at production commit `025c5f9756aa8556af5a1a2a36e74fd0c3f33ddf`, with `fixmydoor.ca` and `www.fixmydoor.ca` on port 8080 and the 500 MB `fixmydoorservices-volume` mounted at `/data` in `us-west2`. Effective deployment configuration uses Dockerfile builder/path `/Dockerfile`, `/api/health` timeout 300, one replica and ON_FAILURE/retries 10. The saved config API omits the timeout and restart fields, while `main:railway.json` supplies them. Before 2026-12-01 preserve those settings through the supported service settings/IaC workflow and review an exact plan. Staging has an independent 5 GB `/data` volume and is on a separate project. Do not merge until production migration is owner-approved. No production configuration was changed.

Critical owner release prerequisite: the production volume API reported no schedules or recovery points. Verify an authorized production backup, privately inventory legacy files, and review credential exposure before approving deployment. The read-only Railway IaC preview showed exactly three saved settings changes and no resource additions or removals. See [the production approval package](PRODUCTION-TRANSITION.md).

## Owner release decisions

Resolve Railway backup entitlement, then run the already approved sequence with fresh target and plan checks. Separately authorize independent database/media backup access, legacy inventory, evidence and provider review, and the application release. Confirm retention and recovery objectives. No confirmed customer incident is asserted.

## Next commercial milestone

Customer/contact/property relationships around existing Booking IDs; contact consent and audit events first, then Job/Appointment scheduling and quotations/invoices. See ARCHITECTURE.md. No payments, provider accounts or AI integrations are implemented in this mission.

## Expansion Phase 1 — commercial services

Implementation commit `92404e536d5d71683a67d88e4a801f787f60c798` on `codex/fixmydoor-expansion-v1` branches from security baseline `0d659c5`. Open **Service management** from the staff dashboard. From a booking, choose **Associate customer and property**, confirm the profile, then open **New quotation**. Staff can maintain multiple sites and see their booking and quotation histories. The public booking form supports remote consultation requests in English and French.

Local verification used an isolated Node 24 checkout and synthetic SQLite data. Prisma validation and generation, TypeScript, and the production bundle passed. With the bundle present, `FMD_COMMERCIAL_BROWSER=1` enables Playwright in the normal Node test suite. All 31 tests passed, including a fresh Prisma deployment, migration of a populated legacy fixture, staff authentication, attachment privacy, tracking compatibility, and the commercial lifecycle. Chromium checked the staff booking → customer → property → quotation workflow, French workspace labels, and public remote intake at widths of 1280 and 390 pixels. On both screen sizes the browser also created a business profile, added and edited a property, and checked the quotation in print media mode. Its private note was hidden and the quotation remained visible. The mail fixture captures transactional messages on loopback.

Docker registry access timed out while Corepack fetched pnpm. A local verification build supplied the existing Corepack, Prisma and pnpm caches and installed the frozen lockfile offline. The Node 24 Alpine image compiled successfully. With networking disabled and an empty tmpfs volume, it migrated SQLite, reported a connected database, served the commercial admin page (HTTP 200), and denied unauthenticated access to the customer directory (HTTP 401). Verification used local development infrastructure. Railway staging still belongs to the security release candidate. Itemized quotations are separate records. The existing legacy booking quote amount remains historical and is not synchronized with a commercial quotation. Staff record sending and acceptance manually. Before a commercial pilot, review tax entry, quotation validity and staff scheduling procedures. The next implementation can connect eligible technicians and dispatch to bookings, derive invoices from accepted quotations, verify payments in a provider sandbox, then create recurring maintenance schedules against properties.

## Expansion Phase 3 — multi-user service platform

Implementation is in progress on `codex/fixmydoor-expansion-v1`, based on `e2e56d8af571396ec418e2a4a1c14071d0511995`. This phase adds invitation-only customer, technician and organization portals over the existing `Customer`, `Property`, `Booking`, `Quotation`, `Job` and `Invoice` records. Organization memberships enforce organization/admin, property-manager, requester and billing scopes. Approved technicians see only assigned work that passes existing category and regional service-grant checks. Staff manage invitations, access suspension, organization links, non-billing membership records and deterministic service triage at `/admin/portals`.

The migration `20261123030000_multi_user_portals` is additive. It preserves existing booking IDs and adds portal identities, organization/membership/invitation records, contact-level marketing consent history, audit events, staff-reviewed AI suggestion records, technician membership records and assignment-response fields. Historic SQLite compatibility for `Booking.clientId`, `Booking.emailOptOut` and `SmsDraft` remains in the existing startup compatibility routine and must not be recreated with non-idempotent migrations. External AI, online payment, active technician subscription billing and real outbound staging messages remain disabled/unimplemented.

Local verification on Node 24.21.0: Prisma Client generation and schema validation passed; `tsc --noEmit` passed; all 36 Node integration/unit tests passed; the production Vite/Express build passed. Playwright exercised invitation-backed customer, business, technician and staff sessions using synthetic data, quote acceptance, a new service request, technician assignment acceptance, desktop/phone layouts and French language selection. The built Express app now serves all four private portal routes directly with 200 responses, noindex HTML and noindex response headers. Visual evidence is stored outside the repository under `C:\Users\LENOVO\.codex\visualizations\2026\11\23\fixmydoor-expansion-phase3`.

No production database, customer data, production Railway configuration, DNS or live messaging provider was accessed or changed. The isolated Railway staging service currently points to `codex/fixmydoor-security-p0`, while this work is on the separate expansion branch. Deploy only after aligning the staging deployment source with this verified commit without touching production configuration; verify its existing volume and synthetic-data safeguards before any migration or write. Do not report Phase 3 as staged until the built portal routes, isolated migration, protected login and persisted synthetic workflows are verified on the staging deployment.

### Phase 3 verification update · 2026-11-23

Implementation commit `20bd6c0ce9f6ae4494ac86764d4e71afd7e8446f` is pushed on `codex/fixmydoor-expansion-v1`. Prisma Client generation and schema validation, TypeScript validation, all 36 tests, the production build, and desktop/phone synthetic browser workflows passed. A real Docker image built locally; its application directory contained no environment files, SQLite database/WAL files, or backup archives. A smoke run against disposable tmpfs storage applied all 19 migrations and returned HTTP 200 for health, homepage, `/portal` and `/admin/portals`; both portal routes returned noindex headers.

Railway staging remains on its prior live deployment `93d799e0-5bc2-488e-ac82-576375236c3a`. A non-destructive, single-field source-branch change to `codex/fixmydoor-expansion-v1` is staged as patch `956e6c39-59fd-4fb4-aa44-77287715a8ef`. Railway's `accept-deploy` action returned “user did not approve” and made no deployment changes, so staging has not received this application. Apply that reviewed patch from the Railway staging dashboard to continue staging verification. Production remains unchanged.

### Account-recovery completion · 2026-11-23

Commit `cf062f7046a080eeaf9762842f9acef1d4023d86` adds invitation-account password recovery. Reset tokens are single-use, hashed at rest, expire after 30 minutes, use a generic request response to avoid email enumeration, and increment a credential version that invalidates prior portal sessions. `20261123031000_portal_password_recovery` is a separate additive migration; the previously committed portal migration checksum remains unchanged. Production delivery uses the configured verified-email provider. Local and isolated staging return a recovery link for testing; no real message was sent.

The final checks passed: Prisma generation/validation, TypeScript, 37/37 tests and the production build. Playwright confirmed the actual local customer login, recovery request screen and mobile layout with no client errors or horizontal overflow. The updated Docker image (`sha256:4dd6bf7a0827e82f64cf4eabd7cfc87fda775e8db6653a499be46c75a8e79399`) contains zero scanned env/database/WAL/backup files. Its default startup applied all 20 migrations to disposable tmpfs, then returned 200 for health, homepage, `/portal/recover` and `/admin/portals`; private portal routes returned noindex headers.

Railway staging deployment is still pending the dashboard approval described above; the live deployment and production remain unchanged. The running owner preview uses only synthetic records at `http://localhost:4173`.

### Technician recruitment intake

The applicant form at /technician-application collects contact details, location and a qualifications summary. Staff review applications at /admin/recruitment. Review changes are recorded in the audit log. Intake and review do not create technician profiles, grant trade qualifications, send messages or expand service availability. Use the existing technician review and eligibility process for dispatch.

### Project Apex owner review · 2026-11-24

The opt-in local entrance prototype is ready for visual review at `http://127.0.0.1:4186/entrance.html`. The local gallery at `/entrance-review/index.html` contains both Chromium recordings and a homepage comparison. See `docs/APEX-PREVIEW.md` for design directions, rebuild instructions and measured results. The owner’s visual decision gates the wider portal design and any staging rollout of Project Apex.

### 2026-12-18 — Visits and dispatch
Customer and technician visit progress, calendar export, accepted job directions, dispatch date and keyword filters and eligible technician workload. Restricted job photos by organization role and request ownership. Management can requeue failed booking emails through the existing worker. No changes to payment or payout settings.

### 2026-12-18 — Customer follow-up and account controls
Individual customers can request date changes or cancellation through the private inbox. Staff must confirm changes. Completed jobs accept one signed private rating per job. Executive summaries omit signatures. Technician statements show approved individual shares and flag changes for review. Operations adds renewal and payment method summaries and sign-out of other sessions for the current executive. Dispatch supports a day, rolling week or calendar month. Email and push remain configured as before. SMS, WhatsApp, n8n and automatic payouts remain inactive.

### National discovery and support
The coverage directory links to thirteen bilingual regional pages with postal guidance, example communities and real availability checks. Public sharing excludes entered details. Business Centre → Schedule includes regional booking status counts and links. The guide on Services, FAQ and Coverage matches local English/French keywords and links to support or booking, with no remote AI calls or marketing sends. No changes to Railway billing or outbound channels.

### Executive sessions, app shortcuts and monthly insights
Business Centre → Security lists the signed-in executive’s own unexpired sessions and allows individual revocation. Business Centre → Insights shows request cohorts, current outcomes, repeat requests from linked customers and net collections by region in CAD for the selected Toronto month. The portal uses a dedicated web app manifest. Private pages bypass service worker storage and public offline navigation displays a reconnect message. No mobile store distribution, 2FA enrollment, backup schedule or external messaging changes.

## Payments and subscriptions
See [billing release and recovery](PAYMENTS-RELEASE.md). CAD membership preview, deposit presets and itemized earnings. New sales and Connect require separate restricted configuration. Verify provider access and tax setup before opening sales.

## Small-supplier activation
The production billing variable accepts enabled and smallSupplier as separate booleans. Keep automatic Stripe Tax active. With smallSupplier true, new service quotes and invoices reject GST/HST and QST. Only separately reviewed PST/RST entries are accepted. Business centre → Money shows approximate CAD sales alerts using Toronto calendar quarters, issued non-void service invoices and paid membership invoices. Include untracked sales, adjustments and any related businesses when reviewing obligations. Review registration before changing either collection system. To pause new subscriptions set enabled false, retaining smallSupplier and the existing credentials. Do not roll back to a build without tax safeguards while issuing invoices.

### Service invoice checkout
New live service invoices default to payment before dispatch. Agree and save any deposit on the accepted quotation before issuing, otherwise the full balance is required. Other billing terms allow an explicit exception. Existing jobs and past invoices retain their terms. Check the recorded payment before scheduling. A browser return alone never clears the hold.
Eligible portal billing recipients receive the private payment link in invoice notices. For other customers, copy the seven-day link from Service payment and share privately with the payer. The view-only invoice link cannot initiate payment. Guest and portal checkout share one active Stripe attempt. Reopen the original private link to resume on another device.

### Guest payments, phone intake, invoice creation and booking notifications
Guest requests require no login. From Invoices → Create invoice, search unbilled accepted quotations, choose the due date and review the draft. Confirm the individual billing email to queue a private guest payment link on issue. The queue checks the approved address again before sending and respects booking opt-outs. For phone-only records, share the private link directly with the payer. Existing portal permissions still apply.
New phone requests create a separate customer record and booking atomically. Contact details alone never authorize linking to an existing login. Leave the appointment unset until coverage is confirmed. For repeat callers review existing records before intake.
Use Management → Booking alerts on each device. Reconnect re-registers the subscription and runs a test. Device confirmation requires the service worker to show the test notification. Provider acceptance alone does not prove display. New website, portal and phone requests use independent management email and device retries. No database migration or provider changes.

## Batch D — service desk, appointments and communications

- Both managers use /admin?tab=desk for the guest inbox, prices, recent payments (print or save as PDF) and alerts. The default optional offer is CAD 49 for a 20-minute remote assessment via /request-a-repair?visit=remote. Scheduling is confirmed separately. Door alignment and furniture assembly require an explicit scope and price before enabling. Checkout checks eligibility on the server.
- Preferred times are estimates. Free changes require 24 hours of notice for both slots and an eligible scheduled job with a single accepted technician. Coverage, availability, overlap and concurrent changes are checked. Managers handle cancellation and refund requests manually and complete approved refunds in Stripe. ETA is technician-reported. Calendar export is one-time.
- Recovery keeps service, mode and date in the same tab for one hour. Invoice reminders require consent and exclude refunded balances. Confirm charge.dispute.created, charge.dispute.updated and charge.dispute.closed subscriptions on /api/payments/stripe/events before relying on dispute alerts.
- Keep email and push configured. SMS, WhatsApp and calendar sync need provider setup. Import scripts/missed-call.n8n.json inactive. Connect only previously verified provider events with eventId (5–100 alphanumeric, underscore or hyphen) and phone (+1 and ten digits). Configure X-FMD-Call to match FMD_CALL_EVENT_KEY (at least 32 characters, separate from FMD_N8N_REPORT_KEY). Test duplicate events before activation.

## Montréal staff routing and phone delivery

- Guest, manual and portal bookings default to the existing Richard staff option for Montréal, QC, Canada. One audited startup pass assigns open, unassigned requests. Other cities, existing assignments and closed requests are preserved. Set FMD_MONTREAL_OWNER=off to end this temporary routing and owner scheduling path. This does not provision a technician login or approve regulated services.
- Management can confirm ordinary maintenance and assembly directly from the request after checking the Montréal location, indexed postal prefix, restrictions, suspensions and a free two-hour window. Formal job dispatch still requires technician qualification and payment checks.
- Each executive should open /admin/notify on the installed app and run Test alert. The service worker acknowledges each real booking after showNotification resolves. An authenticated receipt stops the retry. Without one, the worker queue attempts one repeat after two minutes on provider acceptance. A receipt does not establish that the user saw or heard the alert.

## Booking dates and client notifications

- Submitted uses createdAt. Preferred visit preserves the calendar day requested by the client. Appointment is separate. On /admin/notify the bell opens device controls and recent requests. Booking details display the email result for the matching client event only.
- New client subscriptions are opt-in. A guest subscription is limited to the selected request. Tapping the alert requires the matching private browser cookie (30 days) or the original tracking link. Portal subscriptions follow the personal customer or submitting organization member and are checked against the current credential version and active membership. The ClientDevice migration is additive.
- Push receipts track notification posting only. Check a real booking separately from the test button. A recovery scan checks five minutes of new bookings for missing executive queue entries. Customer confirmation failures retry independently. No SMS changes.

## Batch E — shared management work queue

- /admin?tab=queue is available to both executive accounts. Search within collections, technician checks or commercial follow-ups. Assign a CEO or CTO and a due date. Complete or reopen follow-ups from the queue. The Business centre uses the same tasks. Version checks reject stale changes and the audit history records assignments and completions.
- Outstanding CAD sums positive balances on issued and partially paid invoices. Overdue excludes invoices due today. Quotes, drafts and paid invoices are excluded from totals. Marking a follow-up complete never changes a payment, quote, agreement or technician status. Source changes can remove a row from this queue. Previously assigned tasks remain available in the Business centre.
- Readiness flags identify applications and profile gaps for review. Dispatch still runs the separate scope, qualification and availability checks. Agreement and credential renewal warnings use 30 calendar days, with Toronto as the operational date boundary. External messaging integrations remain paused.

## Guest Stripe booking handoff

Published service rates require full payment by default. Use Service Desk → Prices to publish approved amounts and included work. Unpriced work goes to quotation unless the customer explicitly selects an eligible on-site inspection. Inspection visits require CAD 49 credited to the final invoice. Remote assessments use the full published rate. Unconfirmed coverage and restricted on-site work require review. New manual percentage deposits and the invoice prepayment override are disabled. Preserve prior agreed terms.

An eligible sent personal quote can be accepted and invoiced in one transaction from the portal or a consented guest booking with matching email. Multiple quotes, business approvals and inspection credits can require management review. Payment verification remains separate from quote acceptance and scheduling. Booking confirmation alone does not prove payment. Live configuration is required, and staging must keep live checkout disabled.

Create the final accepted quotation for the full price on the **same booking and customer**. Creating the invoice asks management to confirm the deposit credit and remaining balance before updating the original invoice and notifying the client. The original quotation, payment ledger and audit event remain available. Review pending attempts, void unpaid deposits as appropriate, and resolve refunds before billing. Only dispatch the paid inspection for an inspection booking. Bill the remaining repair separately using the credit procedure above.

Synthetic verification covers guest pricing, amount checks, duplicate requests, simulated Checkout, settlement, balance recovery and cancellation. No live card action is part of these tests.

## National labour rates

See [Canadian service prices](CANADIAN-SERVICE-PRICES.md) for the launch amounts, cost assumptions and sources. The Service Desk overrides take priority. A customer requesting an inspection explicitly books an assessment instead of the repair. The inspection amount is a credit against the final bill.

## One-time Stripe Checkout

Guest and portal invoice Checkout now share the card selection parameter and pinned Stripe version with the test checkout. Retry unpaid invoices through the existing tracking link. Preserve the payment attempt. On an idempotency conflict, recover the old response with its original key. Use a versioned retry key only after Stripe confirms the old card parameter was unsupported. Verify the hosted amount and unpaid state separately from settlement. Subscription billing retains its own version.
