import re,glob,hashlib,json
s=open('tmp/mobile-gallery/publish.ts').read()
s=s.replace('Mobile Gallery · FullMart monthly subscription','Shotlin DigiDab Development Agreement').replace('SHT-AGR-2612-MG-01','SHOTLIN / DIGIDAB / DEVELOPMENT / V1.0').replace('mobile gallery','digidab').replace("lower(company)='digidab'","lower(company) in ('soni enterprises','digidab')").replace('06CRXPA7664Q1ZQ','06LFNPS1389M1ZC')
s=re.sub('[0-9a-f]{64}',hashlib.sha256(open(glob.glob('output/digidab/*.pdf')[0],'rb').read()).hexdigest(),s)
s=s[:s.index('const input=')]+"""const input=dealInputSchema.parse({kind:'agreement',clientId,title,reference,baseRupees:42000,gstRatePct:18,issuedOn:'2026-12-18',durationDays:25,brief:'DigiDab Control Room. Four-role platform, fixed fee, deployment on client server. 25 calendar days from Effective Kickoff. 30-day defect warranty from go-live.',milestones:[{title:'M1 - Advance',trigger:'At signing before kickoff',amountRupees:13860},{title:'M2 - First deliverables',trigger:'On staging delivery under clause 2.3',amountRupees:13860},{title:'M3 - Go-live',trigger:'On client server under clause 2.4',amountRupees:14280}]});
const fields="""+open(glob.glob('output/digidab/*json')[0]).read()+';\n'+s[s.index('if(fields.length'):]
s=s.replace('page!==11','page!==30').replace('Shotlin-Mobile-Gallery-Agreement','Shotlin-DigiDab-Development-Agreement')
s=s[:s.index("name:'Mobile gallery'")]+"""name:'Paras Soni',company:'Soni Enterprises (DigiDab)',email:'info@digidab.in',phone:'',city:'Karnal',notes:'GSTIN 06LFNPS1389M1ZC. 1968A, Market Road, Karnal, Haryana. Proprietorship. Confirm mobile at signing and PIN before invoicing.',"""+s[s.index('createdAt:new Date()'):]
open('tmp/digidab/publish.ts','w').write(s)
