# Opportunity Finder

Staff open `/admin/opportunities` from the operations dashboard. The browser uses the same-origin staff session to query `GET /api/admin/opportunities`. It refreshes once a minute while the tab is visible.

The optional server variable `FMD_APPROVED_OPPORTUNITIES_FILE` identifies a read-only JSON export from an owner-approved business source. Store it outside public assets and Git. Verify the source's licence, attribution and permission for this use before configuring it. Supply organization-level information only.

The document contains an array of records with string fields `id`, `name`, `type`, `location`, `region`, `fit`, `signal` and `source`. Use a stable source-qualified ID and include the publication name or reference in `source`. Publish updates by replacing the complete file atomically. The reader accepts up to 5,000 records and 2 MB.

The response includes `configured`, up to 100 matching records under `opportunities`, and the total match count for a configured feed. Search supports `q`, `region` and `serviceFit`. An unconfigured source produces an explicit empty state. A configured source that fails validation or cannot be read returns HTTP 503. This release supports discovery and review. Outreach approval, delivery and provider synchronization remain separate work.

For regional matching, an approved record may include `serviceRegion` with a Canadian province code, city, optional three-character postal prefix (`fsa`), and category (`ASSEMBLY` or `MAINTENANCE`). The finder prioritizes leads with current local operating capacity. Unmapped records require staff review. An eligibility match does not verify a bid deadline, award, contracting licence or buyer requirements.
