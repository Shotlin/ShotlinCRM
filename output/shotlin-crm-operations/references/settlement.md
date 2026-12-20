# Billing decisions and GST reconciliation

The live ledger governs receipts. The signed scope governs commitments. A customer balance, a taxable document and an amount paid to the government are three different facts. Confirm tax treatment using current official guidance for the transaction and period. This guide describes CRM behaviour and does not determine statutory liability.

## Choose the document first

| Situation | CRM treatment |
|---|---|
| Estimate or future unbilled milestone | Keep the proposal or milestone. Prepare a draft REF only when requested. |
| Advance requested before receipt | Use the existing request if present. No paid voucher until money is received. |
| Confirmed prepayment for services | Record the actual date and amount. On a fully covered advance request the CRM promotes REF to ADV using its own counter and receipt date. |
| Partial advance | Record the actual amount once. A larger request remains partial. For an authorised receipt covering just the amount received, reconcile any existing request first and keep the contractual shortfall open. |
| Regular supply or approved extras | Use a separate regular invoice when appropriate. Keep unissued work pending. |
| Final balance | Use the agreed total less actual credited advance bases. List every ADV number and reconcile the tax-inclusive total. Never credit a receipt twice. |

Series REF, ADV and INV have separate counters. The same serial may occur in all three. Match by workspace, full document number, financial year and invoice ID. Use financialYear, allocateReference, promoteAdvanceIfPaid and issueGstInvoice in the CRM. Never choose the next number by eye. A partial payment on an issued tax invoice does not automatically turn it into an advance. An unpaid issued invoice remains distinct from a draft. A sent database status alone cannot establish external delivery. Verify the delivery log.

## Amounts and dates

Store integer paise for invoices and payments. Terms and proposal inputs use rupees. Confirm tax-inclusive versus exclusive and use the supplier and customer place-of-supply facts. Check registration separately from format validation. Within the ordinary CRM model compare state codes for CGST plus SGST versus IGST. Verify special supplies, exemptions, reverse charge and nonstandard cases with a tax professional. Never hard-code the rate or SAC across services.

Resolve payment dates in Asia/Kolkata, including “two days ago”. Separate issue, signature, receipt and kickoff dates. Unknown method is other with a note. Verify each UPI or bank reference where provided. For a gross-inclusive price derive the base once, then use the live calc.ts line and tax rules. Default advances preserve paise. For an explicitly reconciled whole-rupee advance the updated CRM supports project.roundAdvanceToRupee=true. Verify deployed support and the exact signed round-off before issuing. Do not apply rounding globally or hide a real shortfall.

Example only: first month ₹3,000 plus ₹540 GST. Contractual advance ₹1,770. Actual receipt ₹1,650. At 18% IGST the calculation is ₹1,398.31 + ₹251.70 − ₹0.01. Keep ₹120 advance shortfall and ₹1,770 at acceptance, total ₹1,890 remaining. A receipt for ₹1,650 may show received while the milestone stays partial. Check the sample with scripts/preflight.cjs. Use [billing workflow](billing.md) for the CRM steps.

## Reporting

Reconcile the quarter and financial year (April–March) in IST. The current CRM counts fully received advances on receipt date and issued regular/final invoices on invoice date. Cancelled records and drafts are excluded. Partial advances or receipts before issue can require earlier tax recognition than the dashboard suggests. Check the actual service date, receipt dates, invoices and existing filings. Do not suppress issued invoices because they are unpaid. Do not call output tax cash collected. GST collected on a quarter’s documents is cumulative to date. For cash received during a month use payments.received_at. Check approved eligible credits and carried balances. Verify prior remittances from challans or official ledgers before stating what is still owed. CRM estimates do not prove payment, filing or bank balance.

For projections state the assumed dates, which drafts become invoices, incremental GST, projected total output, applicable credits and payments already made. Subtract the full remaining settlement from incoming cash for the incremental cash result. Show total collections after tax separately. Never double-count GST already in the report. Do not post forecast transactions.

## Corrections

Identify the original error and ask only for unresolved material facts. Check sharing history, external delivery, e-invoicing/IRN, GST return status and related credits. Absence of a CRM share link alone proves none of those. If shared, registered, filed or uncertain, preserve originals and obtain the appropriate correction route before cancellation. Nonpayment alone is insufficient. Do not erase an actual supply or claim a tax deduction without evidence.

For confirmed internal mistakes use authorised versioning or cancellation and replacement. Keep the original numbers, cancelled documents, previous files, revisions and reasons. Paid records require a supported reversal or an explicitly authorised audited transfer. Never bypass payment guards. Preserve unique payment IDs where supported, correct dates only with evidence, and verify the same gross is counted just once. Check project links, draft balances, payment history, GST periods, PDF and internal workbook. Keep external delivery separate.

## Official checks

Consult [CGST Act, especially sections 13, 31 and 34](https://www.indiacode.nic.in/indiacode/bitstream/123456789/15689/1/A2017-12.pdf), [CBIC invoice and receipt voucher rules](https://cbic-gst.gov.in/gst-invoice-rules.html), [GST portal GSTR-1 guidance](https://tutorial.gst.gov.in/userguide/returns/GSTR_1.htm) and [taxpayer search](https://services.gst.gov.in/services/searchtp). Check current amendments and applicable filing period before acting. Filing returns and paying government dues require a separate request.
