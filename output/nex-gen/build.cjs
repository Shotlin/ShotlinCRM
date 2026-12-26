// Dooars Nex Gen subscription agreement. Usage: node build.cjs <output prefix> [provider signature png]
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require(require.resolve('playwright-core', { paths: [process.cwd(), __dirname] }));
const [out, signature] = process.argv.slice(2);
const A = path.join(process.env.HOME, '.claude/skills/shotlin-agreement/assets');
const REF = 'SHT-AGR-2612-NG-02', DRAFT = !signature, ISSUED = '26 December 2026';

// Money, in rupees before GST
const FEE = 5000, ADVANCE = 2500, BUYOUT = 50000, HALF = 9;
const inr = (n) => n.toLocaleString('en-IN');
const half = (n) => { const v = n * HALF / 100; if (!Number.isInteger(v)) throw Error('GST rounding'); return v; };
const gross = (n) => n + 2 * half(n);

const img = (f, m = 'image/png') => `data:${m};base64,${fs.readFileSync(f).toString('base64')}`;
const pages = [];
const page = (k, t, ...h) => pages.push(`<small>${k}</small><h2>${t}</h2>${h.join('')}`);
let sec = 0, cl = 0;
const section = (k, t, ...h) => page(k, t, ...h);
const start = (n) => { sec = n; cl = 0; return ''; };
const c = (title, text) => `<h3><i>${sec}.${++cl}</i>${title}</h3><p>${text}</p>`;
const box = (t, x) => `<aside><b>${t}</b>${x}</aside>`;
const table = (rows, cls = '') => `<table class="${cls}">${rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</table>`;
const cols = (l, r) => `<div class="row"><div class="col">${l}</div><div class="col">${r}</div></div>`;
const price = (n, l) => `<div><b>INR ${inr(gross(n))}</b>${l}</div>`;

const CLIENT = `<b>Dooars Nex Gen (OPC) Private Limited</b><br>Trade name: NEX GEN<br>Argha Paul · Director<br>46, Buxa Forest Road, near Loknath Mart, Kathaltala, Paschim Jitpur, Alipurduar, West Bengal 736123<br>GSTIN 19AAMCD7525L1Z1<br>CIN U47740WR2026OPC294297<br>Contact details: recorded at signing`;
const SHOTLIN = `<b>Shotlin Digital Product Studio</b><br>Sayan Mondal · Proprietor<br>Ground Floor, Old No. 39374, Holding 379/N, Banipur Palpara Ward 13, S.N. Dey Road, Habra, North 24 Parganas, West Bengal 743233<br>GSTIN 19HATPM4170H1Z1<br>hello@shotlin.in<br>+91 97758 45587`;

pages.push(`<small>${DRAFT ? 'Draft / for review' : 'Private agreement'}</small><h1>Nex Gen electrical<br>marketplace<br><em>subscription agreement</em></h1>
<div class="row price">${price(ADVANCE, 'Advance at signing, incl. GST')}${price(FEE, 'Every month, incl. GST')}${price(BUYOUT, 'Optional purchase later, incl. GST')}</div>
${cols(SHOTLIN, CLIENT)}
${box('Project overview', 'Many electrical shops sell on one platform under the client’s brand, to customers across India. The platform also handles repairs, wholesale (B2B) trade, customer sale requests and auctions. Shotlin delivers the full software within 30 calendar days of the start date and runs it on its own server for one monthly fee.')}
<p>Prepared ${ISSUED} · Effective on the date of the last signature</p>`);

start(1);
section('01 / Parties and plan', 'The agreement in brief',
  c('Parties', 'This agreement is between Shotlin Digital Product Studio, a proprietorship of Sayan Mondal (“Shotlin”), and Dooars Nex Gen (OPC) Private Limited, trading as NEX GEN and represented by its director Argha Paul (the “client”). The client’s address on page 1 is its GST place of business. Its address in the company records is C/O Pradip Roy, Kathaltala, near Resmi P.C.O, Bholardabri, Alipurduar, Jalpaiguri 736123, West Bengal.'),
  c('The platform', 'The platform is one multi-vendor marketplace for electrical goods. It includes the apps, website, POS, dashboard and server described in sections 2 to 11, set up with the client’s name, logo and colours.'),
  c('The plan the client chose', `Shotlin offered two choices for the same platform: a one-time purchase at INR ${inr(BUYOUT)} plus GST, or a subscription at INR ${inr(FEE)} per month plus GST. The client has chosen the <b>monthly subscription</b>. The one-time price is not payable now. It remains available as an option under clause 15.5.`),
  c('Words used here', '“Vendor” means a shop approved by the client to sell on the platform. “Go-live” is the date the website, dashboard, vendor app and Android customer app are available for real business use, recorded in writing by both parties. “Working day” means Monday to Friday, excluding public holidays in West Bengal.'),
  box('One fee for the whole platform', `INR ${inr(FEE)} plus GST per month covers every item in section 2 together. It is not charged per app or per shop.`));

