# FixMyDoor payments and subscriptions

## Operating the release

Open /admin?tab=business#Money as CEO or CTO. Edit membership prices in CAD. Both amounts must be $5 to $50,000 and annual pricing must be 8–12 times monthly. Save publishes a new price version. Existing subscriptions and pending checkouts retain their agreed price. A customer who chooses another tier in the same billing cycle uses current pricing with Stripe proration. Cancellation ends at period close. The customer or authorized organization billing user opens /portal?membership=1#portal-invoices.

| Membership | Monthly CAD | Annual CAD | Labour savings per repair |
|---|---:|---:|---:|
| Home Essential | 19.99 | 199.99 | 5% up to $30 |
| Home Premium | 39.99 | 399.99 | 10% up to $60 |
| Landlord Care | 79.99 | 799.99 | 10% up to $120 |
| Commercial Care | 149.99 | 1499.99 | 12% up to $225 |

Members get priority subject to availability. Staff must apply the displayed savings once to eligible original labour before issuing the quote. No stacking. Price visits, parts and applicable tax separately. Review repeated use, service costs and actual fees monthly. At 2.9% + $0.30 domestic card processing plus 0.7% pay-as-you-go Billing the monthly amounts retain approximately $18.97, $38.25, $76.81 and $144.29 before tax effects, other fees, member savings and operating costs. These estimates cannot guarantee margin. Compare https://stripe.com/en-ca/pricing and Canadian offers at https://oddjob.ca/oddjob-membership/ and https://www.mrhandymancanada.com/pricing-plans/list.

Choose deposits on the quote. Review custom amounts before sending. Use itemized labour for earnings, exclude materials and tax, verify collection and refunds before approval. Review old non-itemized records manually. Reconcile refund events in the Stripe dashboard against the audit log. Membership collections are gross, including tax, before refunds. A separate approval can initiate a Stripe transfer only after setup. See [Technician transfers](TECHNICIAN-TRANSFERS.md).

## Stripe setup for the account ending 6HhB

1. Keep FMD_STRIPE_LIVE and the existing invoice webhook unchanged. Use Stripe Dashboard live mode. Verify charges and payouts, Canadian tax registrations, the correct service tax code, recurring terms and Stripe Tax pricing before activating. Obtain tax advice for your actual service. Create four separate active products with the names above and the same appropriate tax code. Copy the four prod_ IDs. The server creates immutable recurring CAD prices as needed.
2. Create a separate restricted key for billing. Permit account information read (GET /v1/account), Products read, Prices write and read, Checkout Sessions write and read including expiration, Subscriptions and Invoices read, and Billing Portal configurations and sessions write and read. Allow associated Customer read and automatic tax access as required. Do not grant transfers, payouts or refunds. No browser publishable key is needed for hosted redirects.
3. Under Workbench → Webhooks add an account event destination using snapshot events at https://www.fixmydoor.ca/api/payments/billing/events. Select checkout.session.completed, checkout.session.expired, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, customer.subscription.paused, customer.subscription.resumed, invoice.paid, invoice.payment_failed, invoice.voided and invoice.marked_uncollectible. Keep charge.refunded on the original invoice destination. Copy the new endpoint's whsec_ privately.
4. Railway → FixMyDoor Services → fixmydoorservices → Variables. Set FMD_BILLING_LIVE to this single JSON value after replacing all placeholders privately. Never put secrets in chat, source, staging or screenshots.

```json
{"key":"rk_live_REPLACE","signing":"whsec_REPLACE","taxCode":"txcd_XXXXXXXX","products":{"essential":"prod_REPLACE1","premium":"prod_REPLACE2","landlord":"prod_REPLACE3","commercial":"prod_REPLACE4"},"enabled":false}
```

5. Deploy with enabled false first. Verify credentials, webhook delivery, tax configuration, customer portal and pricing before switching enabled to true and deploying. False keeps existing subscription management and events available. It does not cancel open sessions or existing subscriptions. Expire outstanding sessions in Stripe if stopping sales. Check subscription start, invoice, renewal failure, plan change and cancellation using isolated sandbox fixtures before accepting customers. The application rejects test keys on production. No charge is authorized by these instructions. For a stuck checkout, inspect Stripe using the membership reference before retrying. Uncertain sessions older than 23 hours require reconciliation.
6. Optional Connect requires platform approval. Use a different FMD_CONNECT_KEY restricted to platform account read, connected account creation/read, Account Links creation and Transfers read. Canadian Express onboarding is separate from subscription billing. For verification of an existing transfer require matching destination, CAD net amount, job metadata key job and no reversal.

## Recovery

Startup applies additive PlanMembership and PlanInvoice tables. Check the current backup before rollout. Preserve the database, price audit records and Stripe events. Roll back application code without dropping tables. If subscriptions exist keep the webhook receiver active, reconcile missing events and replay through Stripe after recovery. Never replay a payment or transfer to repair a missing event.
