# WhatsApp, leads and follow-up

## Read before writing

Check the worker heartbeat, active transport, last successful delivery and latest inbound event. Cloud mode can coexist with a disconnected linked device. QR state alone cannot establish Cloud health. A configured token does not prove delivery. Never send a test to a real number, reconnect, log out or reset a session as a diagnostic.

Resolve the requested period in IST. “Last two days” normally means a rolling 48 hours. “Yesterday” means the previous local calendar date. Include ordinary chats and pipeline leads. The bridge shows a bounded recent slice, so use the CRM for complete coverage if a result hits the limit or newer messages obscure the period. Avoid marking messages read during triage. Read prior context, the last human response and any existing automation. If an attachment or audio is inaccessible, state that it was not analysed. Do not infer spoken content from filenames. No training on client chats.

For each relevant thread extract name, business, requirement, location, modules, budget, deadline, objections, documents received, last promise, pending question, priority and action. Keep facts separate from estimates. Prioritise unresolved complaints, imminent deadlines, requests to sign or pay, active quotations and then new enquiries. Separate service requests, existing clients, suppliers, spam and opt-outs. Give Sayan a concise action list with the reason and suggested answer. Do not promote a greeting into a qualified opportunity.

Use pipeline labels only on evidence. Proposal sent requires an actual outbound record. Acceptance requires explicit evidence. A signature requires the matching version’s client signature record. A paid invoice may cover just one instalment. Update the CRM only for requested changes. Re-check for new human replies before sending and suppress collisions with other automation.

## Qualification and templates

Match the customer's language. Keep the message short and natural. Fill all placeholders. Ask only for information still missing. Do not collect Aadhaar, OTPs, bank credentials, private keys or unrelated identity documents.

**Initial scope** — “Hi [name], thanks for reaching out to Shotlin. What would you like customers and staff to do in the app? Please share the business type, service locations and preferred launch date so we can suggest the right scope.”

**Billing and agreement** — “Hi [name], to prepare the agreement, please confirm your legal business name, signatory name and role, billing address with PIN, email and phone. If GST registered, please share the GSTIN or certificate. If relevant, an Udyam certificate can help us verify the business name. Please let us know if your shop address differs.”

**Signing** — “Hi [name], here’s the agreement for [project] from Shotlin. Please read it and sign at the end if everything looks correct. [verified private link]”

**Payment** — “Hi [name], the [milestone] for [project] has been accepted. The remaining amount on [document] is ₹[verified balance], due [date]. If you’ve already paid, please let us know so we can reconcile it. Thank you.” Adapt to the actual trigger. Never claim acceptance without evidence.

## One authorised send

1. Confirm owner scope, recipient identity, E.164 number, intended document and permission to contact. Compare the lead, chat, client and agreement. Resolve wrong numbers, changed recipients and duplicates before attaching private files. Never use fuzzy names alone.
2. Re-read the last inbound time, latest outbound, signed state and payment status. Stop for opt-out, dispute, ambiguous evidence, recent identical reminder, reply in progress, wrong version, paid amount, expired link or unmet condition. A client’s claim of payment triggers reconciliation before a reminder.
3. Use CRM sending. Its Cloud transport requires an open 24-hour inbound window for free text or an approved appropriate template outside it. Use actual approved variables. Do not bypass a restriction through another channel. File upload via the message media route sends immediately.
4. Preserve one idempotency key per intended send. On timeout look up the message and delivery state first. Reuse the key only when safe. Stop on uncertain delivery. Report queued, sent, delivered, read or failed, never infer a signature or payment from ticks. Do not promise recurring work without a running authorised schedule.
