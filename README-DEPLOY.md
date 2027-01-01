# Roast & Revamp — Cloudflare Workers Static Assets

This project is structured for Cloudflare Workers (not Pages). It serves the site from `public/` and runs the Stripe checkout API from `src/index.js`.

## Deploy

Use Cloudflare Workers Builds with a connected Git repository, or deploy with Wrangler from a terminal. The project root is this directory and the deploy command is `npx wrangler deploy`.

## Worker variables

Add these in Worker Settings → Variables and Secrets:
- `STRIPE_SECRET_KEY`: Sandbox secret key, stored as a Secret (never expose in browser code).
- `STRIPE_PRICE_ID`: Sandbox recurring Price ID, stored as a variable.

Do not switch to Live until the full payment and entitlement flow is tested.

## Important limitation

This implements creation of Stripe-hosted subscription Checkout Sessions only. It does not yet verify Stripe webhooks, create customer accounts, or grant/revoke Pro entitlements. Complete and test those before accepting real payments.


## Git deployment trigger

Cloudflare Workers Builds is connected to the `main` branch. Push a commit to `main` to trigger an automatic build and deployment.
