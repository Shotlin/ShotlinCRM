// Does this message ask for a phone call right now? A later time ("kal 5 baje") is left to the
// chat agent to book, and "don't call" is never a request.
const asks = /(call|phone) ?(me\b|now\b|back\b|kar ?do|kar ?lo|karo\b|karie|kariye|kijiye|karein|karen\b|krdo|kr ?do|kro\b|lagao)|(please|pls|abhi|turant) .{0,12}(call|phone)|(call|phone) .{0,8}(abhi|right now)|can (you|we|i) (get a )?(call|talk)|baat kar(ni|na) (hai|he|h|cha+h?ta|cha+h?ti|cha+h?te)|(call|phone) (pe|par|per|me|mein) (baat|bat)|कॉल (करो|कर ?दो|कीजिए|करें|करिए)|फोन (करो|कर ?दो|कीजिए|करें|करिए)|কল (করুন|করো|দিন)/i;
const not = /(don'?t|do not|no|mat|na) (call|phone)|call (mat|na kar|nahi|nhi)|कॉल मत|फोन मत|\bkal\b|tomorrow|parso|next week|baad (me|mein)|later|\b\d{1,2}(:\d{2})? ?(am|pm|baje)\b|कल |बाद में/i;

export const wantsCallNow = (text: string) => asks.test(text) && !not.test(text);
export const grantedCall = (text: string) => text.startsWith('[Call permission granted');

// A declined button or an explicit cancellation stops the scheduled call too.
export const cancelsCall = (text: string) => /^\[Call permission declined\]$|(?:cancel|रद्द).{0,18}(?:meeting|call|कॉल|मीटिंग)|(?:meeting|call|कॉल|मीटिंग).{0,12}(?:cancel|रद्द)|(?:do not|don't|dont|mat) (?:phone|call)|(?:call|phone) mat (?:kar|kr)|(?:कॉल|फोन) मत|কল করবেন না/i.test(text.trim());