start(2);
section('02 / What the plan includes', `What INR ${inr(FEE)} a month covers`,
  table([
    ['Included', 'What the client receives'],
    ['Customer app', 'Branded Android and iPhone app to shop, pay and track orders.'],
    ['Customer website', 'Shopping website with the same products, accounts and orders.'],
    ['Vendor app', 'Android and iPhone app with a separate login for each shop.'],
    ['Electric shop POS', 'Counter billing, shared stock and khata book for each vendor.'],
    ['Repair system', 'Customer repair requests, shop quotes and repair tracking.'],
    ['Wholesale (B2B)', 'Bulk prices, minimum quantity, requirements and quotations.'],
    ['Sale requests', 'Customers offer their used products and vendors send prices.'],
    ['Auctions', 'Auction creation, approval, live bidding and winner payment.'],
    ['Rider app', 'Android and iPhone app for local delivery with proof.'],
    ['Admin dashboard', 'Web control of shops, orders, all systems, money and reports.'],
    ['Server', 'Hosting, database, storage, SSL, monitoring and daily backups.'],
    ['Maintenance', 'Fixes for agreed features, routine updates and support.'],
    ['Setup and release', 'Branding, app builds, store submission help and a walkthrough.'],
  ]),
  box('No setup fee', 'There is no setup fee and no Shotlin charge for each extra vendor, product or order. Capacity is described in clause 14.2.'));

section('02 / What the plan includes', 'Costs outside the monthly fee',
  '<p>The client pays these providers directly, in its own accounts. Shotlin asks for written approval before adding any other paid service.</p>',
  table([
    ['Item', 'Who is paid and when'],
    ['Google Play account', 'Google charges US$25 once. The client may instead use Shotlin’s Google Play account free of charge.'],
    ['Apple developer account', 'Apple charges US$99 per year. It is needed only to publish the iPhone app.'],
    ['Domain name', 'Registration and yearly renewal, paid to the domain company.'],
    ['OTP messages', 'SMS registration and credits, or WhatsApp message charges, paid to the provider.'],
    ['Payment gateway', 'The gateway’s charge on each online payment.'],
    ['Maps', 'Usage above the map provider’s free monthly allowance.'],
    ['Courier', 'Shipping, return and cash-on-delivery charges.'],
    ['Shop equipment', 'Computers, phones, barcode scanners, printers, paper and internet.'],
  ]),
  '<p>Provider prices are set by those companies and may change.</p>',
  c('Not part of this plan', 'Other business modules such as grocery, food delivery or home services, automatic courier or accounting-software connections, automatic splitting of payments to vendors, a separate offline POS, GST return filing, product data entry, advertising and additional languages. These can be added by written agreement on scope, price and time. One more ready-made Shotlin module costs INR 1,500 per month plus GST.'));

start(3);
section('03 / Customer app and website', 'Shopping across many shops',
  c('Finding products', 'Customers sign in with OTP, save addresses and browse by category, brand or shop. They can search and filter fans, lights, wires, switches, appliances and other approved electrical goods. Each product shows photos, price, stock, seller, warranty and details such as wattage, voltage, size and colour.'),
  c('Cart and checkout', 'The app checks the delivery PIN code and stock, then shows product price, discount, tax, delivery charge and final total before the customer confirms. Payment is by the client’s online gateway or cash on delivery where the client allows it.'),
  c('Orders from more than one shop', 'Before the build starts, the client chooses whether a cart may hold products from one shop or several. If several, the platform creates a separate order for each shop with its own delivery and status.'),
  c('After the order', 'Customers see order history, payment status, delivery stage and tracking details. They can request cancellation, return, refund or warranty help under the client’s policy, and rate products.'),
  c('Website', 'The website offers the same catalogue, login, cart, checkout and order history on mobile and desktop browsers.'),
  box('Acceptance test', 'Search for a ceiling fan, choose a colour and place an order to a PIN code outside West Bengal. The total and reference match in the customer app, vendor app and admin dashboard.'));

