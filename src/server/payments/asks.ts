// Is the customer asking how or where to pay us? Questions about payment features in THEIR app are not.
const asks = /(how|where|kaise|kese|kahan|kaha) .{0,20}(pay\b|payment|paise|paisa)|(pay|payment|paise|paisa) .{0,15}(kaise|kese|kahan|kaha|karna|krna|karu|karun|kar du|kar doon|bhej|bhejna|details|number|link|scanner|qr)|\b(upi|qr ?code|scanner|gpay|google pay|phone ?pe|paytm) .{0,15}(bhej|send|do|dijiye|number|id|kya)|(send|bhej|share) .{0,15}(upi|qr|scanner|account|bank|payment)|(bank|account|a\/c) .{0,8}(details?|number|no\b)|पेमेंट .{0,20}(कैसे|कहाँ|कहां|करना|भेज)|(पैसा|पैसे) .{0,12}(कैसे|कहाँ|कहां|भेज)|টাকা .{0,12}(কিভাবে|কোথায়|পাঠাব)/i;
const theirApp = /payment terms?|terms|kaise hog|deliver|dilivery|clearance|gateway|integrat|customer|user|app (me|mein|main|ke|par)|website (me|mein|par)|option|feature|razorpay|cod\b|cash on delivery|setup|set ?up|lagega|milega/i;

export const asksToPay = (text: string) => asks.test(text) && !theirApp.test(text);
