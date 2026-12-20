# Backend and repository

Verified snapshot on 20 December 2026. Discover current paths before modifying a release.

| Resource | Location |
|---|---|
| CRM | https://crm.shotlin.in |
| Repository | https://github.com/Shotlin/ShotlinCRM.git · origin on main at inspection |
| Owner’s checkout | /Users/sayan/Desktop/ShotlinCRM |
| Shared SSH host | 200.234.44.216 · use approved credentials and verified host key |
| Shotlin release pointer | /opt/shotlin-crm/app → /opt/shotlin-crm/releases/… |
| Runtime | crm service user · /opt/node24/bin/node · Next.js on 127.0.0.1:3100 |
| Services | crm-web, crm-worker, crm-redis, postgresql@18-crm |
| PostgreSQL | shotlin database, local port 5433 · private storage via src/server/storage |
| Health | /api/health/live and /api/health/ready · ready checks database and Redis |

Prefer existing authenticated CRM services or a pre-authorised SSH profile. Use least privilege. Run app code as crm using the service environment without printing or copying secrets. Never paste private keys, password hashes, database URLs, raw environment, browser cookies, signature images or share tokens into chat. Check owner permissions separately from network access. No other VPS services, public tunnels or log dumps. No SSH access on this host? Use [connection options](connection.md) or provide a verified local patch or draft.

Read-only inspection on the approved host:

~~~sh
cd /opt/shotlin-crm/app
readlink -f .
systemctl is-active crm-web crm-worker crm-redis postgresql@18-crm
curl -fsS http://127.0.0.1:3100/api/health/ready
~~~

Check the workspace ID from the authenticated session or owner membership. Use a restricted database role, bind parameters, a read-only transaction and a short timeout. Never use a remembered customer record as the workspace selector. Filter at source. The following read-only query uses $1 for verified workspace ID and $2 for client ID. Retrieve GST totals through loadGstInvoice since line values alone omit tax and adjustments.

~~~sql
SELECT i.id, i.number, i.doc_type, i.status, i.cancelled_at IS NOT NULL AS cancelled,
       count(p.id) AS receipts, coalesce(sum(p.amount_minor),0) AS paid_paise,
       max(p.received_at AT TIME ZONE 'Asia/Kolkata') AS last_receipt_ist
FROM invoices i LEFT JOIN payments p
  ON p.invoice_id=i.id AND p.workspace_id=i.workspace_id
WHERE i.workspace_id=$1 AND i.client_id=$2
GROUP BY i.id ORDER BY i.issued_at, i.number;
~~~

## Source navigation

- Database schema and connections live in src/server/db/schema.ts and client.ts. Check the deployed schema and migrations. Use the same workspace filters for every join. Separate payment aggregation from item and milestone joins.
- src/server/services/deals/store.ts handles deal documents, projects and milestones. src/server/services/crm/mutations.ts applies validated CRM actions. Review src/app/api routes before invoking services directly. Preserve audit events and side effects.
- src/server/services/invoicing contains validate.ts, calc.ts, model.ts, issue.ts, frozen.ts, pdf.ts, docx.ts, driveMap.ts and driveSync.ts. src/server/services/gst/load.ts feeds report.ts. Check src/features/gst/GstReportPage.tsx, src/features/invoices/gst/GstInvoiceEditorPage.tsx and src/store/selectors.ts for display discrepancies.
- src/server/proposals/pricing.ts, spec.ts and render.ts handle FullMart. send.ts has external effects. Review docs/ai-brain and src/server/agent for owner automation. Never invoke outbound code for previews.

## Change and release discipline

Use git status, remote and branch checks. Read AGENTS.md. Preserve existing edits. A GitHub checkout, local working tree and live release may differ. Compare target file hashes first. Do not assume GitHub has uncommitted production fixes. Use codex/ branches for new work and a draft PR when requested.

For an authorised backend repair, validate service inputs, take a scoped before snapshot, lock target records, check expected versions and duplicate matches, and abort on mismatches. Test a rollback with external side effects disabled. Commit once and read back from a fresh connection. Run invoicing and GST tests, affected lint checks and a production build. Keep sensitive snapshots out of the skill and repo.

For requested deployments use a separate release from the verified baseline. Check runtime, worker dependencies, environment injection, static assets, rollback target and current symlink. Switch only the intended service after tests. Preserve older assets for open pages. Check readiness, authenticated report output, worker status and the deployed bundle. Restart a worker only when its changed code requires it and scope permits. Revert the release on failed checks. A code rollback does not undo a payment or external send.