start(4);
section('04 / Vendor app', 'Each shop runs its own counter',
  c('Joining the platform', 'A shop applies with its business, GST and bank details. The client reviews the application and approves, rejects, pauses or removes the shop. A vendor sees only its own business.'),
  c('Products and stock', 'Vendors add products with brand, model, photos, price, tax rate, HSN code, stock and warranty period. Goods can be sold by piece, box, coil or metre. Low-stock products are highlighted.'),
  c('Orders', 'Vendors receive new orders, accept or decline them with a reason, pack them and hand them to a rider or courier. They can see returns and refund status.'),
  c('Sales and settlement', 'Vendors see online and counter sales, commission, and the amount due or already paid by the client. Shop owners can create staff logins with limited access.'),
  box('Acceptance test', 'Approve two test shops. Each adds products and receives an order. Neither shop can open the other’s products, orders or sales.'));

start(5);
section('05 / Electric shop POS', 'Counter billing and shop plans',
  c('Billing', 'Staff search by product name, code or barcode, add items by piece, box, coil or metre, apply an allowed discount and prepare a numbered GST bill. The bill can be printed on compatible equipment or shared as a file. It can show the warranty period and serial number when the shop enters them.'),
  c('One stock for shop and online', 'Counter and online sales reduce the same stock. Cancelled orders and inspected returns can be added back once. Stock received and corrections are recorded with a reason.'),
  c('Payments and khata', 'Staff record cash, UPI, card or credit. The khata book keeps each customer’s balance, part payments and statement. The day report compares bills, returns and collections.'),
  c('POS plans for vendors', 'The client may offer the POS to its vendors free or as a paid plan. In the admin dashboard it can set a plan name, fee and validity, record payment, and switch a shop’s POS access on or off. The client decides and collects this fee. Shotlin takes no share of it.'),
  c('Limits', 'The POS needs internet and equipment supplied by the shop. Each shop is responsible for its tax rates, bill details and GST returns.'),
  box('Acceptance test', 'Start with 100 metres of wire. Sell 30 metres at the counter and 20 metres online. The stock shows 50 metres, and both sales appear in the report.'));

start(6);
section('06 / Repair system', 'From repair request to return',
  c('Customer request', 'The customer selects the product, brand and problem, adds details and photos, and chooses pickup or a shop visit. The request receives its own number and appears in the customer’s history.'),
  c('Quotes from repair shops', 'Vendors approved for repair see suitable requests in their area and send a price for labour, parts and tax. The customer compares price, distance and rating, then selects one shop. The customer’s phone number and full address are shown only to the selected shop.'),
  c('Vendor repair work', 'The shop keeps a repair price list and updates each job through received, inspection, repair, quality check and ready for return. It records parts, photos, advance, final payment and warranty.'),
  c('Price changes', 'If inspection shows extra work, the shop sends a new price. Extra paid work starts only after the customer approves it. If the customer declines, the shop records the return and any inspection charge that was shown earlier.'),
  c('Bulk repair', 'A vendor or business can send several products in one request. Each product has its own problem, photos and price.'),
  box('Acceptance test', 'Request a fan repair. Two shops quote and the customer selects one. The shop raises the price, and work cannot continue until the customer approves. Complete the job and check its bill and history.'));

start(7);
section('07 / Wholesale and B2B', 'Bulk trade between businesses',
  c('Who can use it', 'Approved vendors and business buyers use wholesale in the vendor app. The client approves each business. Ordinary customers do not see wholesale prices.'),
  c('Wholesale products', 'A seller sets a wholesale price, minimum order quantity and available stock for a product. The buyer adds products to a separate wholesale cart. The app does not accept less than the minimum quantity.'),
  c('Buying requirements', 'A buyer can post a requirement with product, quantity, target price and delivery place. Sellers send quotations. The buyer compares them and awards the order to one seller.'),
  c('Payment and dispatch', 'The order shows the full amount, any agreed advance and the remaining balance. Seller and buyer see packing, dispatch and delivery status, and the GST invoice.'),
  c('Credit and disputes', 'Any credit is given by the seller at its own risk. Buyer and seller settle quality, shortage and payment disputes under the client’s B2B policy. The platform keeps the order and payment record.'),
  box('Acceptance test', 'Set a minimum of 50 LED bulbs. An order for 20 is blocked and an order for 50 is accepted. Post a requirement, receive two quotations and award one. An ordinary customer cannot see the wholesale price.'));

