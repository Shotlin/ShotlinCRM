// When a deal closes, payment details go out by themselves.
const closes = /((deal|order|proposal) .{0,15}(done|final|confirm|accept|manzoor|pasand hai))|\b(start|shuru) ?(kar ?(do|dijiye|te hain?|te he|enge)|karo|kijiye)\b|(kaam|project) (start|shuru) (kar|karo)|\bconfirm (hai|karta|karti|kar do|kar dijiye)\b|\b(i agree|we agree|let'?s (start|proceed|go)|go ahead|book (it|kar do))\b|advance (de|bhej|kar) ?(du|doon|deta|dete|raha|rahe)|शुरू कर(ो| दो| दीजिए|ते हैं)|कन्फर्म|डील (पक्की|फाइनल)/i;
const not = /\?|\bnot\b|nahi|nhi|\bmat\b|baad|later|\bkal\b|soch|demo|call|meeting|kab|kitna|kaise|price|discount|नहीं|बाद में/i;

export const closesDeal = (text: string) => closes.test(text) && !not.test(text);
