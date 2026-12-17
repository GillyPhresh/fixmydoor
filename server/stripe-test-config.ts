export const stripeTestWebhookPath = "/api/payments/stripe-test/events";

export function stripeTestWebhookSecret(env = process.env) {
  if (env.STAGING_MODE !== "true" || env.FMD_STRIPE_TEST_ENABLED !== "true") return;
  const secret = env.FMD_STRIPE_TEST_WEBHOOK_SECRET;
  if (secret && /^whsec_[A-Za-z0-9_]{16,}$/.test(secret)) return secret;
}

export function liveStripe(env = process.env) {
  if (env.NODE_ENV !== "production" || env.STAGING_MODE === "true" ||
      env.RAILWAY_SERVICE_ID !== "3f70cb91-a528-4931-80b3-5b2e47839a48" ||
      env.RAILWAY_ENVIRONMENT_ID !== "29134135-d1e0-4cc7-a9c2-3d376c692b74") return;
  try {
    const {key, signing} = JSON.parse(env.FMD_STRIPE_LIVE || "{}");
    if (/^(sk|rk)_live_[a-zA-Z0-9]{20,}$/.test(key) && /^whsec_[a-zA-Z0-9_]{16,}$/.test(signing))
      return {key: String(key), signing: String(signing)};
  } catch { return; }
}
