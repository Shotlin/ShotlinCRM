# Client subscriptions: build plan

Date: 25 December 2026. Status: plan only, nothing is built.

## 1. What it is

Clients rent Shotlin's software by the month. The CRM must show who rents what, who has paid, who is late and by how many days, and which modules they use. If a client does not pay, the software stops by itself after 5 days and opens again by itself after payment. If a client buys the software, the subscription part is removed.

First two clients:

| | Nosabar | Orkut Mobile Accessories |
|---|---|---|
| Monthly fee | ₹5,000 + 18% GST = ₹5,900 | ₹3,000 + 18% GST = ₹3,540 |
| First month | Two payments of ₹2,950 | Two payments of ₹1,770 |
| Billing starts | One calendar month after go-live | One calendar month after go-live |
| Purchase option | ₹75,000 + GST = ₹88,500 | None in the agreement |

These come from the agreement PDFs on this Mac. Check them against the signed copies.

## 2. The rules

**Dates.** A month means the same date every month, not 30 days, because both agreements say so. If a month is shorter, its last day is used. Nothing is due before go-live.

**Example: due on 10 March, and the client does not pay.**

| Day | Date | What the system does |
|---|---|---|
| -3 | 7 March | Reminder: payment is due on the 10th |
| 0 | 10 March | Payment due. Not paid by evening: late reminder with a payment link |
| 1 to 4 | 11 to 14 March | Admin dashboard shows a banner with the days left. Another reminder on day 3 |
| 5 | 15 March | Final notice: the software stops tomorrow at 10:00 |
| 6 | 16 March, 10:00 | Five full days are over. The software stops by itself |
| Any | Payment arrives | The software opens by itself within about 2 minutes |

The 5 days are a setting per client.

**After a late payment** the due date stays the same (10 April in the example). Stopped days are not added to the end.

**If several months are unpaid**, all of them must be paid before the software opens. The CRM counts them, because Razorpay does not collect missed months after a long failure.

**The automatic stop is held, and the founders are told, when:**

- no written reminder was successfully sent to the client (both agreements require notice first)
- the client has a genuine dispute about the amount and it is marked in the CRM
- a payment is being checked, for example a UPI screenshot
- a founder gave extra days, with a reason

## 3. Subscription states

| State | Meaning | Client's software |
|---|---|---|
| Setup | Being built or tested, not live | Open |
| Active | Paid | Open |
| Due | Due date reached, within 5 days | Open, with a banner for the admin |
| Stopped | 5 days are over | Stopped, only the billing page and finishing work |
| Ended | Contract closed | Stopped, data export for 60 days |
| Purchased | Bought in full | Open forever, no subscription part |

## 4. CRM screens

New menu item: **Subscriptions**.

### 4.1 Dashboard

Numbers at the top: active clients, monthly income, received this month, amount late, stopped clients, servers with a problem.

One row per client. Sample data:

| Client | Plan | Modules | Next due | Payment | Days late | Software | Server |
|---|---|---|---|---|---|---|---|
| Client A | ₹5,900 | 3 | 10 April | Paid | 0 | Running | Healthy |
| Client B | ₹3,540 | 2 | 5 March | Not paid | 3 | Stops in 3 days | Healthy |
| Client C | ₹5,900 | 4 | 1 March | Not paid | 9 | Stopped | Healthy |

Filters: all, due this week, late, stopped, purchased, server problem.

### 4.2 One client

- **Overview:** plan, start date, months used, months paid, total paid, amount late
- **Payments:** every month with due date, paid date, days late, method and invoice
- **Modules:** what they rent, since when, which functions are inside, how much each is used
- **Server:** online or not, version, database, disk space, last backup, errors
- **Key:** when it was made, last used, "Make a new key"
- **History:** every reminder, payment, stop, opening and extra day, with who did it

Buttons: Record payment, Send reminder, Give extra days, Stop now, Open now, Mark as disputed, Mark as purchased. Stop, open and extra days always ask for a reason.

## 5. Modules and use

| Data | Example |
|---|---|
| Rented modules | Food, Services, Rides |
| Functions inside each | Food: menu, tables, kitchen, billing, delivery |
| Days used this month | Food: 24 of 30 |
| Work done | Food: 412 orders. Rides: 96 trips |
| Last used | Rides: 2 days ago |

Only totals are sent. No customer names, phone numbers, addresses or sales amounts leave the client's server.

A module that is not rented is refused by the server, not only hidden in the app. Adding a module changes the monthly price from the next due date, after the client agrees in writing.

## 6. How the CRM and the client's software connect

1. The CRM makes one key pair per client. The private key stays in the CRM, encrypted. The public key goes on the client's server.
2. Every minute the client's server asks the CRM for its permit. The permit says: which client, which modules, open or stopped, valid until when.
3. The server checks the signature with the public key. A changed or copied permit does not work.
4. In the same call it sends its health report. Once an hour it also sends module totals.

