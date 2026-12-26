// Keep document preferences outside the model so an interruption or tool reply
// cannot restart address collection. A deferred address never authorizes a send.
const address = /address|एड्रेस|एड्रैस|एडरेस|अड्रेस|(?:^|\s)पता(?:\s|[।?,]|$)|पते|pin\s*code|पिन\s*कोड/i;
const proposal = /proposal|प्र[ो]?पोज़?ल|प्रस्ताव|quotation|कोटेशन/i;
const agreement = /agreement|एग्रीमेंट|अनुबंध|contract/i;
const document = /document|ड[ॉा]क्य[ुू]?मेंट|डॉकुमेंट|दस्तावेज|पेपर|pdf|फाइल|फ़ाइल|काग[जज़]/i;
const later = /बाद में|अभी नहीं|अभी नही|मत पूछ|फिर दू|later|not now|abhi nahi|baad me|नहीं बताना|अभी मत/i;

export const deferredProposal = 'ठीक है, पहले proposal की बात करते हैं। पता बाद में आपके document से देख लेंगे।';
export const deferredAgreement = 'ठीक है, आप बाद में WhatsApp पर document भेज दीजिए। पता मिलने के बाद ही agreement आगे बढ़ेगा।';
export const noAddress = 'Proposal के लिए अभी पता ज़रूरी नहीं है।';

export class DocumentFlow {
  deferred = false;
  kind: 'proposal' | 'agreement' | undefined;

  hear(text: string, previous: string) {
    if (proposal.test(text)) this.kind = 'proposal';
    else if (agreement.test(text)) this.kind = 'agreement';
    const mentionsAddress = address.test(text) || address.test(previous);
    const fromFile = document.test(text) && /देख|ले लेना|निकाल|मिल जाएगा|भेज|send|share|from|check|dekh|bhej/i.test(text);
    if ((mentionsAddress && (later.test(text) || fromFile)) || (this.kind && fromFile && later.test(text))) {
      this.deferred = true;
    }
  }

  get instructions() {
    const plan = this.kind === 'proposal' ? 'Work on the proposal first. Never ask for an address, city, PIN or agreement details.' :
      this.kind === 'agreement' ? 'Request a business document on WhatsApp for the agreement. Never ask for the address aloud.' : 'Never collect the address over a call.';
    const details = this.deferred ? 'Address deferred to a later document. Acknowledge once. Do not ask for location again or claim to have read a file. Hold the agreement. Continue a requested proposal with prepare_proposal when scope is known.' :
      '';
    return [plan, details].join(' ');
  }

  // Block repeated requests even when the model paraphrases them.
  block(line: string) {
    if (!address.test(line) && !/city|location|शहर|लोकेशन|पिन नंबर/i.test(line)) return false;
    if (!/[?？]|बताइ|बताए|बता दी|बताओ|दीजि|दे दी|चाहिए|confirm|share|provide|tell me|give me|bata/i.test(line)) return false;
    return this.deferred || this.kind === 'proposal' || address.test(line);
  }
}
