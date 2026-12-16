# Technician controls and staging verification

This release is for review on isolated staging. Production is out of scope. Rollback target 5415f9a. The migration adds an empty ComplianceEntry table and index. Existing assignments, payments and grants are preserved. Older assignments without current reviews cannot progress until reviewed. Do not drop audit records on rollback.

## Access

Only the two management email identities in server/auth.ts can use the management system. Each needs a separate Admin row with a bcrypt password hash. Provision both before deploying. Never reuse customer credentials. Changing an account email or password invalidates prior sessions on the next request. Both managers have equal access. Public incident reports are unverified claims. Corroborate privately, avoid unnecessary personal information and document any action. A report alone never suspends an account or changes pay.

## Review sequence

1. Open the recruitment queue. Screen the application, interview, and transfer to pending verification. Invite the technician through existing portal administration. Check ID, training, experience, contact, references, right to work and any legally justified screening. Review private evidence under Service delivery. Record document dates. Insurance and trade licences require expiry dates.
2. Check the accepted quote, address and job in Service delivery. A category, a coverage rule and a service grant alone cannot release an assignment. Create a company decision in Compliance, reports and notices for the exact task, locality and work order. Review all applicable laws, business authorizations, permits, insurance and local requirements. Use the earliest applicable expiry. Record the authority URL, date, evidence references and reasons. Leave unknown or mixed work blocked. Restricted work is excluded. Split separate scopes into independent quotes.
3. Record a provider decision referencing the current company decision number. Check the technician's separate qualifications. A replacement company decision requires a new provider review. Require renewed review after a profile approval change. The technician must acknowledge the current policy and applicable mandatory notices. Publish notices in both languages. CA means nationwide. Each new mandatory notice requires a fresh acknowledgment.
4. Review current coverage, grant, location, availability and eligible list. Offer from a ready job. Schedule after acceptance. Review submitted reports and consented evidence before closing. Put disputed work on hold and record the investigation. Use assignment restrictions for temporary stops. Use suspended status for account suspension. Reinstatement requires a pending verification review and new approval. Never use the workflow to change compensation.
5. For extra work, review the estimate in the audit history. Decline it or prepare a separate quote. Require a new customer decision in the portal. Use the new quote ID for change review and dispatch separately. The original job never authorizes extras.
6. Record complaint decisions against the case number. For appeals reference the original case and the new appeal report in the investigation notes. Communicate outcomes via approved private support channels. Do not include credentials or private documents in incident text.

## Regulatory review starting points

No jurisdiction has blanket permission. These sources support targeted review, not a complete determination for all 39 tasks or all municipalities.

- [BizPaL](https://bizpal.ca/en?language=en_ca) for permit and licensing research by location.
- [Ontario Electrical Safety Authority](https://esasafe.com/doing-electrical-work/who-can-do-electrical-work-at-my-property/) for electrical contractor requirements.
- [British Columbia Security Services Regulation](https://www.bclaws.gov.bc.ca/civix/document/id/crbc/crbc/207_2008) for security businesses and workers.
- [Québec RBQ licence verification guidance](https://cdn-contenu.quebec.ca/cdn-contenu/adm/org/shq/Espacepartenaires/programmes/PRR/PRR-7-Verification-RBQ.pdf) for checking licensed categories.
- [City of Toronto permit guide](https://www.toronto.ca/services-payments/building-construction/building-permit/before-you-apply-for-a-building-permit/building-permit-application-guides/guides-for-other-buildings/interior-alterations-non-residential/) for a municipal example.

Get qualified Canadian legal review of the bilingual agreement, evidence retention and appeal procedures before contractual use. Increment policyVersion on material changes, retain the earlier wording in version control and verify renewed acknowledgment in staging. Stored acceptance snapshots retain the version, language, statement, policy body, actor and timestamp.
