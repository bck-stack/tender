import { TENDER_SHARED_CSS, tenderBrandBar } from "./seller.js";

/** Inline icon so browsers do not request /favicon.ico on every page. */
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#114b3c"/><path d="M16 6v20M21 10.5c-1-1.6-2.9-2.5-5-2.5-2.8 0-5 1.5-5 3.8 0 5.2 10 2.8 10 8.2 0 2.3-2.2 4-5 4-2.3 0-4.3-1-5.3-2.8" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`;

const WHAT: Record<string, { title: string; body: string }> = {
  tag: { title: "Price tag not found", body: "This price tag does not exist or has been removed. Ask the seller for a new one." },
  receipt: { title: "Receipt not found", body: "No payment receipt exists at this link. Check the link the seller sent you." },
  pay: { title: "Payment link not found", body: "This payment link does not exist. Ask the seller for a new link; do not send funds to an address from an old message." },
  page: { title: "Nothing here", body: "This page does not exist." },
};

export function renderNotFoundPage(kind: keyof typeof WHAT = "page"): string {
  const w = WHAT[kind] || WHAT.page;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${w.title} — Tender</title>
  <meta name="robots" content="noindex" />
  <link rel="icon" href="data:image/svg+xml,${encodeURIComponent(FAVICON_SVG)}" />
  <style>${TENDER_SHARED_CSS}</style>
</head>
<body>
  <div class="wrap">
    ${tenderBrandBar()}
    <main>
      <section class="card">
        <h2 style="margin-top:0;font-size:1.2rem;">${w.title}</h2>
        <p style="margin:0 0 14px;">${w.body}</p>
        <p style="margin:0;"><a href="/">Create a payment link</a></p>
      </section>
    </main>
  </div>
</body>
</html>`;
}
