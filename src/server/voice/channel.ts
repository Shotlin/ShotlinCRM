import { getPublisher } from '../realtime';

export const VOICE_CHANNEL = 'shotlin:voice:incoming';

// The webhook hands each new inbound call to the voice service, which decides whether to answer.
export async function offerCallToAgent(call: { workspaceId: string; callId: string; phone: string; name: string; sdpOffer?: string }) {
  if ((process.env.AGENT_VOICE ?? 'off') === 'off' || !call.sdpOffer) return;
  await getPublisher().publish(VOICE_CHANNEL, JSON.stringify(call));
}
