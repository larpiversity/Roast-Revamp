const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function safeTarget(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("Enter a complete website address, like https://example.com."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only public HTTP or HTTPS websites can be scanned.");
  const host = url.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host === "0.0.0.0" || host === "::1" ||
      /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    throw new Error("That address isn't eligible. Enter a public website domain.");
  }
  url.hash = "";
  return url;
}

function textFrom(html) {
  return html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--([\s\S]*?)-->/g, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim();
}
function firstMatch(html, regex) { const m = html.match(regex); return m ? textFrom(m[1]).slice(0, 220) : ""; }

async function auditSite(rawUrl) {
  let target = safeTarget(rawUrl);
  let response;
  for (let i = 0; i < 4; i++) {
    response = await fetch(target.toString(), {
      method: "GET", redirect: "manual",
      headers: { "User-Agent": "RoastAndRevampBot/1.0 (+https://roastndrevamp.quietrebrand.workers.dev)", "Accept": "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(12000)
    });
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get("Location");
      if (!location || i === 3) throw new Error("The website redirected too many times to scan.");
      target = safeTarget(new URL(location, target).toString());
      continue;
    }
    break;
  }
  if (!response || !response.ok) throw new Error("We couldn't load that website (HTTP " + (response?.status || "unknown") + "). Check the URL and try again.");
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/html") && !type.includes("application/xhtml+xml")) throw new Error("That address didn't return a webpage we can audit.");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("We couldn't read that webpage. Please try again.");
  const chunks = []; let total = 0;
  while (true) {
    const {done,value}=await reader.read(); if(done) break;
    total += value.byteLength;
    if(total > 1_000_000) { await reader.cancel(); throw new Error("That page is too large for this quick scan (1 MB limit)."); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total); let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const html = new TextDecoder().decode(bytes);
  const title = firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = firstMatch(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["'][^>]*>/i) ||
    firstMatch(html, /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["'][^>]*>/i);
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m=>textFrom(m[1])).filter(Boolean);
  const headings = [...html.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map(m=>textFrom(m[1])).filter(Boolean);
  const links = [...html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const buttons = [...html.matchAll(/<(?:button|input)\b[^>]*(?:>)([\s\S]*?)<\/(?:button)>/gi)];
  const images = [...html.matchAll(/<img\b([^>]*)>/gi)];
  const viewport = /<meta[^>]+name=["']viewport["']/i.test(html);
  const hasHttps = target.protocol === "https:";
  const visibleText = textFrom(html);
  const hasContact = /mailto:|tel:|contact|email us|call us/i.test(html);
  const hasSocialProof = /testimonial|review|rating|trusted by|customers|clients/i.test(html);
  const hasCta = /get a quote|contact us|book now|schedule|buy now|shop now|get started|request|call now|learn more/i.test(html);
  const titleGood = title.length >= 15 && title.length <= 65;
  const descGood = description.length >= 70 && description.length <= 170;
  const h1Good = h1s.length === 1 && h1s[0].length >= 8;
  const textGood = visibleText.length >= 250;
  const altRatio = images.length ? images.filter(m=>/\balt=["'][^"']+["']/i.test(m[1])).length / images.length : 1;
  const checks = [
    {name:"First impression & clarity", score:(titleGood?35:10)+(descGood?25:5)+(h1Good?25:5)+(textGood?15:5), findings:[
      ...(!titleGood?[{severity:"improve",title:"Page title needs attention",detail:"A useful title helps visitors and search engines understand this page. Aim for a clear, specific title around 15–65 characters."}]:[]),
      ...(!descGood?[{severity:"improve",title:"Meta description is missing or off-length",detail:"Add a concise summary that explains what you offer and why someone should choose you."}]:[]),
      ...(!h1Good?[{severity:"improve",title:"Make the main headline clearer",detail:"Use one clear H1 that tells visitors what you do and who you help."}]:[]),
      ...(!textGood?[{severity:"improve",title:"Add more helpful page content",detail:"The page appears to have limited readable text. Explain your services, audience, and next step."}]:[])
    ]},
    {name:"Trust & credibility",score:(hasHttps?40:0)+(hasContact?35:0)+(hasSocialProof?25:0),findings:[
      ...(!hasHttps?[{severity:"urgent",title:"Use HTTPS",detail:"This page was reached without HTTPS. Secure the site with a valid SSL certificate."}]:[]),
      ...(!hasContact?[{severity:"improve",title:"Make contact information easy to find",detail:"Add a visible contact link, phone number, or email so customers know how to reach you."}]:[]),
      ...(!hasSocialProof?[{severity:"improve",title:"Show genuine trust signals",detail:"Consider adding verified reviews, testimonials, credentials, or client examples. Never invent reviews."}]:[])
    ]},
    {name:"Conversion & next steps",score:(hasCta?50:5)+(links.length>=3?25:10)+(hasContact?25:5),findings:[
      ...(!hasCta?[{severity:"urgent",title:"Give visitors a clear next step",detail:"Add a prominent action such as Request a quote, Book now, or Contact us."}]:[]),
      ...(links.length<3?[{severity:"improve",title:"Improve navigation and useful links",detail:"We found very few standard links. Make key pages and actions easy to reach."}]:[])
    ]},
    {name:"Mobile & accessibility basics",score:(viewport?45:0)+(altRatio>=.8?35:15)+(images.length?20:10),findings:[
      ...(!viewport?[{severity:"urgent",title:"Add a mobile viewport tag",detail:"The page is missing the standard viewport setting used for responsive mobile layouts."}]:[]),
      ...(images.length && altRatio<.8?[{severity:"improve",title:"Add descriptive image alt text",detail:"Some images appear to be missing alt text. Describe meaningful images for visitors using assistive technology."}]:[])
    ]}
  ];
  checks.forEach(c=>c.score=Math.max(0,Math.min(100,Math.round(c.score))));
  const overall=Math.round(checks.reduce((sum,c)=>sum+c.score,0)/checks.length);
  const findings=checks.flatMap(c=>c.findings.map(f=>({...f,category:c.name})));
  const positives=[];
  if(hasHttps) positives.push("Your site uses HTTPS.");
  if(titleGood) positives.push("Your page title is a useful length.");
  if(h1Good) positives.push("Your page has one clear main heading.");
  if(viewport) positives.push("A mobile viewport setting is present.");
  if(hasCta) positives.push("We found a recognizable call to action.");
  return {url:target.origin+target.pathname,title:title||target.hostname,description,overall,checks,findings,positives,scannedAt:new Date().toISOString(),disclaimer:"This is an automated first-pass review of publicly accessible page HTML, not a full visual, performance, SEO, or security assessment. Scores are heuristic and should be treated as guidance, not guarantees."};
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/audit") {
      if (request.method !== "POST") return json({error:"Method not allowed."},405);
      try {
        const body=await request.json();
        if(typeof body.url!=="string" || body.url.length>2048) return json({error:"Enter a valid website URL."},400);
        const report=await auditSite(body.url);
        return json(report);
      } catch(error) {
        return json({error:error?.name==="TimeoutError"?"The website took too long to respond. Try again.":error.message||"We couldn't scan that website."},400);
      }
    }
    if (url.pathname === "/api/create-checkout-session") {
      if (request.method !== "POST") {
        return json({ error: "Method not allowed." }, 405);
      }
      const secretKey = env.STRIPE_SECRET_KEY;
      const priceId = env.STRIPE_PRICE_ID;
      if (!secretKey || !priceId) {
        return json({ error: "Stripe Sandbox is not configured yet. Add STRIPE_SECRET_KEY and STRIPE_PRICE_ID to Worker settings." }, 503);
      }
      let body;
      try { body = await request.json(); }
      catch { return json({ error: "Invalid request body." }, 400); }
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid email address." }, 400);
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
          method: "POST", headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/x-www-form-urlencoded" }, body: params
        });
      } catch { return json({ error: "Could not reach Stripe. Please try again." }, 502); }
      let result;
      try { result = await stripeResponse.json(); } catch { return json({ error: "Stripe returned an unreadable response." }, 502); }
      if (!stripeResponse.ok) return json({ error: result.error?.message || "Stripe could not create the checkout session." }, stripeResponse.status);
      if (!result.url) return json({ error: "Stripe did not return a hosted checkout URL." }, 502);
      return json({ url: result.url });
    }
    return env.ASSETS.fetch(request);
  }
};
