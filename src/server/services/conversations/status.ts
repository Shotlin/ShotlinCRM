export type OutboundState = 'sent' | 'delivered' | 'read';

const RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3 };

/**
 * WhatsApp's own status numbers for a message you sent: 0 error, 1 pending,
 * 2 reached the server, 3 delivered to the phone, 4 read, 5 played (voice).
 * Returns undefined for errors and unknown values.
 */
export function stateFromWaStatus(status: number | null | undefined): OutboundState | undefined {
  if (status === 3) return 'delivered';
  if (status === 4 || status === 5) return 'read';
  if (status === 1 || status === 2) return 'sent';
  return undefined;
}

/** A message tick only ever moves forward: sent, then delivered, then read. */
export function shouldUpgrade(current: string, next: string): boolean {
  return (RANK[next] ?? -1) > (RANK[current] ?? 99);
}
