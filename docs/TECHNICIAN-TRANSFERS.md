# Technician transfers

## Connect the live service

1. Open [Stripe account status](https://dashboard.stripe.com/account/status) in the live FixMyDoor Services account. Check that the business can create connected accounts and resolve outstanding requests directly with Stripe. Do not accept financial liability on someone else’s behalf.
2. In [Stripe API keys](https://dashboard.stripe.com/apikeys), select **Create restricted key** and choose the option for building your own integration. Create **FixMyDoor technician onboarding** with platform account read, connected accounts read/write, account links write and transfers read. Leave payouts and refunds off.
3. Open [Railway production](https://railway.com/project/a6e2306d-dca7-4dd6-8cb8-2be65b72bcd9/service/3f70cb91-a528-4931-80b3-5b2e47839a48?environmentId=29134135-d1e0-4cc7-a9c2-3d376c692b74). Check the service is **fixmydoorservices** with www.fixmydoor.ca and /data. Click **Variables → New Variable**. Enter `FMD_CONNECT_KEY` and paste the restricted live key directly as the value. Review just that change and deploy. Keep the key out of chats and screenshots. Never copy it into staging.
4. In [Earnings & payouts](https://www.fixmydoor.ca/admin?tab=earnings), click **Check Connect access**. This checks the account and read permissions. Approved technicians sign in to the portal, choose **Set up Stripe payouts** and complete Stripe’s identity and bank details form. An account link alone does not confirm eligibility.
5. For funds movement, create a second restricted key, **FixMyDoor technician transfers**. Allow platform account, connected accounts, PaymentIntents and Charges read, and Transfers read/write. Leave payouts and refunds off. Add it separately to the same Railway service as `FMD_TRANSFER_KEY`. Keep the checkout key unchanged.
6. Enable two-step sign-in for each authorizing manager. Leave `FMD_ENABLE_TECHNICIAN_TRANSFERS` absent or false until the owner authorizes real transfers and the account, permissions and test flow are verified. Only an explicit value of `true` enables the action in live production. Disabling it does not reverse previous transfers.

## Pay an eligible technician

Review the assignment, job-site proof, photo, customer confirmation, material requests, paid CAD invoice and agreed labour split. Verify no previous off-platform payment. Use **Pay through Stripe**, enter a fresh authenticator code, then **Approve and transfer** and confirm the displayed amount. Manual approval does not transfer money. Prior approvals are never replayed. Split payments, offline payments and jobs without a qualifying single Stripe card charge stay on the manual path.

The transfer credits the connected Stripe balance. Stripe separately manages deposits to the technician’s bank. The platform remains responsible for charges, fees, refunds and disputes. Review any later dispute or refund in Stripe and reconcile separately.

## If the outcome is uncertain

Refresh the statement. A reserved job blocks another transfer and manual bank recording. Look up the existing transfer by job, charge and destination in Stripe. Use **Find existing Stripe transfer** and **Verify Stripe transfer** to reconcile. Never send again based on a timeout. If no transfer is found, keep the job on hold and have Stripe support and engineering reconcile the request before any recovery. Do not remove audit records.
