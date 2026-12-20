/**
 * The Instagram DM agent (opsMedia) sends people to WhatsApp with a pre-filled
 * message that starts with a short code like "[IG-AB12]". Seeing that code in a
 * first WhatsApp message tells us which Instagram conversation the lead came from.
 */
const CODE = /\[(IG-[A-HJ-NP-Z2-9]{4})\]/i;

export function extractInstagramCode(body: string | null | undefined): string | null {
  const match = body ? CODE.exec(body) : null;
  return match ? match[1].toUpperCase() : null;
}