start(8);
section('08 / Customer sale requests', 'Customers sell their used products',
  c('Creating a request', 'A customer who wants to sell a used electrical or electronic product selects its type, brand and condition, adds photos and may enter an expected price. This is a request and not a confirmed sale.'),
  c('Offers from vendors', 'Approved vendors in the area review the request and send an offer. The customer compares offers and accepts one or declines all of them.'),
  c('Pickup and inspection', 'The customer chooses pickup or a shop visit. The vendor checks the product, its condition and proof of ownership. If the product differs from the request, the vendor sends a revised price. The customer must accept it before the sale can close.'),
  c('Payment to the customer', 'The vendor pays the customer directly and records the amount, method and reference. The request then closes with its full history. Shotlin does not buy products, hold this money or guarantee a price.'),
  c('Limits set by the client', 'The client decides which products are allowed, which vendors may buy, the service area and the ownership documents required.'),
  box('Acceptance test', 'Submit one used product and receive offers from two vendors. Accept one, then revise the price after inspection. The sale cannot close until the customer accepts the new price.'));

start(9);
section('09 / Auctions', 'Creating and running an auction',
  c('Auction creation', 'The client or an approved vendor creates an auction with product, photos, quantity, starting price, bid step, start time and end time. A hidden minimum price and a “buy now” price are optional.'),
  c('Approval', 'A vendor’s auction opens only after the client approves it. The client can reject, pause or cancel an auction, with a reason. Auction stock is set aside so it cannot be sold elsewhere at the same time.'),
  c('Live bidding', 'Customers join, see the current price and time left, and place bids in the app or website. The app alerts a customer who has been outbid. A bid near the end can extend the time by a period set by the client. A seller cannot bid on its own auction.'),
  c('Closing and payment', 'The highest valid bidder wins and pays within the time set by the client. If payment is missed, the next bidder may receive an offer. If there is no bid or the minimum price is not reached, the product stays unsold and returns to stock.'),
  c('Deposit', 'The client may ask bidders for a deposit. A winner’s deposit is adjusted against the price. Other bidders’ deposits are returned.'),
  c('Auction rules', 'The client publishes the bidding, payment and cancellation rules and checks that each auction is lawful. Shotlin provides the software and is not the seller or auctioneer.'),
  box('Acceptance test', 'Create an auction starting at INR 1,000 with a bid step of INR 100. After a bid of INR 1,100, a bid of INR 1,150 is refused and INR 1,200 is accepted. At closing, the highest bidder wins.'));

start(10);
section('10 / Delivery', 'Local riders and pan-India courier',
  c('Local delivery by rider', 'The client or an authorised vendor assigns nearby orders to a rider. The rider app shows pickup and drop details, opens navigation, updates each stage and records an OTP or other agreed proof. It also shows completed deliveries and cash to be handed over.'),
  c('Delivery across India', 'For other cities, the vendor ships through a courier chosen by the client or vendor. Staff enter the courier name and tracking number, and the customer sees them in the app. The client sets PIN codes, delivery charges, expected times and cash-on-delivery rules.'),
  c('Failed delivery and returns', 'Staff record the reason, a new attempt or return to the shop. Goods go back into saleable stock only after inspection. Each refund is linked to its original order.'),
  c('Who is responsible', 'The client and its vendors arrange riders, couriers, packing, insurance and claims for lost or damaged goods. Shotlin provides the software and does not transport goods. Live rider location depends on the rider’s phone, permission and network.'),
  box('Acceptance test', 'Assign a local order to one rider and confirm another rider cannot open it. Send a second order by courier and confirm the customer can see the tracking number.'));

start(11);
section('11 / Admin dashboard', 'Control of the whole marketplace',
  table([
    ['Area', 'What the client can do'],
    ['Vendors', 'Approve or pause shops, check submitted details, set commission and manage POS plans.'],
    ['Products', 'Manage categories and brands, and review or hide listings.'],
    ['Orders', 'See every order, shop, payment and delivery stage. Handle cancellations, returns and exceptions.'],
    ['Riders and delivery', 'Approve riders, assign local orders, and set delivery zones, PIN codes and charges.'],
    ['Payments', 'See collections, commission, refunds and the balance due to each vendor. Record vendor payouts.'],
    ['Repair and B2B', 'Approve repair shops and business buyers. Follow repair jobs, wholesale orders and disputes.'],
    ['Sales and auctions', 'Follow customer sale requests. Approve, pause or cancel auctions and see bids and payments.'],
    ['Marketing', 'Manage banners, coupons, featured products and app notifications.'],
    ['Reports', 'View and export sales by date, shop, product and payment.'],
    ['Staff', 'Create staff logins with limited permissions and see important changes.'],
  ]),
  c('Customer money', 'Customer payments go to the client’s own payment gateway or are collected by its riders, couriers or vendors. The client pays its vendors. The platform calculates and records commission and settlement. Shotlin does not receive or hold customer or vendor money.'),
  box('Acceptance test', 'Set a 5% commission and complete an order for goods worth INR 1,000 before delivery charges. The dashboard shows INR 50 as commission and INR 950 as the vendor’s balance.'));

