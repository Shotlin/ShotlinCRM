from pathlib import Path
r=Path('r6.cjs').read_text().splitlines()
def replace(n,a,b):
 assert a in r[n-1]
 r[n-1]=r[n-1].replace(a,b)
replace(96,r[95],"""C('5.4','Technology lifecycle and future compatibility','Assess compatibility against the agreed environment and supported dependencies at delivery. Later changes to operating systems, frameworks, SDKs, infrastructure, store rules, external APIs or security standards may require a separately approved and prepaid upgrade. Shotlin will explain the need before work starts. Standard initial Apple submission for the original apps remains included without expiry under clauses 5.1–5.3.'))""")
r[110]+="""
C('6.7','Security after handover','LNDRY manages credentials, staff permissions, backups and monitoring after transfer of control. Subject to clause 7.3, Shotlin bears no financial responsibility to the extent incidents result from phishing, shared passwords, third-party attacks, client misconfiguration or systems outside its control. Helping investigate or restore service does not admit fault. Covered original vulnerabilities remain subject to correction. Mandatory reporting and legal duties continue.')+"""
replace(125,'Documented blockers under clause 4.2 pause the affected period.','Documented blockers under clause 4.2 pause the affected period. At its end Shotlin shall report the outcome under clauses 7.9–7.12.')
replace(130,'bank, UPI or Razorpay outages','bank, UPI, Razorpay, Cashfree or PhonePe outages')
replace(130,'Apple or Google restrictions','mobile network failures, regional restrictions, provider suspensions, mapping service or Apple or Google store disruptions')
replace(130,'Shotlin remains accountable','Provider changes to pricing, policies or availability are outside Shotlin’s control. Shotlin remains accountable')
r[133]+="""
page('07   /   Technical outcomes','Written findings and closure',
C('7.9','Written inability letter','If a verified material defect remains unresolved after the initial resolution target, the 15 additional working days under clause 7.5 and any agreed extension, Shotlin shall issue a written outcome. If Shotlin determines that neither correction nor a reasonable equivalent is feasible, its authorised representative shall sign and deliver a written inability letter to LNDRY.',
'The letter must identify the affected function, supporting evidence, technical cause, corrective attempts, test results and remaining deficiency. Delay, interim assistance, a workaround or a request for information does not itself establish inability or liability.')+
box('Financial settlement','For ordinary software defects, the inability letter precedes any voluntary financial settlement. It does not set an amount or authorise deduction. Both parties must agree recoverable costs in writing under clauses 7.3 and 7.7. A disputed finding or absence of a letter may be referred under section 9 for binding determination. Mandatory remedies remain available.')+
C('7.10','Material and minor issues','An ordinary defect must substantially prevent an essential agreed function from serving its intended purpose to qualify for monetary recovery. Cosmetic issues, isolated display errors, minor performance variations, subjective preferences and refinements do not independently justify compensation, rejection of other work or withholding payment. Covered minor defects remain eligible for correction.')+
C('7.11','Functional equivalence','Shotlin may repair, replace, optimise or reconfigure an implementation. Successful verification requires the agreed business outcome, functionality and security in the supported environment. A different engineering preference alone does not establish failure. LNDRY shall identify any continuing functional shortfall with reasonable technical particulars. A temporary workaround is governed by clause 7.5.')+
C('7.12','Resolution and reopening','Record the test and result when a correction is demonstrated against the agreed requirements. A successful correction closes the ordinary defect claim without compensation. Reopen it on reasonable evidence of recurrence within coverage. New requests, later external modifications and unrelated incidents are assessed separately. Timely reported unresolved defects remain subject to clause 4.2.'))
"""
replace(153,'Unaffected original terms and the NDA continue.', 'Subject to mandatory law, the liability limits, correction procedures, support boundaries, commercial exclusions and dispute provisions here prevail over conflicting earlier project terms between these parties, including those in related contracts or the NDA. Unaffected original terms and confidentiality duties continue.')
replace(180,'page 25','page 26')
replace(190,'!==25','!==26')
for n in [197,198]:
 for a in [24,23,22]:
  r[n-1]=r[n-1].replace('child('+str(a)+')','child('+str(a+1)+')')
Path('r7.cjs').write_text('\n'.join(r).replace('R6','R7'))
