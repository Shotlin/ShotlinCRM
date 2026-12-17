// The message a founder sends from a personal number before calling, so the customer knows who it is.
export const BUSINESS_WHATSAPP = '+91 70745 02635';

export type MeetingText = { name: string; phone: string; at: string | Date; founder?: string };

export const meetingClock = (at: string | Date) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(at));

// WhatsApp names are often "." or an emoji; only a real word is used in a greeting.
export function firstName(name: string) {
  const word = name.trim().split(/\s+/)[0] ?? '';
  const clean = word.replace(/[^\p{L}\p{M}]/gu, '');
  return clean.length > 1 && !/^(ads|lead|unknown)$/i.test(clean) ? clean : '';
}

export function meetingMessage({ name, phone, at, founder }: MeetingText) {
  const who = firstName(name);
  const from = firstName(founder ?? '');
  const links = 'Website: https://shotlin.in\nInstagram: https://www.instagram.com/shotlin_official/';
  if (phone.replace(/\D/g, '').startsWith('91')) {
    return [
      `Hello ${who ? `${who} ji` : 'Sir'}, ${from ? `main ${from}, Shotlin se` : 'main Shotlin se, founder'}.`,
      `Aapne hamare business WhatsApp ${BUSINESS_WHATSAPP} par baat ki thi. Ye mera personal number hai, isi se aapko call karunga.`,
      `Call time: ${meetingClock(at)} (India time).`,
      `Shotlin apps, websites, software aur WhatsApp AI agent banata hai.\n${links}`,
    ].join('\n\n');
  }
  return [
    `Hello ${who || 'Sir'}, ${from ? `this is ${from} from Shotlin` : 'this is the founder of Shotlin'}.`,
    `You chatted with us on our business WhatsApp ${BUSINESS_WHATSAPP}. This is my personal number, and I will call you from it.`,
    `Call time: ${meetingClock(at)} (India time).`,
    `Shotlin builds apps, websites, software and WhatsApp AI agents.\n${links}`,
  ].join('\n\n');
}

// Opens the founder's own WhatsApp with a note that they tried to call.
export function missedCallLink({ name, phone, founder }: MeetingText) {
  const who = firstName(name);
  const from = firstName(founder ?? '');
  const text = phone.replace(/\D/g, '').startsWith('91')
    ? `Hello ${who ? `${who} ji` : 'Sir'}, ${from ? `main ${from}, ` : ''}Shotlin se call kiya tha, baat nahi ho payi. Aap kab free ho? Us time par call karunga.`
    : `Hello ${who || 'Sir'}, ${from ? `this is ${from} from Shotlin. ` : 'this is Shotlin. '}I tried calling you but could not reach you. What time suits you? I will call then.`;
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

export const meetingLink = (meeting: MeetingText) =>
  `https://wa.me/${meeting.phone.replace(/\D/g, '')}?text=${encodeURIComponent(meetingMessage(meeting))}`;
