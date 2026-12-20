exec(open('tmp/digidab/scan.py').read().split('for i,p')[0])
from PIL import Image
import os,json,textwrap
T='tmp/digidab/'
out='output/pdf/Shotlin-DigiDab-v2-Servicing'
os.makedirs('output/pdf',exist_ok=True)
ink=(.085,.075,.065);orange=(.75,.21,.035);paper=(.986,.981,.973);muted=(.32,.29,.26)
fonts={k:f.Font(fontfile=T+k+'.ttf') for k in ['geist','bricolage','instrument']}
def put(p,x,y,t,size=10,width=499,font='geist',color=ink):
 size=min(size,width/fonts[font].text_length(t,fontsize=1))
 assert size>6.45,(t,size)
 p.insert_text((x,y),t,fontsize=size,fontname='latest'+font,fontfile=T+font+'.ttf',color=color)
def wrap(t,width=495,size=10.5):
 a=['']
 for w in t.split():
  s=(a[-1]+' '+w).strip()
  if fonts['geist'].text_length(s,fontsize=size)>width:a.append(w)
  else:a[-1]=s
 return a
toc=d.get_toc()
logo=d[0].get_image_info(xrefs=True)[-1]['xref']
signed='--authorized' in sys.argv
for i,p in enumerate(d):
 n=i+1
 patches=[]
 for b in p.get_text('dict')['blocks']:
  for l in b.get('lines',[]):
   t=''.join(s['text'] for s in l['spans'])
   s=l['spans'][0];x,y=s['origin'];z=s['size'];r=f.Rect(l['bbox']);u=t
   if t.startswith('PAGE ') and 'OF 30' in t:u='PAGE '+str(n if n<30 else 36)+' OF 36'
   u=u.replace('25 days','45 days').replace('25-day','45-day').replace('V1.0','V2.0').replace('Version 1.0','Version 2.0').replace('Document date: 18','Document date: 19').replace('Annexures A to E','Annexures A to F')
   u=u.replace('as narrowed by Annexure A','as defined by Annexures A and F').replace('Four-role influencer-campaign operations platform','Campaign operations, order verification and accounts').replace('shotlin.com','shotlin.in')
   if n==1 and t.startswith('30 days free'):u='7 months of servicing and 30 days of defect warranty from Go-live'
   if t=='Post-launch warranty':u='Post-launch service'
   if t.startswith('30 days of free defect'):u='Seven months of servicing and a 30-day warranty run together from'
   if 'optional support plan afterwards' in t:u='Go-live. Clause 7 sets the coverage and response targets.'
   if n==6 and t.startswith('Full consideration; warranty'):u='Full consideration. Support'
   if n==6 and t.startswith('begins (clause 7)'):u='runs from Go-live (clause 7)'
   if n==10 and 536<r.y0<595:
    p.add_redact_annot((r.x0,r.y0+3,r.x1,r.y1-3),fill=False)
    continue
   if n==6:
    if t.startswith('Shotlin will complete'):u='Shotlin will deliver the full scope within 45 calendar days from Effective Kickoff (Day 1). M2 targets Day 12.'
    if t.startswith('day plan in'):u='Annexure F provides for rolling releases, full staging by Day 35 and Go-live by Day 45. M3 follows clause 5.5.'
    if t.startswith('25. The plan'):u='The delivery commitment is subject to clause 4.4, including delays outside Shotlin’s control (for example'
   if n==3 and t.startswith('Request for its stated'):u='Request for its stated subject, (2) Annexure F for express changes, then the body, (3) A, C and D, (4) Decision Register entries'
   if n==20:u=u.replace('Telegram group/channel features, voice','Group administration, channels, voice')
   if n==26:
    u={'19-22':'19-42','20-25':'36-45','Feature':'Core demo','complete Day 20':'on Day 20','notice: Day 25;':'by Day 45, then','Go-live and M3':'Go-live'}.get(t,u)
   if n==30:u=u.replace('in Annexure A, the total','in Annexures A and F, the total')
   if t!=u:
    mid=(r.y0+r.y1)/2
    p.add_redact_annot((r.x0,mid-1,r.x1,mid+1),fill=False)
    patches.append((x,y,u,z, (315 if n==1 and x>220 and 'servicing' in u else 279 if n==2 and 530<y<560 else 69 if n==6 and x>400 else min(547-x,r.width+5) if n!=6 else 499),'bricolage' if z>15 or t.startswith('PAGE ') else 'geist'))
 if n==30 and not signed:p.add_redact_annot((302,361,400,425),fill=False)
 if patches:
  p.apply_redactions(images=2 if n==30 and not signed else 0,graphics=0)
  for args in patches:put(p,*args)
 if n==10:
  put(p,48,547,'7.5   Seven months of included servicing',11,495,'bricolage')
  for k,line in enumerate([
   'For seven calendar months from Go-live, Shotlin will provide technical support, troubleshoot issues, fix defects',
   'and make minor performance improvements to the agreed software at no extra fee. The first 30 days overlap the',
   'warranty. Clauses 7.2 and 7.3 apply throughout. New features, hosting administration and third-party costs are',
   'excluded. Further service requires a separate agreement. The Client may appoint another maintainer under clause 9.4.'
  ]):put(p,48,562+k*12.5,line,9.2)
 if n==1:put(p,48,682,'V2.0   /   Expanded scope and delivery tests in Annexure F, pages 30 to 35',11,495,'bricolage',orange)
 if n==30:
  if not signed:
   p.draw_rect((302,360,402,426),fill=(.949,.936,.912),color=None)
   p.draw_line((304,423),(448,423),color=muted,width=.5)
  put(p,48,517,'Execution record',16,490,'bricolage')
  for j,line in enumerate(wrap('This version supersedes the previous unsigned client copy. Both parties accept the six annexures, including the additional functions, delivery tests and GitHub transfer in Annexure F. The fee includes these additions and seven months of servicing from Go-live. Ownership passes only on full payment under clause 9.')):
   put(p,48,543+j*16,line,10.5)
  put(p,48,641,'SONI ENTERPRISES    /    DIGIDAB                                     SHOTLIN    /    V2.0',9,496,'bricolage',orange)