Nobody has to upload keys by hand. The private key is never shown on screen or put in a client's project.

**If the CRM is offline**, the last permit keeps working for 15 days, so a paying client is never stopped by our fault. The founders get an alert on the first day.

**Copying.** Real protection comes from hosting: the server stays in Shotlin's account, the client gets no server login, and only the built program is installed. The key alone cannot stop somebody who has the full source code. Rust or assembly would not change that.

## 7. What happens in the software when it stops

| Who | Sees or can do |
|---|---|
| Customers | "The shop is under maintenance." No new orders. They can still follow a running order |
| Shop staff and riders | Can finish running orders, returns and refunds. Nothing new |
| Admin | Billing page: months unpaid, amount, Pay now, invoices, data export |

Nothing is deleted. Background work such as refunds and backups continues. Nosabar's agreement forbids a secret kill switch, so the billing page is always visible to the admin, also when everything is paid.

### Where it goes in the code

Both backends come from the same base, so one module, `src/modules/subscription`, serves both.

| Part | Place |
|---|---|
| Check on every request | `route()` and `open()` in `src/core/http.ts` |
| Fetch permit, send report | `everyMinute()` in `src/work.ts` |
| Client key and CRM address | `src/config/settings.ts` |
| Billing page for the admin | New admin routes and one dashboard page |

New routes are blocked during a stop unless they are marked as allowed. A test lists every route, so none can be forgotten.

## 8. Payments and GST

- **At first:** the UPI link and "Record payment" that the CRM has today. This is enough to run subscriptions.
- **Then:** Razorpay autopay on Shotlin's own account. The client approves once, and the month is charged by itself. The client's own Razorpay account, for their customers' payments, stays separate.
- Razorpay messages are checked by signature and saved once, so a repeated message never counts as two payments. A nightly check finds missed ones.
- When the price changes, a UPI autopay client must approve again, because Razorpay does not allow changing it.
- The GST invoice uses the CRM's existing invoice system and numbers. After payment it is issued and sent by itself. Both clients are in Punjab and Shotlin is in West Bengal, so it should be IGST.
- **For the accountant:** confirm IGST, and whether the invoice should be made on the due date or on payment.

## 9. When a client buys the software

1. The purchase is agreed in writing, and all late amounts are paid.
2. The full amount arrives, and the CRM makes the GST invoice.
3. Autopay is cancelled. No more monthly fees.
4. The CRM gives a permanent "purchased" permit, so nothing can stop during the handover.
5. The subscription module is removed from the code, and all tests are run again without it.
6. Code, database, keys and server are handed over, and the transfer record is signed.
7. The CRM keeps the payment history. Control and reports end.

## 10. New CRM tables

| Table | Holds |
|---|---|
| `subscriptions` | Client, project, agreement, price, go-live date, due day, days allowed, state, dispute, extra days |
| `subscription_modules` | Module, start date, end date, price |
| `subscription_periods` | One row per month: due date, amount, invoice, paid date |
| `subscription_events` | Full history |
| `client_installs` | Encrypted private key, public key, version, last contact, latest health |
| `client_usage_days` | Totals per client, module and day |
| `razorpay_events` | Each Razorpay message once |

They connect to the existing `clients`, `projects`, `invoices` and `payments` tables. One month can exist only once per subscription, so nobody is charged twice.

## 11. Build order

| Step | Build | Finished when |
|---|---|---|
| 1 | Subscriptions dashboard, months, days late, record payment, reminders | A test client goes from paid to 5 days late on a test clock, with the right numbers and messages |
| 2 | Key, permit, automatic stop and opening, billing page, in Nosabar's backend | A test client stops on day 6, a running order can be finished, and payment opens it again |
| 3 | The same module in Orkut's backend | The same tests pass there |
| 4 | Module use and server health | The dashboard shows real totals, and switching a server off gives an alert |
| 5 | Razorpay autopay and automatic GST invoice | In Razorpay test mode, one success, one failure and one repeated message are handled correctly |
| 6 | Purchase and removal | A copy of the project runs and passes its tests without the module |

After step 3 the module goes into the superapp template, so every new client has it from the start.

Until a client is live, automatic stop stays off for that client. For the first real case, the system shows the founders what it will stop one day before.

## 12. Needed before going live

- Go-live date, billing address, GSTIN if they have one, and billing contact for each client
- Approved WhatsApp message templates for reminders, because normal messages only work within 24 hours of the client's last message
- Razorpay account for Shotlin with Subscriptions switched on. You put the keys on the server yourself
- Hosting for both projects in Shotlin's account
- The 5-day stop written into future agreements. The present two require notice but name no number of days
- Confirmation that `Documents/orkut X shotlin` is the right project: its papers say Cyber Mobile, Bankura, while the agreement is for Orkut Mobile Accessories, Barnala
