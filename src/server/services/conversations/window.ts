// WhatsApp lets a business send free-form messages only for 24 hours after the customer's last message.
export const WINDOW_MS = 24 * 60 * 60 * 1000;

export function windowEndsAt(lastInboundAt: Date | null | undefined): Date | null {
  return lastInboundAt ? new Date(lastInboundAt.getTime() + WINDOW_MS) : null;
}

export function isWindowOpen(lastInboundAt: Date | null | undefined, now = new Date()): boolean {
  const end = windowEndsAt(lastInboundAt);
  return Boolean(end && end.getTime() > now.getTime());
}
