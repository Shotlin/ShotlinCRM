import type { Reading } from './document-ocr';

export const identityMarker = /aadh?aa?r\b|uidai|unique identification|आधार|भारत सरकार|government of india|जन्म तिथि|date of birth|\bDOB\b|\bVID\b|XXXX[ -]?XXXX/i;
export const idNumber = /(?:[0-9X*•][\s-]*){11}[0-9X*•]/i;
export const noGst = /\bb2c\b|individual purchase|personal purchase|no gst(?:in)?\b|without gst|gst(?:in)?\s+(?:nahi|nhi|nahin|not registered|नहीं)|जीएसटी नहीं/i;
export const scrub = (text: string) => text.replace(new RegExp(idNumber, 'gi'), '[redacted]');

// Keep the original in the private chat. Only selected local OCR lines may
// reach the agreement extractor. Never include a photo, ID, DOB or QR payload.
export function personalLines(scan: Reading) {
  const lines = scan.pages.flat();
  const text = lines.map(l => l.text).join(' ');
  if (!identityMarker.test(text) && !idNumber.test(text)) return null;
  return lines.filter(l => l.score >= .85).map(l => l.text.trim())
    .filter(s => s && !identityMarker.test(s) && !idNumber.test(s) &&
      !/\d{7}|\b(?:male|female|gender|enrolment|mobile|year of birth|yob)\b|पुरुष|महिला|@|https?:|[<>]|\d{2}[/-]\d{2}[/-]\d{4}|^\d{4}$/i.test(s))
    .slice(0, 35);
}
