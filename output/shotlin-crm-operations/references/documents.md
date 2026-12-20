# From a brief to a finished document

Use the accepted quote and the current client’s facts. Build a private input file outside the skill. Keep owner and client details separate. Confirm legal and trading names, signatory authority, address including PIN, tax registration, private contact, scope, platforms, exclusions, fees, payment triggers, tax basis, delivery and ownership. Keep a supplied shop address and registered address distinct. Resolve contradictory commercial terms before issuing. No fabricated GSTIN, street, signature or paid status.

## Proposal

For standard FullMart use [the landscape renderer](design.md). For bespoke work use assets/proposal.json and assets/Proposal-Example.pdf. Write a one-paragraph outcome in the client’s language, followed by modules, concrete workflows and acceptance tests. Include what is excluded, timeline and dependencies, commercial options only where offered, validity and a next step. A price request is not an agreement or an invoice. Leave signatures and payment receipts out. For a quote with a different commercial model adapt the working copy of the template before output.

## Agreement

Use assets/brief.json, assets/Shotlin-Agreement-Template.pdf and [commercial choices](terms.md). The sample values are fictional. The final must reflect the current written deal. Include scope by role, operating responsibilities, exclusions, acceptance tests, support, changes, data use and export, software rights, closure, refunds, confidentiality, dispute terms and execution. Use numbered headings and additional pages where helpful. Add meaningful project detail rather than copying unrelated clauses. For commerce cover shipping restrictions, failed returns, cancellations and payment reconciliation. For repairs specify consent, quote changes, custody and parts. For software subscription distinguish launch from delivery and service fees from ownership.

## Build

Work in a private folder. Set SKILL to the absolute path of the installed skill folder. Use Node, playwright-core or playwright and Chrome. Each module is [title, deliverables, acceptance test]. The agreement accepts extraPages with label, title and sections of [heading, text]. Fill all dates and fields. Set sample false for real clients and draft false for final copies. Use kind proposal only for a proposal. Use a new reference for every material revision.

~~~sh
CHROME_CHANNEL=chrome node "$SKILL/scripts/agreement.cjs" project.json ./client-copy
~~~

To place Shotlin’s own authorised signature on a final agreement, set signedOn to the correct date and append the private authorised transparent PNG path. Never include a customer signature or a signature file in the skill. The resulting HTML, PDF and coordinates are private. The HTML embeds artwork. For an HTML-only host set HTML_ONLY=1, print using the document page size with backgrounds enabled, then measure fields before uploading. Never use the last project’s placement.

Keep the real lightning logo, warm paper, restrained orange rule, ink price band, branded type and crisp A4 spacing. Use Bricolage Grotesque headings, Geist body and Instrument Serif subtitle. Keep GST invoices in the distinct approved navy and gold CRM template.

## Verify and publish

Render every PDF page, inspect the cover, all margins, prices, tables and final signature space. Check extracted text for wrong clients, missing glyphs, arithmetic, dates, leftover examples and draft labels. A final has no draft or for-review footer. Verify the CRM copy byte-for-byte, match the latest reference, check client field on the correct page and open the private link on a narrow viewport without submitting. Share back to Sayan first unless an external send was requested.

A viewed URL or WhatsApp read status is not a signature. Check the client role and signature hash against the relevant original, before any added completion pages. Report client_signed separately from fully countersigned. An embedded company mark is not a separate CRM signer event. Preserve signed copies, audit history and version links. A change after signature requires a new record. Use a dummy document for end-to-end signing tests.
