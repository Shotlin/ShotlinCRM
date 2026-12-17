import { sendNotification, setVapidDetails } from 'web-push';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { pushSubscriptions } from '../../db/schema';

export const pushConfigured = () =>
  Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

let ready = false;
function setup() {
  if (ready || !pushConfigured()) return pushConfigured();
  setVapidDetails(
    process.env.VAPID_SUBJECT ?? 'mailto:shotlin@shotlin.com',
    process.env.VAPID_PUBLIC_KEY as string,
    process.env.VAPID_PRIVATE_KEY as string,
  );
  ready = true;
  return true;
}

export type PushMessage = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  // "call" notifications stay on screen and vibrate until you act.
  kind?: 'message' | 'call';
};

// Sends one notification to every phone or browser signed in to this workspace. Never throws:
// a failed notification must not break receiving the message or the call itself.
export async function notifyWorkspace(workspaceId: string, message: PushMessage) {
  if (!setup()) return;
  try {
    const subscriptions = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.workspaceId, workspaceId));
    const payload = JSON.stringify(message);
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await sendNotification(
            { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
            payload,
            { TTL: message.kind === 'call' ? 60 : 3600, urgency: message.kind === 'call' ? 'high' : 'normal' },
          );
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          // The phone removed the app or turned notifications off: forget it.
          if (status === 404 || status === 410) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, subscription.endpoint));
          }
        }
      }),
    );
  } catch (error) {
    console.warn('[push] could not send', error instanceof Error ? error.message : error);
  }
}
