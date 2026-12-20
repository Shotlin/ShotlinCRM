import { randomUUID } from 'node:crypto';
import { db } from '../db/client';
import { messageMedia } from '../db/schema';

export const APK_MIME = 'application/vnd.android.package-archive';
export const APK_NAME = 'Apna-Dhaba-restaurant-demo.apk';

export const restaurantApkKey = () => process.env.AGENT_RESTAURANT_APK || null;

// A new media row for the stored demo app, so it can ride along with one message.
export async function attachRestaurantApk(workspaceId: string) {
  const objectKey = restaurantApkKey();
  if (!objectKey) return undefined;
  const id = randomUUID();
  await db.insert(messageMedia).values({ id, workspaceId, objectKey, mimeType: APK_MIME, mediaKind: 'document', filename: APK_NAME, sizeBytes: 23_498_771, checksum: 'restaurant-demo' });
  return id;
}