const row = (t, n) => [t, inr(n), inr(half(n)), inr(half(n)), inr(gross(n))];
start(12);
section('12 / Fees', 'Payments and GST',
  table([
    ['Amounts in INR', 'Base', 'CGST 9%', 'SGST 9%', 'Total'],
    row('50% advance at signing', ADVANCE),
    row('50% on acceptance', FEE - ADVANCE),
    row('First month total', FEE),
    row('Each later month', FEE),
    row('Optional purchase, clause 15.5', BUYOUT),
  ], 'money'),
  c('First month', 'The two halves together pay for the first live month. Work starts after the advance clears. The balance is due within 5 calendar days of acceptance and before public release.'),
  c('Later months', 'The first renewal date is one calendar month after go-live. Later renewals fall on the same date each month, or on the last day of a shorter month. Each payment is due within 5 calendar days of the renewal date.'),
  c('If the client delays release', 'Once the build is accepted, the client completes its release steps promptly. If release is held up for more than 15 calendar days only because the client has not given an account, document, approval or the balance, the 16th day after acceptance is treated as the go-live date for billing. Google or Apple review time and Shotlin’s own delays do not count.'),
  c('Price stability', 'The monthly fee for the scope in this agreement changes only by written agreement. If the government changes the GST rate, only the tax changes.'));

section('12 / Fees', 'Late payment and invoices',
  c('Reminder and pause', 'If a payment is more than 7 calendar days past its due date and Shotlin has sent a written reminder, Shotlin may pause the apps, website, POS and dashboard until it is paid. Shotlin will not delete data because of a pause. During the pause it helps the client complete or cancel open orders and obtain necessary records.'),
  c('Starting again', 'Shotlin restores service within one working day after the overdue amount clears, unless an outside provider prevents it. There is no reconnection fee. The renewal date stays the same, and paused days caused by late payment are not credited.'),
  c('Genuine billing dispute', 'The client may dispute an amount in writing with reasons and pays the part that is not disputed. Shotlin does not pause service only because of a genuine dispute while both parties are resolving it.'),
  c('Long non-payment', 'If an undisputed amount remains unpaid 30 calendar days after its due date, Shotlin may end this agreement by written notice. Fees for service provided up to that date remain payable. Clauses 16.4 and 16.5 then apply.'),
  c('Invoices and payment', 'Shotlin issues a GST invoice for each payment. The client pays only to Shotlin’s official bank account, UPI or payment link. A screenshot is not proof that money has been received.'),
  c('Tax deducted by the client', 'If the law requires the client to deduct income tax from a payment, it deposits the tax and gives Shotlin the certificate within the legal time limit. GST is paid in full.'));

start(13);
section('13 / Delivery', 'From signing to launch',
  box('Full software delivery within 30 calendar days', 'Shotlin delivers the complete working software in sections 3 to 11, ready for testing, within 30 calendar days of the start date. The start date is the day when both parties have signed, the advance has cleared and Shotlin has the inputs in clause 13.1. Shotlin confirms the start date and delivery date in writing on that day.'),
  c('Client inputs', 'The client gives its app name, logo, colours, categories, sample products, commission, delivery and return rules, policies, and one contact person who can approve decisions. It arranges payment gateway, domain and store accounts in time for release.'),
  c('Design approval', 'Shotlin shares the main screens for approval. Two rounds of corrections to the agreed design are included. A new direction after approval is a change under clause 13.6.'),
  c('Testing', 'The client tests the build within 10 working days and sends written acceptance or one list of defects that can be reproduced. Shotlin corrects defects in the agreed features at no extra charge. The client then has 5 working days to retest the corrected build.'),
  c('Acceptance', 'The build is accepted when the client confirms in writing or uses it for real business. If the client sends no reply within the testing or retesting time, Shotlin sends a written reminder. If there is still no reply within 5 working days after it, the build is treated as accepted. Defects found later are still fixed under clause 14.3.'),
  c('Release', 'The 30 days do not include client testing or app store review. After acceptance and the balance payment, Shotlin sets up the live platform and submits the apps. Google and Apple decide their own approvals and timing. Shotlin corrects technical rejections caused by its work.'),
  c('Changes and delays', 'New work starts only after both parties agree its price and time in writing. A late input or approval extends the schedule by the time actually lost. If the client does not respond for 30 working days despite a reminder, Shotlin may put the project on hold and agree a new delivery date.'));