pages=[]
def add(title,subtitle,items,check):pages.append((title,subtitle,items,check))
add('Delivery in 45 calendar days','The fixed price covers the expanded scope.',[
('F1.1   What the parties are buying','This annexure forms part of the signed Agreement and expands Annexures A to E. It governs its express changes under clause 1.4. The 19 December DigiDab product deck and working discussion inform these terms. Illustrative volumes, model names, timing estimates, mock data and charts do not create separate warranties. Read references to the scope in Annexure A as including F. Clauses 8 and 10.5 continue to apply.'),
('F1.2   Days 1 to 12   /   First working release','The clock starts under clause 4.2. DigiDab supplies sample proofs, a dashboard reference, campaign rules and a finance contact. Shotlin demonstrates the foundation, four original roles and operations on staging. M1 is INR 16,354.80 on signing. M2 is INR 16,354.80 against the working release in clause 2.3.'),
('F1.3   Days 13 to 35   /   Rolling delivery','By Day 20 Shotlin demonstrates core finance, reports and the portal. By Day 28 it demonstrates campaign intake, proof checks, queues and finance controls. By Day 35 DigiDab receives the complete agreed functionality on staging for end-to-end testing. Shotlin supplies progress and access under clause 4.3.'),
('F1.4   Days 36 to 45   /   Production','Add the tests in F2 to F5 to the Go-live checklist in D and record evidence. The parties test live configuration, roles, backup recovery, data matching and reports. Shotlin corrects failures, trains operators and completes Go-live by Day 45 subject to clause 4.4. M3 of INR 16,850.40 follows the stabilisation test in clause 5.5. Early completion requires the same evidence.'),
], 'INR 42,000 fee + INR 7,560 GST = INR 49,560. No fourth milestone or additional development fee applies to this annexure.')
add('Orders, claims and notifications','One order record follows each claim across channels.',[
('F2.1   Campaign setup','For each brand, allocate budgets by marketplace, product and SKU. Set quantity, valid dates, target value, fee, proof instructions, eligible agents and campaign group. A verified agent can claim available quantities on mobile. A single database operation prevents two agents taking the last slot.'),
('F2.2   Telegram and web intake','Map each approved Telegram group ID to a campaign and each sender ID to a linked account using a one-time code. Check membership and assignment on every submission. Accept proofs in mapped groups, private chat or the installable mobile web portal. Restrict personal details to authorised private views. Group administration and broadcast marketing remain excluded.'),
('F2.3   Tasks and exceptions','Show available, claimed, submitted, verified, cancelled, payable and paid counts. Send private reminders at 8 pm and 9.30 pm IST. At 10 pm return unsubmitted slots to the pool and log a warning. Protect timely submissions still in the queue. Record cancellation reason, agent and time. Run scheduled checks at least every 15 minutes.'),
('F2.4   Service follow-up','On Day 15 after the order, request delivery or order-status evidence. Escalate outstanding checks to the agent and operations on Day 17. Record evidence, exceptions and resolution. Only legitimate order discrepancies may delay settlement under approved rules. Public reviews and ratings never determine earnings, release, bonuses or eligibility.'),
], 'Show a contested last slot, a late claim, a pending upload and a replay through the web portal. One valid order must create only one financial entitlement.')
add('Proof checks and fraud review','A flagged image needs evidence and a human decision.',[
('F3.1   Read the whole order','Group related PDF pages or images under one submission ID, including three- and four-page invoices. Preserve the original privately. Extract marketplace, order ID, time, buyer, contact and address where permitted, product, quantity, fees and total. Match Amazon, Flipkart, Meesho and Nykaa layouts against the campaign SKU list.'),
('F3.2   Confidence and routing','Resize a working copy, apply OCR and format rules, then call the configured vision service for missing or uncertain fields. Retry once before manual review. Show field confidence as a percentage alongside the source, highlight conflicts and request missing details. Give the sender a reference and the saved, pending or rejected status with the reason.'),
('F3.3   Suspected manipulation','Check repeated IDs, image fingerprints, near duplicates, available metadata, inconsistent layouts, suspected synthetic edits, repeated buyer patterns, instructions, dates, quantities and prices after discounts. Show a risk score for each order. Track repeat exceptions by agent with reasons. Missing metadata alone proves nothing. A score cannot certify authenticity or automatically penalise an agent. Reviewers record decisions and corrections.'),
('F3.4   Brand reconciliation','Match confirmed orders to imported brand or seller exports before payout. Separate matched, missing, cancelled, disputed and duplicate rows. Where a report arrives late, show pending exposure and require a recorded authorised exception for early release. Reconcile later discrepancies with linked adjustments. Human confirmation remains mandatory under clause 6.6.'),
], 'Pilot 100 to 200 supplied samples per primary marketplace where available. Record errors, fallback frequency, delays and corrections. Retest difficult samples before release.')
add('Accounts and settlement','Separate brand money, service income and agent balances.',[
('F4.1   Accounts-only access','The Super Admin can assign a separate Accountant login with access to authorised receivables, payables, wallets, tax records and reconciliation. Enforce limits on the server and exports. Exclude campaign editing, user management, API keys and unrelated personal data. Payment approval and access to company tax pages require explicit Super Admin permission.'),
('F4.2   Brand receipts','Show gross billed, service fee, product funds, tax, withholding, money received, outstanding and available buffer separately. For INR 100,000 received including a service fee of INR 10,000 with no other adjustments, display INR 90,000 as product funds. Recording a brand receipt must never mark an agent paid.'),
('F4.3   Multi-item invoices','Split a shared invoice into linked product and brand lines. Keep the parent total and source charges. Apply agreed marketplace rules, dividing common COD and platform fees equally across eligible lines by default. Allocate residual paise in stable line order. Prevent double counting charges already included. Send differences to review.'),
('F4.4   Agent wallet and tax controls','Track self-funded purchases, reimbursement, earnings, advances, bonuses, holds, paid, due and excess with an auditable ledger. Support daily and weekly settlement views. Allow authorised manual GST and TDS configuration and adjustments with reasons. Calculate in paise and reconcile totals to invoices, credit notes and confirmations.'),
], 'Test INR 300 + 400 + 200 with INR 17 COD and INR 13 marketplace fees. The allocated lines must be INR 310, 410 and 210, totalling INR 930, even after re-import.')
add('Reporting and data recovery','DigiDab can inspect, export and restore the records.',[
('F5.1   Dashboard and filters','Deliver Home, Analytics, Operations, Finance and Admin. Show live activity, pending proofs, orders by status, cancellation reasons, inventory of tasks, meetings, alerts, brand buffers, payment ageing at 30/45/60/90 days, payouts and tax liability. Combine period, campaign, platform, brand, agent and status filters wherever applicable. Support day, week, month, quarter and custom dates.'),
('F5.2   Management reports','Show revenue by brand, service fees, costs, margin, net profit, monthly P&L, EBITDA, GST and TDS ledgers and GSTR-3B working summaries. Include order mix, trends, heatmaps, lifetime value, agent productivity versus salary, brand churn and explained health scores. Agree weights in the Decision Register using punctuality, delivery, cancellations and proof quality.'),
('F5.3   Synchronisation and fallback','PostgreSQL is authoritative. Mirror approved fields to the Client’s Google Sheet in batches targeting 30 seconds. Read authorised delivery status updates every 15 minutes with validation. Show sync failures, retry safely and provide a filtered CSV download directly from the dashboard. Support authorised Telegram Desktop export import if the channel is unavailable.'),
('F5.4   Daily recovery','Keep encrypted daily database and file backups for 30 days, including a separate Cloudflare R2 copy in the Client’s account. Record success or failure, alert the owner and document monthly restore tests. Restrict access to each copy and apply clause 8. The Client supplies accounts, permissions and provider costs.'),
], 'Disconnect Sheets during a test, continue intake, export the filtered CSV and reconnect. Check row counts and totals after replay, then demonstrate an isolated backup restore.')
add('Optimisation and code ownership','Full payment transfers the bespoke software to Soni Enterprises.',[
('F6.1   In-scope improvements','Until the agreed workflows run correctly through Go-live, Shotlin will make the necessary in-scope corrections and optimisations without a numerical revision cap or extra development fee. This covers layouts, reports from captured fields, performance, extraction rules and edge cases. Demonstrate corrections and log retests under clause 5.6. New unrelated scope follows clause 6.4. The 30-day warranty and seven months of servicing cover this scope under clause 7.'),
('F6.2   Bot controls','Provide scoped task, KYC and pay enquiries, weekly progress, owner digest at 9 pm and buffer alerts. Optional free-text agent queries (default 30 per day), owner reports and offline rule suggestions require Client-approved services at its cost. Use read-only reporting, daily spend limits and 80% alerts. Collect daily misses and test weekly improvements on redacted examples before Admin release. No external training on Client data.'),
('F6.3   Rights after payment','On full cleared payment under clause 9, Soni Enterprises owns the bespoke Project Work, including these additions. It receives the complete source and worldwide rights to run, modify, commercialise, distribute, sublicense and transfer it for the full copyright term without further royalties. Embedded background components carry the full licence in clause 9.2. Third-party licences remain intact.'),
('F6.4   GitHub handover','Shotlin will create a dedicated private GitHub organization, push the complete repositories with history, tag the delivered release and provide the clause 9.4 package. Once full payment clears, Shotlin will grant the Owner role to the Client’s verified nominee upon acceptance of the invitation and confirm repository control, billing and recovery access. After verification, the parties will rotate credentials and remove Shotlin access unless retained in writing.'),
], 'Record the release commit, clean build, owner confirmation and licence register. The sealed capsule and one-Business-Day passphrase deadline in clause 9.5 remain binding.')
for j,(title,sub,items,check) in enumerate(pages):
 p=d.new_page(pno=29+j,width=594.96,height=841.92)
 p.draw_rect(p.rect,fill=paper,color=None)
 p.insert_image((48,17,129,49),xref=logo)
 put(p,286,37,'SHOTLIN DIGITAL PRODUCT STUDIO  /  DIGIDAB CONTROL ROOM AGREEMENT',7.5,261,'bricolage',muted)
 for y in (56,789):p.draw_line((48,y),(547,y),color=(.8,.77,.73),width=.5)
 put(p,48,81,'DIGIDAB    /    ANNEXURE F    /    0'+str(j+1)+'   OF   06',8.5,490,'bricolage',orange)
 put(p,48,114,title,26,496,'bricolage')
 put(p,48,141,sub,17,490,'instrument',orange)
 y=184
 for h,t in items:
  put(p,48,y,h,12.7,496,'bricolage');y+=18
  for line in wrap(t):
   put(p,48,y,line,10.5);y+=15.4
  y+=21
 print(j,y)
 assert y<701
 p.draw_rect((48,694,547,772),fill=(.956,.925,.893),color=None)
 p.draw_rect((48,694,51,772),fill=orange,color=None)
 put(p,63,713,'COMMERCIAL TOTAL' if j==0 else 'VERIFICATION RECORD',8.4,460,'bricolage',orange)
 for k,line in enumerate(wrap(check,465,10)):put(p,63,731+k*14,line,10)
 put(p,48,801,'CONFIDENTIAL   /   SHOTLIN GSTIN 19HATPM4170H1Z1   /   CLIENT GSTIN 06LFNPS1389M1ZC',7.5,410)
 put(p,487,801,'PAGE '+str(30+j)+' OF 36',7.8,62,'bricolage')
