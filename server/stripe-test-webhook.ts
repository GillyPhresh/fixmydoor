import { prisma } from "./prisma";
import express from "express";
import { signedEnvelope,verifyStripeTestEvent } from "./stripe-test-events";
import { reconcileStripeTestRefund, settleVerifiedStripeCheckout } from "./stripe-test-settlement";

import { liveStripe, stripeTestWebhookPath, stripeTestWebhookSecret } from "./stripe-test-config";

export function registerStripeTestWebhook(app: express.Express) {
  app.post([stripeTestWebhookPath,"/api/payments/stripe/events"], express.raw({ type: "application/json", limit: "64kb", inflate: false }), async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const live = req.path !== stripeTestWebhookPath;
    const secret = live ? liveStripe()?.signing : stripeTestWebhookSecret();
    if (!secret) {
      res.sendStatus(404);
      return;
    }
    if(req.rawHeaders.filter((v,i)=>i%2===0&&v.toLowerCase()==="stripe-signature").length!==1){res.sendStatus(400);return}
    const signature = req.get("stripe-signature");
    if (!signature || !Buffer.isBuffer(req.body)) {
      res.sendStatus(400);
      return;
    }
    let event: ReturnType<typeof verifyStripeTestEvent>;
    try {
      if(live){
 const e=signedEnvelope(req.body,signature,secret,undefined,true)
 if(/^charge\.dispute\.(created|updated|closed)$/.test(e.type)){
 const d=e.data.object as {id:string;payment_intent:string;status:string}
 if(/^dp_[a-zA-Z0-9]+$/.test(d.id)&&d.payment_intent&&await prisma.paymentAttempt.count({where:{paymentIntentId:d.payment_intent,provider:"STRIPE"}}))
 await prisma.auditEvent.upsert({where:{id:e.id},update:{},create:{id:e.id,entityType:"StripeDispute",entityId:d.id,actorType:"SYSTEM",actorId:"stripe",action:d.status}})
 res.sendStatus(204);return
 }
}
event = verifyStripeTestEvent(req.body, signature, secret, undefined, live);
    } catch {
      res.sendStatus(400);
      return;
    }
    if (event) {
      try {
        if (event.kind === "REFUND") {
          const plan = live && event.customer
            ? await prisma.planMembership.findFirst({where: {stripeCustomer: event.customer}})
            : null;
          if (plan) {
            const id = "plan-refund-" + event.eventId;
            await prisma.auditEvent.upsert({where:{id}, update:{}, create:{
              id, entityType:"PlanMembership", entityId:plan.id, action:"charge.refunded",
              actorType:"SYSTEM", actorId:"stripe", metadata:JSON.stringify(event)
            }});
          } else await reconcileStripeTestRefund(event,live);
        }
        else await settleVerifiedStripeCheckout(event);
      } catch {
        // Keep provider delivery retryable. A failure never changes the ledger partially.
        console.warn("Stripe Checkout settlement requires reconciliation.");
        res.sendStatus(503);
        return;
      }
    }
    res.sendStatus(204);
  });
}