start(14);
section('14 / Server and support', 'Running the platform every month',
  c('Server', 'While the subscription is active, Shotlin provides and manages the server, database, ordinary storage, security certificate, monitoring and daily backups. The client does not buy a separate server.'),
  c('Capacity', 'The server is planned for 10,000 to 20,000 daily users under the launch workload agreed before release. This is a planning target. It is not a promise of that many users at the same moment or of unlimited storage and traffic. If the business outgrows the plan, Shotlin explains the options and price, and upgrades only after written approval.'),
  c('Support', 'During paid service, Shotlin corrects defects in the agreed features at no extra charge. The client reports a problem with the screen, time, order number and steps. Shotlin confirms that it has started looking into it within these times. The time needed to fix it depends on the cause.'),
  table([
    ['Problem', 'First response'],
    ['Critical: customers cannot order or pay, or no shop can bill', 'Within one working day'],
    ['Other: a feature has an error but main work can continue', 'Within two working days'],
    ['New feature or change', 'Written estimate before any work starts'],
  ], 'wide'),
  c('Outside Shotlin’s control', 'Payment gateways, SMS and WhatsApp, maps, couriers, app stores and internet providers run their own services. Shotlin helps find and work around a problem but is not responsible for their outages, prices or rules.'),
  c('Safe use', 'The client gives each staff member a separate login, keeps passwords private and removes access when someone leaves. Shotlin limits its own access to what the service needs and gives reasonable notice of planned maintenance.'));

start(15);
section('15 / Ownership', 'Software, brand and business data',
  c('Software', 'Shotlin owns the platform software, source code, designs and tools. While the subscription is paid, the client may use the branded platform for its marketplace and let its vendors, riders, staff and customers use it. The monthly plan does not include source code.'),
  c('Fair use of the software', 'The client may not copy, resell or rent the software as a product, or try to extract its source code. Offering POS plans to its own vendors under clause 5.4 is allowed.'),
  c('Client’s property', 'The client owns its name, logo, content, own accounts and business data, including customer, vendor, product, stock, order and billing records, subject to the law and each person’s rights. Shotlin uses this data only to provide the service. It does not sell it or give it to another client.'),
  c('Shotlin’s other work', 'Shotlin may use its general software for other clients, without the client’s brand, data or confidential information. Shotlin may show the client’s name and public screens in its portfolio unless the client objects in writing.'),
  c('Option to buy later', `While this agreement is active and all dues are clear, the client may buy the platform for INR ${inr(BUYOUT)} plus GST, a total of INR ${inr(gross(BUYOUT))} at the current rate. Monthly fees already paid are for service and do not reduce this price unless both parties agree in writing. Monthly fees stop when the full price is received.`),
  c('What the purchase gives', 'After full payment and a signed handover record, Shotlin gives the source code of the client’s apps, website, POS and dashboard, with a permanent right to use, change and host it for the client’s own business. Shotlin keeps its reusable software, and the client may not sell the code as a product. Later hosting and support are agreed separately.'));

start(16);
section('16 / Ending the plan', 'Cancellation, refunds and data',
  c('No fixed term', 'The subscription continues month to month. Either party may stop renewal by written notice before the next renewal date. Service continues until the end of the paid month, and no later fee is charged.'),
  c('Serious breach', 'If one party seriously breaks this agreement, the other may send written notice describing the problem. If it is not corrected within 10 working days, the other party may end the agreement. Clause 12.8 applies to non-payment.'),
  c('Refunds', 'The advance pays for design and setup and is not refundable once work starts. A paid month is not refunded only because the platform was not used. If Shotlin fails to deliver for reasons within its control and does not correct this within 10 working days of written notice, it refunds the undelivered part in proportion. Rights that the law does not allow the parties to remove still apply.'),
  c('Data after closing', 'Shotlin keeps the business data for 3 months after the agreement ends. On written request in that time, it gives an authorised person one complete export in a common format such as CSV, at no charge. Source code is not part of the export.'),
  c('Deletion', 'After 3 months and a written notice to the client, Shotlin deletes the data, except records the law requires it to keep. Backup copies expire in their normal cycle.'),
  box('Open business at closing', 'The client remains responsible for pending orders, refunds, warranties, vendor balances and rider payments. Both parties cooperate so that customers and vendors are informed properly.'));

