# Payment recovery for service visits

## Handling an unpaid request

1. Open Management → Payment recovery. Search by booking contact or invoice number. The view covers the latest 200 open booking invoices with accepted quotes, excluding cancellations and refunds. Use Payment review for reconciliation and exceptions.
2. Open Review invoice. Check the current balance, payment attempts, payments received and any pending Stripe session before offering another method. If the customer reports a charge, resolve it with the office first.
3. Open Collection options & history. Use Queue payment link for the verified billing recipient. Check the notice state after refreshing. Accepted means the provider accepted the email. Delivery to the inbox may take longer. A skipped notice requires review of consent, destination and payment status.
4. For an eligible visit, agree on payment timing with the customer. Use Approve on arrival or Approve on completion. Check the customer and outstanding amount before confirming. This allows dispatch and leaves the balance outstanding. The terms email and appointment confirmation are separate.
5. Collect through the company link. Only management can record an offline payment from the invoice. Confirm funds in the company account or company cash records first. Use the actual reference and amount. An open Stripe checkout blocks offline recording. Resolve it before accepting an alternative payment.
6. Verify the remaining balance and receipt. Stop reminders suppresses further collection messages on this invoice. It does not cancel the booking or forgive a debt.

## Checkout decisions

- Full payment is the default. The signed payment page can also be opened from a private link without signing in.
- Fixed on-site visits under CA$200 can request later payment. Management may lower the threshold to zero. The threshold is exclusive.
- Fixed on-site visits from CA$200 to CA$500 can offer an optional deposit, initially 25%. Management can change it to 10–90%. An amount mismatch rejects a stale deposit selection.
- New eligible accepted on-site individual quotes over CA$500 offer a minimum of 30% or the quoted materials cost, whichever is greater. If materials cover the total, only full payment is offered. The deposit option lasts seven days. Checkout settings can disable new optional deposits.
- Remote visits still require full payment. Inspection advances retain their existing terms. Membership subscriptions are separate.
- During an accepted, active assignment the technician can queue the company link to the billing contact. Technicians cannot change the recipient, collect credentials or record a payment through that action.

## Follow-up schedule

New self-service orders can queue assistance after 15 minutes, a payment reminder after three hours, an internal alert at 24 hours and a final reminder at 48 hours. The worker checks eligibility before sending. Delivery times depend on the worker and provider. Help requests and requests for later payment go to management. No retroactive campaign is created for older orders.

Provider acceptance does not establish payment or device delivery. An invoice balance changes through verified settlement or authorized manual recording. No new reader, automated bank matching, SMS, WhatsApp or payout integration is required by this release.
