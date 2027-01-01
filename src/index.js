export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/create-checkout-session") {
      if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed." }, { status: 405, headers: { Allow: "POST" } });
      }

      const secretKey = env.STRIPE_SECRET_KEY;
      const priceId = env.STRIPE_PRICE_ID;
      if (!secretKey || !priceId) {
        return Response.json({ error: "Stripe Sandbox is not configured yet. Add STRIPE_SECRET_KEY as a secret and STRIPE_PRICE_ID as a variable in Worker settings." }, { status: 503 });
      }

      let body;
      try { body = await request.json(); }
      catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }

      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return Response.json({ error: "Enter a valid email address." }, { status: 400 });
      }

      const params = new URLSearchParams();
      params.set("mode", "subscription");
      params.set("billing_address_collection", "auto");
      params.set("payment_method_collection", "always");
      params.set("line_items[0][price]", priceId);
      params.set("line_items[0][quantity]", "1");
      params.set("customer_email", email);
      params.set("success_url", `${url.origin}/checkout.html?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
      params.set("cancel_url", `${url.origin}/checkout.html?checkout=cancelled`);
      params.set("metadata[product]", "roast_and_revamp_pro");

      let stripeResponse;
      try {
        stripeResponse = await fetch("https://api.stripe.com/v1/checkout/sessions", {
          method: "POST",
          headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: params
        });
      } catch {
        return Response.json({ error: "Could not reach Stripe. Please try again." }, { status: 502 });
      }

      let result;
      try { result = await stripeResponse.json(); }
      catch { return Response.json({ error: "Stripe returned an unreadable response." }, { status: 502 }); }
      if (!stripeResponse.ok) {
        return Response.json({ error: result.error?.message || "Stripe could not create the checkout session." }, { status: stripeResponse.status });
      }
      if (!result.url) return Response.json({ error: "Stripe did not return a hosted checkout URL." }, { status: 502 });
      return Response.json({ url: result.url });
    }

    return env.ASSETS.fetch(request);
  }
};
