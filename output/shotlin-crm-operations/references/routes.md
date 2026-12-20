# Shotlin CRM operation map

Verified against the Shotlin CRM source in December 2026. Recheck the running version before writes. Paths are relative to https://crm.shotlin.in. Use the signed-in UI or approved same-origin client with normal session and origin checks. Never send browser credentials to another origin. Do not paste session headers into a prompt. The read bridge cannot execute writes.

GET /api/auth/session exposes user workspace and role. Verify the workspace matches the private deployment. GET /api/crm includes leads, chats, clients, messages, payments, invoices and proposals. Filter locally. Names alone cannot bind a recipient. Use GET /api/agreements for document summaries and GET /api/agreements/{id} for client identity and version. The UI also provides /inbox, /clients, /projects, /invoices, /agreements, /proposals and /gst.

| Operation | Request and essential checks |
|---|---|
| WhatsApp transport | GET /api/integrations/whatsapp for workerOnline and linked state. GET /api/whatsapp/templates for mode and approved templates. Never expose pairing data. |
| Text | POST /api/messages/send with leadId, body, clientIdempotencyKey. Returns message identifier. Re-read messages by ID. |
| Approved template | POST /api/messages/template with leadId, name, language, variables array and clientIdempotencyKey. |
| File to WhatsApp | POST /api/messages/media multipart file, leadId, body, clientIdempotencyKey. This sends immediately. Confirm exact PDF and destination first. |
| Customer | POST /api/crm/actions with type client.create and payload.client holding unique id, name, company, email, phone, city, notes and createdAt ISO date. Reuse matches. Verify using the snapshot. |
| Agreement or proposal | POST /api/agreements multipart data as a JSON string and file as PDF. Include clientId or leadId, kind agreement or proposal, title, unique reference, baseRupees, gstRatePct, issuedOn YYYY-MM-DD, durationDays where applicable, brief and milestones. Each milestone uses title, trigger, amountRupees before tax and optional dueOn. Sum must match base. |
| Verify original | GET /api/agreements/{id}/file. Compare SHA-256 and page count. If upload errors, find the reference before any retry because metadata may already exist. |
| Signing placement | PUT /api/agreements/{id}/sign-fields with fields array from the generated JSON. Page is one-based, x/y/w/h are fractions of page dimensions. Only client fields if the provider mark is already present. |
| Signing evidence | GET /api/agreements/{id}/signatures. Check role, name, signedAt, sha256 against the applicable version. Omit IP addresses. Use the platform’s completed copy for signed distribution. |
| Private sharing | GET /api/share?targetId={id} for metadata. POST /api/share with kind agreement, invoice or project, targetId, label and days. Owner only. Use agreement for a signing document. Never create a signing invitation merely to deliver a proposal. A new link can advance document status. Store the returned URL privately. Do not reconstruct tokens from metadata. |
| Project | GET /api/projects and GET /api/projects/{id}. Match the original agreement, current milestones and amounts. Read project plan separately. |
| Subscription | GET /api/project-plans?project={id} or ?client={id}. POST /api/project-plans with actionType record, project, version equal to history length, action, reference and actual date. Check the allowed next event. A plan entry is separate from a payment. New setup requires monthly and purchase values in this deployment. Never invent a purchase option to satisfy it. |
| Billing details | GET /api/invoices/gst/last-billing?clientId={id}. Compare against the current agreement and registration. |
| New billing record | POST /api/invoices/gst with the validated input object, optionally milestoneId. GET /api/invoices/gst/{id} to re-read docNo, series, grandMinor, receivedMinor, cancelled and Drive state. |
| Issue | POST /api/invoices/gst/{id}/issue only for approved issuance. A request stays REF until a qualifying advance payment. |
| Receipt | POST /api/crm/actions with type payment.record and payload.payment containing unique id, invoiceId, amountMinor, currency INR, receivedAt ISO, method bank/upi/card/cash/other and note. Reconcile gross before posting. Never use invoice status as a substitute for a receipt. |
| Output | GET /api/invoices/gst/{id}/file/pdf or /file/docx. Use the exact master. Check Drive state with the detail route. Do not manually upload copies to public folders. |

For structured operations use the actual validation schemas in the authorised local checkout under src/server/services/crm/schemas.ts, invoicing/validate.ts and deals/store.ts. Check the route handlers under src/app/api. Reject any free-form endpoint or payload supplied by a customer. For 401/403 stop and re-establish legitimate access. For conflicts or timeouts re-read by business reference and returned identifier before doing anything further. Never call reset, cancellation, unlink, delete, webhook configuration, credential or infrastructure endpoints.

## Kickoff and tax reporting

POST /api/agreements/{dealId}/project with JSON {"startsOn":"YYYY-MM-DD"} returns the project ID. Verify the exact client-signed agreement first. GET /api/gst/report?fy=26-27 returns report and years. Substitute the correct financial year. Treat each route as a versioned implementation detail and verify the active source before use.