start(17);
section('17 / Responsibilities', 'Who takes care of what',
  table([
    ['Shotlin', 'Client'],
    ['Builds and delivers the features in this agreement.', 'Gives correct inputs, approvals and accounts on time.'],
    ['Runs the server, backups and monitoring.', 'Runs the marketplace and answers customers, vendors and riders.'],
    ['Corrects defects in the agreed features.', 'Checks vendors and keeps products, prices and policies accurate.'],
    ['Protects the data it handles.', 'Collects data lawfully and publishes the required privacy and customer notices.'],
    ['Uses software it has the right to use.', 'Uses names, photos and content it has the right to use.'],
  ], 'even'),
  c('Electrical products', 'The client and its vendors are responsible for the safety, quality, required certification, labels, warranty, installation and lawful sale of every product. Shotlin does not check, sell, install or guarantee goods.'),
  c('Repairs, used goods and auctions', 'The client and its vendors are responsible for repair quality, products in their custody, proof that used goods are lawfully owned, wholesale credit, auction rules and returning deposits.'),
  c('Marketplace law and tax', 'The client obtains the registrations and meets the duties that apply to an online marketplace. These include consumer protection, grievance handling, GST and any tax it must collect from vendors’ sales. It takes advice from its own accountant.'),
  c('Claims by others', 'The client covers Shotlin’s proven direct loss from another person’s claim about products, repairs, used goods, auctions, vendors, riders, refunds, client content or the client’s legal duties, except where Shotlin caused it. Shotlin covers the client’s proven direct loss from a claim that Shotlin’s own code violates another person’s rights, within the limit in clause 18.3.'),
  c('Business results', 'Shotlin does not guarantee sales, profit, number of users or service without interruption.'));

start(18);
section('18 / General terms', 'Protection for both parties',
  c('Confidentiality', 'Each party keeps the other’s private business information, prices, passwords and data confidential, and shares it only with people who need it for this work or when the law requires it. This duty continues after the agreement ends.'),
  c('Security incidents', 'Shotlin uses reasonable security, including encrypted connections, limited access and backups. It informs the client promptly if it learns of a serious incident affecting the client’s data. No system can be guaranteed completely secure.'),
  c('Limit of liability', 'Each party is responsible for proven direct loss caused by its breach. As far as the law allows, Shotlin’s total liability is limited to the fees the client paid in the 6 months before the claim. Neither party is liable for lost profit or indirect loss. These limits do not apply to fraud, deliberate wrongdoing or liability that the law does not allow to be limited.'),
  c('Events beyond control', 'A party is excused for delay caused by an event outside its reasonable control if it informs the other promptly and reduces the effect. Payment for service already provided remains due.'),
  c('Disputes', 'Indian law applies. The parties first try to settle a dispute in writing for 15 working days. If it is not settled, it goes to one arbitrator appointed by both parties, seated in Kolkata, West Bengal, with proceedings in English. Courts at Kolkata have jurisdiction where court action is allowed.'),
  c('Notices and changes', 'Notices are sent in writing to the email or WhatsApp number recorded in section 19. Changes to this agreement must be in writing and accepted by both parties.'),
  c('Full agreement', 'This agreement replaces earlier proposals, chats and calls about this project. If one term is invalid, the others continue. Both parties will meet any stamping requirement that applies.'));

section('19 / Project record', 'Launch checks and contacts',
  '<p>Shotlin demonstrates these checks with test records before acceptance. The acceptance tests in sections 3 to 11 also apply.</p>',
  table([
    ['Check', 'Result needed'],
    ['Customer order', 'A customer orders and pays in test mode. The order reaches the correct shop.'],
    ['Pan-India delivery', 'An allowed PIN code shows its charge. A blocked PIN code cannot be used for delivery.'],
    ['POS and stock', 'Counter and online sales reduce the same stock without counting twice.'],
    ['Return', 'A returned product goes back to stock once, after inspection. The refund links to the order.'],
    ['Commission', 'The dashboard and vendor app show the same commission and balance.'],
    ['Access', 'Customers, vendors, riders and staff see only what they are allowed to see.'],
    ['Data', 'A sample export opens correctly, and a backup has been completed.'],
  ]),
  table([
    ['Detail', 'Record'],
    ['App and website name', 'Given in writing by the client before the start date'],
    ['Client email and WhatsApp', 'The number given at signing, and the email the client confirms in writing'],
    ['Shotlin email and WhatsApp', 'hello@shotlin.in · +91 97758 45587'],
    ['Start date', 'Confirmed in writing under section 13'],
    ['Full software delivery date', 'Within 30 calendar days of the start date'],
    ['Go-live date', 'Confirmed in writing by both parties at launch'],
  ]));

