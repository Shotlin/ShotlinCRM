exec(open('tmp/digidab/router.py').read().rsplit('exec(s)',1)[0])
s=s.split('summary=f.open()')[0].replace("output/pdf/Shotlin-DigiDab-v2-OpenRouter","tmp/digidab/unsigned").replace('V2.0','V2.1').replace('Version 2.0','Version 2.1')
s=s.replace('This version supersedes the previous unsigned client copy.', 'This unsigned revision takes effect only when both parties sign. It then replaces earlier unsigned copies.').replace('The sealed capsule and one-Business-Day passphrase deadline in clause 9.5 remain binding.', 'Release the capsule key within one Business Day after full clearance under clause 9.5.')
s=s.replace('Until the agreed workflows run correctly through Go-live, Shotlin will make the necessary in-scope corrections and optimisations without a numerical revision cap or extra development fee. This covers layouts, reports from captured fields, performance, extraction rules and edge cases. Demonstrate corrections and log retests under clause 5.6. New unrelated scope follows clause 6.4. Seven months of servicing cover this scope under clause 7.', 'Shotlin will correct reproducible failures against agreed tests and optimise the agreed layouts, reports, performance and extraction rules through Go-live at the fixed price. Record retests under clause 5.6. Changed preferences, new formats, integrations or business rules follow clause 6.4. Clause 7 applies for seven months from Go-live.')
s=s.replace('Document date: 19','Document date: 19')
exec(s)
d=f.open(out+'.pdf')
def put(p,x,y,t,size=10,width=499,font="geist",color=ink):
 if size>10:font="bricolage"
 p.insert_text((x,y),t,fontsize=min(size,width/fonts[font].text_length(t,fontsize=1)),fontname="revision"+font,fontfile=T+font+".ttf",color=color)
def block(n,a,b,t,size=9.45,left=48,right=547):
 p=d[n-1]
 p.add_redact_annot((left,a,right,b),fill=False)
 p.apply_redactions(images=0,graphics=0)
 while True:
  lines=wrap(t,right-left-1,size)
  if len(lines)*1.3*size<=b-a+1:break
  size-=.1
 assert size>8,(n,t,size)
 for i,line in enumerate(lines):put(p,left,a+size+i*size*1.3,line,size,right-left)
 print(n,round(size,1),len(lines))
