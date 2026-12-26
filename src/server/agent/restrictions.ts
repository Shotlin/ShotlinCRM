// WhatsApp JIDs may include a device suffix. Never infer country from a local ten-digit number.
export function restrictedPhone(phone: string) {
  const n = phone.split(/[:@]/)[0].replace(/\D/g, '').replace(/^00/, '');
  return /^92\d{9,13}$/.test(n) || (/^\s*\+92/.test(phone) && n.length !== 12);
}
export function checkDestination(phone: string) {
  if (restrictedPhone(phone)) throw new Error('Destination restricted by workspace policy');
}
export function suppressed(lead: { phone: string; tags: string[] }) {
  return restrictedPhone(lead.phone) || lead.tags.some((t) => t.startsWith('restricted:') || t === 'opted-out');
}
export function nonBuyer(text: string) {
  const s = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (
    /\b(?:i (?:want|wish|would like) to join (?:your|ur) (?:team|company)|can i join your team|(?:looking|searching|applying) for (?:a |an )?(?:job|internship)|(?:my|mera|attached) (?:cv|resume|résumé)|job chahiye|job chaiye|koi vacancy|are you hiring|hire me|mujhe (?:job|naukri)|commission only partnership)\b|नौकरी चाहिए|आपकी टीम में जुड़ना|চাকরি চাই/.test(
      s,
    )
  )
    return 'recruitment';
  if (
    /^(?:cv|resume|résumé|job vacancy|internship|vacancy)[ .?!]*$|\b(?:build|make|develop) (?:it|this|my app|an app) for free\b|\b(?:unpaid partnership|only work on commission|i (?:cannot|can.t) pay anything)\b/.test(
      s,
    )
  )
    return 'non-sales';
  return null;
}
