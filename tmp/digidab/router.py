exec(open('tmp/digidab/oneperiod.py').read().rsplit('exec(s)',1)[0])
s=s.replace("v2-Final'","v2-OpenRouter'").replace(" if n==1:put(p,48,682", """ if n==9:
  put(p,48,641,'6.7   OpenRouter API credits for training and testing',11.5,495,'bricolage')
  y=660
  for t in ['Before training begins, the Client will provide a project-specific OpenRouter API key through a secure channel and pay OpenRouter directly for usage on its own account. Shotlin estimates that INR 1,000 to INR 2,000 in credits will cover the initial training, configuration and testing phase. Actual usage depends on the models and volume of test cases.', 'This estimate is separate from the INR 49,560 project price. It applies to the initial phase only. The Client controls additional credit purchases and pays for ongoing production usage under clause 6.6. Training uses approved, redacted examples subject to clauses 8, 10.4 and F6.2.']:
   for line in wrap(t,495,9.5):
    put(p,48,y,line,9.5);y+=13
   y+=6
  assert y<789
 if n==1:put(p,48,682""")
s=s.replace('Hosting, provider accounts and API usage remain the Client’s costs.', 'DigiDab provides the OpenRouter API key and pays OpenRouter directly. Initial training and testing credits are estimated at INR 1,000 to INR 2,000 outside the project fee. Hosting and ongoing usage remain client costs.').replace('y=260','y=249').replace('y+=18\nprint(y)','y+=14\nprint(y)')
exec(s)