block(10,553,604,'For seven months from Go-live, Shotlin provides remote troubleshooting, in-scope defect fixes and minor tuning of existing features during clause 7.2 hours. The Client provides logs, reproducible examples and secure access. Time awaiting these inputs pauses the affected target. Hosting, continuous monitoring, new work and external charges are excluded. Further service needs written agreement. The Client may appoint another maintainer.',9.2)
block(11,334,405,'Each party must promptly alert the other on learning of a suspected incident affecting project data, without waiting for confirmation. Share available facts securely, preserve evidence and cooperate. Each party must contain risks within its control and meet its own reporting duties and deadlines. The Client coordinates user notices and rights requests. Shotlin provides reasonable technical help with access, correction and erasure using platform features.')
block(12,535,620,'At Go-live Shotlin places an encrypted release archive on the Client’s server. The parties appoint a neutral custodian in writing to hold the passphrase under matching written instructions. Shotlin releases it within one Business Day of cleared payment under clause 9.1, including recognised statutory withholding. Only after proof of that clearance and five Business Days of non-delivery may the custodian release it. Inability to contact Shotlin alone never permits release. If no custodian accepts, Shotlin holds the key securely on those terms. After transfer, later fixes go directly to the Client repository. Clause 11.5 governs early termination.')
block(14,180,239,'The Client controls hosting, accounts, permissions and recovery. At handover it rotates credentials and revokes standing Shotlin access. For servicing it grants named, temporary, least-privilege access as required. Shotlin secures and removes its credentials after use. The Client monitors uptime, backup alerts and capacity, keeps an independent offsite copy and runs documented monthly restore checks after handover. Shotlin remains responsible for the agreed backup configuration, initial restore demonstration and in-scope fixes.')
block(14,268,308,'Each party may choose its staff and contractors. Neither party may use confidential personnel information outside this project. Neither party owes a recruitment fee under this Agreement.')
block(14,342,396,'Shotlin must obtain written approval before using the Client’s name, mark or screenshots publicly. Any approved example must use fictitious data and omit private records, financial figures, creator details and third-party brand names. The Client controls any public footer credit.')
block(14,559,631,'Shotlin will exercise reasonable professional skill and care, deliver the agreed functions and obtain rights needed to transfer its bespoke work. The Client confirms its authority over supplied materials, data and instructions. It checks order evidence, tax settings, payments and campaign legality before acting. Shotlin does not promise perfect AI detection, uninterrupted access, commercial returns or marketplace approval. Each party answers for its own acts. External failures, misuse and unauthorised modifications excuse Shotlin only to the extent they caused the loss.')
block(14,660,762,'To the extent permitted by law, each party is liable only for proven, foreseeable direct loss caused by its breach. Neither party owes indirect or consequential losses, lost profit, revenue, opportunity or goodwill. For data loss, recovery is limited to reasonable direct restoration costs. Across all claims and legal grounds combined, including negligence, confidentiality, data security, indemnity, defence costs and IP, each party’s total liability is capped at the base development fees actually received by Shotlin, excluding GST and external costs, up to INR 42,000. This does not limit fraud, wilful misconduct, liability that law forbids limiting, payment obligations or refunds due under 11.5. Mitigate losses and notify claims promptly. No contractual notice period shortens statutory rights.')
block(15,93,157,'Subject to 11.2, Shotlin covers third-party IP claims caused by its original bespoke code. The Client covers third-party claims caused by its unlawful campaigns, data, materials or instructions. Cover includes reasonable defence costs, final awards and approved settlements, proportionate to fault. Give prompt notice, cooperation and defence control. Settlement binding the other party requires its written consent. Shotlin may license, modify or replace affected code while preserving agreed functions.')
block(15,255,337,'The Client pays accepted milestones, evidenced work on unfinished stages in proportion to the agreed stage price and pre-approved unavoidable costs, within the agreed total and without double counting. Shotlin supplies an itemised reconciliation. Undisputed sums remain payable and unearned advances are refunded within 30 days of reconciliation. Disputed items follow clause 12. After cleared settlement, only identified, paid, completed bespoke work transfers under clause 9. The Client receives its data export. Confidentiality, accrued fees, IP, liability and dispute provisions survive.')
block(13, next(b[1] for b in d[12].get_text('blocks') if b[4].startswith('Shotlin may use AI'))-1, next(b[1] for b in d[12].get_text('blocks') if '10.5 Compliance' in b[4])-6,'Shotlin may use coding assistants with human review and remains responsible under clauses 7 and 11. No confidential or production data may be submitted to public AI tools or used to train models. Training in clause 6.7 means configuration and evaluation on synthetic or irreversibly anonymised examples. In production, send only minimum authorised inputs to the Client-approved provider for inference under agreed privacy controls. If safeguards are missing, use manual intake. Record dependency and licence checks under clause 9.2.')
block(14,250,265,'10.8   Personnel and confidential information',10.5)
block(14,163,177,'10.7   Credentials, hosting and recovery',10.5)
block(14,325,339,'10.9   Portfolio and credit',10.5)
block(14,642,657,'11.2   Aggregate liability and exclusions',10.5)
block(15,76,90,'11.3   Limited third-party indemnities',10.5)
block(36,500,525,'Execution record   /   V2.1',15)
block(36,655,766,'Review copy  /  Both signature fields are intentionally blank. This copy does not amend a signed contract. Confirm the final text and signing authority before execution.',10)
d[0].insert_text((48,732),'UNSIGNED   /   FOR REVIEW ONLY',fontname='hebo',fontsize=10,color=orange)
dest='output/pdf/DigiDab-V2.1-Unsigned.pdf'
d.save(dest,garbage=4,deflate=True)
a=f.open(dest)
assert len(a)==36
for j in (9,10,11,12,13,14,35):
 a[j].get_pixmap(matrix=f.Matrix(.85,.85)).save(T+'r'+str(j+1)+'.png')