const sig = (n, who, id) => `<b>${n}</b><br>${who}<div class="sign" id="${id}">${signature && id === 'provider' ? `<img src="${img(signature)}">` : ''}</div>${signature && id === 'provider' ? `Signed for Shotlin · ${ISSUED}` : 'Authorised signature and date'}`;
page('20 / Signatures', 'Signatures and acceptance',
  '<p>Each person signing confirms that they have authority to act for the party named below. By signing, both parties accept the scope, fees, delivery, ownership, late payment and cancellation terms in this agreement. It takes effect on the date of the last signature.</p>',
  box('Payment and delivery summary', `INR ${inr(gross(ADVANCE))} at signing and INR ${inr(gross(FEE - ADVANCE))} on acceptance cover the first live month. The full software is delivered within 30 calendar days of the start date. Each later month is INR ${inr(gross(FEE))}. All amounts include 18% GST. The purchase option of INR ${inr(gross(BUYOUT))} is payable only if the client chooses it later.`),
  cols(sig('Dooars Nex Gen (OPC) Private Limited', 'Argha Paul · Director', 'client'), sig('Shotlin Digital Product Studio', 'Sayan Mondal · Proprietor', 'provider')),
  '<h3>Signing record</h3><p>For electronic signing, the accompanying record shows the signer’s name and the date and time of signing. Each party keeps a completed copy.</p>');

let css = fs.readFileSync(path.join(A, 'print.css'), 'utf8');
for (const [name, s] of [['Display', 'bricolage'], ['Body', 'geist'], ['Instrument', 'instrument']]) {
  const f = fs.readdirSync(A).find((x) => x.startsWith(s) && x.endsWith('woff2'));
  css += `@font-face{font-family:${name};src:url(${img(path.join(A, f), 'font/woff2')})}`;
}
css += `em{font-family:Instrument;font-style:italic}.wide td:first-child{width:62%}h1{font-size:42pt}h2{margin-bottom:16pt}h3{font-size:13pt;margin:12pt 0 4pt;letter-spacing:-.025em}h3 i{font-style:normal;color:#b93208;margin-right:7pt}p{margin-bottom:7pt}
article{font-size:10.8pt;line-height:1.46}td{padding:7.5pt 9pt}table{margin:10pt 0 12pt;font-size:10.3pt}td:first-child{width:30%}
.even td{width:50%!important;font-weight:400!important}.even tr:first-child td{font-weight:600!important}
.money td:first-child{width:40%}.money td:not(:first-child){text-align:right;font-variant-numeric:tabular-nums}
aside{padding:11pt 13pt;margin:12pt 0}.price{margin:18pt 0}.cover .col{font-size:9.6pt}`;
const marker = DRAFT ? 'DRAFT / FOR REVIEW' : 'PRIVATE AGREEMENT';
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Nex Gen electrical marketplace subscription agreement</title><style>${css}</style>${pages.map((v, i) => `<section class="${i ? '' : 'cover'}"><header><img src="${img(path.join(A, 'shotlin.png'))}"><span>${REF} · Subscription agreement</span></header><article>${v}</article><footer>shotlin.in · ${marker}<span>${String(i + 1).padStart(2, '0')} / ${pages.length}</span></footer></section>`).join('')}</html>`;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await browser.newPage();
    await p.emulateMedia({ media: 'print' });
    await p.setContent(html);
    await p.evaluate(() => document.fonts.ready);
    const r = await p.evaluate(() => {
      const s = [...document.querySelectorAll('section')];
      const room = s.map((x, i) => [i + 1, Math.round((x.querySelector('footer').getBoundingClientRect().top - x.querySelector('article').getBoundingClientRect().bottom) * 0.75), x.scrollWidth > x.clientWidth]);
      const fields = [...document.querySelectorAll('.sign')].map((el) => { const q = el.getBoundingClientRect(), b = el.closest('section').getBoundingClientRect(); return { id: el.id, role: el.id === 'client' ? 'client' : 'developer', page: s.indexOf(el.closest('section')) + 1, x: (q.left - b.left) / b.width, y: (q.top - b.top) / b.height, w: q.width / b.width, h: q.height / b.height }; });
      return { room, fields, broken: [...document.images].filter((x) => !x.naturalWidth).length };
    });
    console.log('space left (pt) per page:', r.room.map(([n, v]) => `${n}:${v}`).join(' '));
    const bad = r.room.filter(([, v, wide]) => v < 6 || wide);
    if (bad.length || r.broken) throw Error('Pages do not fit: ' + JSON.stringify(bad));
    fs.writeFileSync(out + '.fields.json', JSON.stringify(signature ? r.fields.slice(0, 1) : r.fields, null, 2));
    await p.pdf({ path: out + '.pdf', preferCSSPageSize: true, printBackground: true });
  } finally { await browser.close(); }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
