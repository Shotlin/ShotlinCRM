// @vitest-environment node
import { expect, it } from 'vitest';
import { asksForPerson } from './policy';

// Customers' own words from 24 and 25 December. No founder was told about any of them.
it.each([
  'Nhi mujhe sayan se bat krni hai',
  'Ap call fix kriye Founders ke satj Raat 10 bjd',
  'https://meet.google.com/abc-defg-hij Can you please join and explain us',
  'Are you available at 5.30??',
  'But i want talk any person',
  'Call me when free',
  'Jis number par main baat ho jaye aap woh number provide kar de please',
  'But ab aap pahle meri bat owner se to karaiye',
  'Come and meet at the office',
  'Just to voice note or connect me with Sayan',
  'Can you arrange a call please',
  'Can you come on audio call?',
  'Need a call from you',
  'Can we have meeting',
  'Call per discuss ho sakta hai',
])('a founder hears of: %s', (text) => expect(asksForPerson(text)).toBe(true));

it.each([
  'Hi Shotlin, main Instagram se aaya hoon. Mujhe app chahiye.',
  'I will message you tomorrow when I am free.',
  'Grocery general shop medical sab kuch',
  'Customer app me call ka option hoga?',
  'Shop owner ka dashboard kaisa hoga',
  'Can you add video call feature',
  'Delivery boy ka app bhi chahiye',
  "Don't call me",
  'Not interested',
  'Price?',
  'Ok',
  'Ha bhej do',
  'Battery ki dukaan hai, owner main hoon',
  'I want to develop an app that connects customers with every shopkeeper in the entire market',
  '[Call permission granted: you can call this customer]',
])('no alert for: %s', (text) => expect(asksForPerson(text)).toBe(false));
