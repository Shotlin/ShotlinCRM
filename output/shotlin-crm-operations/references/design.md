# Choose the right Shotlin design

## Standard FullMart sales proposal

Match [the working example](../assets/FullMart-Example.pdf). Use the shipped 960 × 540 landscape renderer, light canvas, navy headings, blue accents, original wordmark and product screens. The order is cover, ecosystem, selected modules, vendor, rider and admin, POS, requested custom work, pricing, hosting, client-paid fees and next steps. Review changing external fees and demo links before client delivery. Never represent demo screens as a deployed customer system.

Use the bundled offline copy of the CRM renderer for standard prices. Confirm vendor model and required modules. Valid codes are grocery, food, shop, services, medical and rides. Count unique modules only. Do not default an unknown request to grocery. Verify against the latest src/server/proposals/pricing.ts and accepted written offer. The snapshot on 20 December 2026 uses pre-tax INR.

| Vendor | First module one-time | First module monthly | Each extra one-time | Each extra monthly |
|---|---:|---:|---:|---:|
| Single | 30,000 | 5,000 | 20,000 | 2,000 |
| Multi | 50,000 | 5,000 | 20,000 | 2,000 |

Standard GST setting is 18%. Offer one-time and subscription as alternatives. Website, customer, vendor and rider apps, admin and POS are included under this standard offer. Check custom feature estimates separately. Avoid promising third-party costs, source rights or hosting terms that have not been agreed.

Copy [fullmart.json](../assets/fullmart.json) outside the skill. Set client (60 characters max), business (110 max), vendor, modules, optional date YYYY-MM-DD and up to eight custom items of 220 characters each. Run from the installed skill folder after dependency installation.

~~~sh
npm run quote -- /private/work/quote.json /private/work/quote.pdf
~~~

This command generates a local PDF only. It refuses unknown fields and existing output paths. A two-module multi-vendor proposal should give ₹70,000 one-time or ₹7,000 monthly before tax. Check every rendered page, price, link, date and scope. For nonstandard pricing use a tailored proposal. Never send the standard price page alongside conflicting negotiated figures.

## Bespoke proposal and agreement

Use [A4 proposal](../assets/Proposal-Example.pdf) with [proposal.json](../assets/proposal.json) or [agreement](../assets/Shotlin-Agreement-Template.pdf) with [brief.json](../assets/brief.json). Follow [production steps](documents.md) and [signing checks](signing.md). See [page tour](../assets/preview.gif). Warm paper grid, Shotlin lightning logo, orange rules, dark price band, Bricolage Grotesque headings, Instrument Serif italic subtitle and Geist body. Preserve the A4 page size, approximately 40 pt side margins and consistent footer in assets/print.css.

## Invoices and CRM UI

Use [invoice example](../assets/Invoice-Example.pdf) for the navy and gold layout. Generate real numbered files only through the CRM invoice services. Use the current supplier profile, document type, original reference, place of supply, verified SAC, tax and round-off rows, amount in words and approved signatory. Never copy a sample number. For screen work use [BoardUI](boardui.md) and the current repo rules, independent of printed document styling.