d.set_toc([[a,b.replace('25-day','45-day'),c] for a,b,c in toc[:-1]]+[[1,'F'+str(j+1)+'  '+a[0],30+j] for j,a in enumerate(pages)]+[[1,'Acceptance & signature page',36]])
d.set_metadata({'title':'DigiDab Control Room | Development Agreement V2.0','author':'Shotlin Digital Product Studio'})
d.subset_fonts()
d.save(out+'.pdf',garbage=4,deflate=True)
doc=f.open(out+'.pdf')
sheet=Image.new('RGB',(6*151,6*214),'#ddd')
for i,p in enumerate(doc):
 pix=p.get_pixmap(matrix=f.Matrix(.25,.25));sheet.paste(Image.frombytes('RGB',(pix.width,pix.height),pix.samples),(i%6*151,i//6*214))
 if i in (29,34,35,25,0):p.get_pixmap().save(T+'v'+str(i)+'.png')
 assert 'PAGE '+str(i+1)+' OF 36' in p.get_text(),i
sheet.save(T+'v2.png')
summary=f.open()
p=summary.new_page(width=595,height=842)
p.draw_rect(p.rect,fill=paper,color=None)
p.insert_image(f.Rect(46,8,140,52),pixmap=doc[1].get_pixmap(matrix=f.Matrix(4,4),clip=f.Rect(46,8,140,52)))
put(p,355,36,'COMMERCIAL SUMMARY   /   19 DEC 2026',9,190,'bricolage',orange)
p.draw_line((48,57),(547,57),color=ink,width=.7)
put(p,48,104,'DigiDab Control Room',32,496,'bricolage')
put(p,48,135,'What changes in the second agreement',21,490,'instrument',orange)
p.draw_rect((48,158,547,226),fill=ink,color=None)
for x,l,v in [(62,'TOTAL WITH GST','INR 49,560'),(241,'DELIVERY','45 days'),(411,'SERVICING','7 months')]:
 put(p,x,180,l,8,120,'bricolage',paper);put(p,x,208,v,18,140,'bricolage',paper)
y=260
for h,t in [
('01   Price and release plan','INR 42,000 plus INR 7,560 GST. The three payments remain INR 16,354.80, INR 16,354.80 and INR 16,850.40. The schedule moves from 25 to 45 calendar days after effective kickoff. First release on Day 12, full staging by Day 35 and launch by Day 45. The existing stabilisation test applies to M3.'),
('02   Orders and evidence','Agents claim slots and submit through Telegram or the web. Multi-page proof checks show field confidence, suspected edits, repeated submissions and reasons for human review. Brand records support reconciliation. Day 15 and 17 checks concern delivery. Public reviews never determine pay.'),
('03   Accounts and charges','A restricted Accountant can reconcile service fees, product funds, client receipts, taxes and agent wallets. Shared COD and platform charges are allocated once. The INR 930 worked example is an acceptance test.'),
('04   Reporting and continuity','Combine date, marketplace, brand and agent filters. Export CSV directly, monitor Google Sheets sync and recover from daily encrypted backups with a separate R2 copy. The database remains authoritative.'),
('05   Included improvements','In-scope fixes and optimisation continue through launch without a revision cap. New unrelated work requires written agreement. Hosting, provider accounts and API usage remain the Client’s costs.'),
('06   Seven months of servicing','The price includes seven calendar months of technical support, troubleshooting, defect fixes and minor performance improvements from Go-live. The 30-day warranty runs concurrently. Further service requires a separate agreement.'),
('07   Ownership and GitHub','Full payment transfers bespoke software rights to Soni Enterprises. Shotlin delivers source history, documentation and deployment files, confirms the Client’s GitHub Owner role and rotates credentials. Existing third-party licences remain in force.')]:
 put(p,48,y,h,13,490,'bricolage');y+=18
 for line in wrap(t,495,10):put(p,48,y,line,10);y+=13.5
 y+=18
print(y)
assert y<790
p.draw_line((48,790),(547,790),color=orange,width=.7)
put(p,48,808,'For reference only. The signed agreement governs. See Annexure F on pages 30 to 35.',9,493)
summary.save(out+'-Changes.pdf',garbage=4,deflate=True)
p.get_pixmap().save(T+'vsummary.png')