sheet=Image.new('RGB',(6*151,6*214),'#ddd')
for i,p in enumerate(a):
 pix=p.get_pixmap(matrix=f.Matrix(.25,.25));sheet.paste(Image.frombytes('RGB',(pix.width,pix.height),pix.samples),(i%6*151,i//6*214))
sheet.save(T+'reviewall.png')
report=f.open()
def note(title,sub,sections,bottom):
 p=report.new_page(width=595,height=842)
 p.draw_rect(p.rect,fill=paper,color=None)
 p.insert_image((46,8,140,52),pixmap=a[1].get_pixmap(matrix=f.Matrix(3,3),clip=f.Rect(46,8,140,52)))
 put(p,295,36,'PRIVATE    /    SHOTLIN ONLY    /    DIGIDAB    /    V2.1',9,250,'bricolage',orange)
 p.draw_line((48,56),(547,56),color=muted,width=.5)
 put(p,48,102,title,26,498,'bricolage')
 put(p,48,131,sub,11.5,498,'bricolage',orange)
 y=169
 for h,t in sections:
  put(p,48,y,h,13,496,'bricolage');y+=19
  for line in wrap(t,495,10.25):put(p,48,y,line,10.25);y+=14
  y+=18
 print('report',y)
 assert y<706
 p.draw_rect((48,705,547,776),fill=(.954,.919,.88),color=None)
 for i,l in enumerate(wrap(bottom,465,10)):put(p,62,725+i*14,l,10)
 put(p,48,804,'COMMERCIAL REVIEW    /    19 DEC 2026                                      INTERNAL ONLY    /    '+str(len(report))+' OF 2',9,497)
note('Where Shotlin was exposed','V2.0 compared with the proposed unsigned V2.1',[
('01    Claims could exceed the project fee   /   11.1–11.2','V2.0 excluded certain confidentiality breaches and data failures from the cap and left defence costs unclear. V2.1 puts ordinary direct claims, including those risks, under one aggregate cap based on net fees received. After M1, that is INR 13,860. After full payment, INR 42,000. GST and provider charges do not increase it.'),
('02    A client dispute could become your legal bill   /   11.3','The earlier indemnity covered broad breaches. Shotlin now covers third-party IP claims arising from its original code. DigiDab covers claims from unlawful campaigns, data, materials or instructions. Both duties are fault-based and subject to the cap. The cap also limits what Shotlin can recover from DigiDab.'),
('03    Code could be released before payment   /   9.5, 11.5','V2.0 allowed a custodian to release the key if Shotlin became unreachable or ceased trading. V2.1 requires proof of clearance. For early termination, reconcile documented work against agreed stage prices. Transfer only paid, completed work. Keep a release log and a signed custodian instruction.'),
('04    Rework could continue indefinitely   /   7, 10.7, F6.1','The open revision promise is replaced by agreed tests and recorded corrections. Keep examples and written approvals. Changed business rules and integrations follow change control. Seven months of servicing still includes in-scope fixes and minor tuning. Response times remain targets.'),
('05    Operations and data handling were blurred   /   8, 10.4–10.9','DigiDab manages hosting and recovery after handover. Shotlin configures safeguards and proves restoration. Temporary support access replaces standing access. The revision also removes the mutual hiring restriction and requires written permission for any public portfolio use.')],
'Keep this report private. Both previous versions were awaiting client signature at the time of review. The live links remain unchanged. V2.1 cannot protect Shotlin unless the parties accept its terms.')
note('What still needs protection','Before signing   /   Owner checklist',[
('01    Treat the cap as a proposal, not insurance','Fraud, wilful misconduct, obligations that law prevents limiting, fees due and refunds remain outside the cap. A contract between the parties cannot bind every regulator or outside claimant. Shotlin is identified as a sole proprietorship. Ask Indian counsel to assess personal exposure, enforceability, stamp duty and the cost of Kolkata arbitration relative to this fee.'),
('02    Preserve the evidence for every milestone','Keep the signed scope, baseline specification, approval owner, kickoff inputs and staging evidence. M2 still targets Day 12 and full staging Day 35. Launch is due by Day 45 subject to documented extensions. M3 follows the stabilisation test. Use written delay notices and approved change orders.'),
('03    Separate application support from business decisions','Require human checks of payouts, identity, tax and suspicious images. Do not connect payment to public reviews. Obtain written provider approvals and use synthetic or irreversibly anonymised test proofs. Client-funded OpenRouter credits of INR 1,000 to 2,000 remain an estimate. No live data in training.'),
('04    Plan incident response before access','Name a security contact and backup contact. Preserve logs, alert the other party promptly and check mandatory timelines immediately. CERT-In identifies a six-hour window for covered incidents. Do not wait for complete facts. Confirm which requirements apply to each party and its vendors.'),
('05    Check the execution copy','Verify the signatory, full billing particulars, IP chain from subcontractors and third-party licence list. Agree on custody, backups, incident contacts and exact acceptance tests. Confirm older signing links are retired before circulating a replacement. If an old copy is signed first, preserve it and obtain a written amendment.')],
'Legal references    /    Indian Contract Act, 1872, sections 28 and 73. V2.1 removes the fixed 90-day claim notice and retains prompt notice. CERT-In Cyber Security Directions FAQ, Q30. Have counsel review the complete wording before signature.')
for i,(label,url) in enumerate([('Indian Contract Act','https://www.indiacode.nic.in/bitstream/123456789/2187/2/A187209.pdf#page=18'),('CERT-In FAQ','https://www.cert-in.org.in/PDF/FAQs_on_CyberSecurityDirections_May2022.pdf#page=15')]):
 p=report[1];x=48+160*i
 put(p,x,685,label,9,152,'geist',orange);p.insert_link({'kind':f.LINK_URI,'from':f.Rect(x,670,x+145,690),'uri':url})
report.save('output/pdf/DigiDab-Shotlin-Private-Risk-Review.pdf',garbage=4,deflate=True)
for i,p in enumerate(report):p.get_pixmap(matrix=f.Matrix(.69,.69)).save(T+'private'+str(i)+'.png')
