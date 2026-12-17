import { and, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../../db/client';
import { conversations, whatsappChatLabels, whatsappLabels } from '../../db/schema';
import { publishChange } from '../../realtime';

// Labels made inside the CRM carry this prefix, so a WhatsApp sync can never overwrite them.
export const CRM_LABEL_PREFIX = 'crm:';

const BUILT_IN_LISTS = new Set(['Unread', 'Favourites', 'Favorites', 'Groups', 'Mentions and replies', 'AI handoff', 'AI responding']);

export async function listLabels(workspaceId: string) {
  const rows = await db
    .select({
      id: whatsappLabels.labelId,
      name: whatsappLabels.name,
      color: whatsappLabels.color,
      chats: sql<number>`count(${whatsappChatLabels.remoteJid})::int`,
    })
    .from(whatsappLabels)
    .leftJoin(
      whatsappChatLabels,
      and(
        eq(whatsappChatLabels.workspaceId, whatsappLabels.workspaceId),
        eq(whatsappChatLabels.labelId, whatsappLabels.labelId),
      ),
    )
    .where(and(eq(whatsappLabels.workspaceId, workspaceId), eq(whatsappLabels.deleted, false)))
    .groupBy(whatsappLabels.labelId, whatsappLabels.name, whatsappLabels.color);
  // WhatsApp's built-in smart lists (Unread, Groups...) are not labels you can put a chat in.
  return rows
    .filter((row) => row.id.startsWith(CRM_LABEL_PREFIX) || row.chats > 0 || !BUILT_IN_LISTS.has(row.name))
    .sort((a, b) => b.chats - a.chats || a.name.localeCompare(b.name));
}

export async function createLabel(workspaceId: string, rawName: string, color: number) {
  const name = rawName.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 40) return { error: 'Label name must be 1 to 40 characters.' as const };
  const existing = await listLabels(workspaceId);
  if (existing.some((label) => label.name.toLowerCase() === name.toLowerCase())) {
    return { error: 'A label with this name already exists.' as const };
  }
  const id = `${CRM_LABEL_PREFIX}${randomUUID()}`;
  await db.insert(whatsappLabels).values({
    workspaceId,
    labelId: id,
    name,
    color: Math.max(0, Math.min(19, Math.trunc(color) || 0)),
  });
  await publishChange(workspaceId, 'labels.updated');
  return { label: { id, name, color, chats: 0 } };
}

export async function setChatLabel(workspaceId: string, leadId: string, labelId: string, on: boolean) {
  const [conversation] = await db
    .select({ remoteJid: conversations.remoteJid })
    .from(conversations)
    .where(and(eq(conversations.workspaceId, workspaceId), eq(conversations.leadId, leadId)))
    .limit(1);
  if (!conversation?.remoteJid) return false;
  const [label] = await db
    .select({ labelId: whatsappLabels.labelId })
    .from(whatsappLabels)
    .where(and(eq(whatsappLabels.workspaceId, workspaceId), eq(whatsappLabels.labelId, labelId)))
    .limit(1);
  if (!label) return false;
  if (on) {
    await db
      .insert(whatsappChatLabels)
      .values({ workspaceId, labelId, remoteJid: conversation.remoteJid })
      .onConflictDoNothing();
  } else {
    await db
      .delete(whatsappChatLabels)
      .where(
        and(
          eq(whatsappChatLabels.workspaceId, workspaceId),
          eq(whatsappChatLabels.labelId, labelId),
          eq(whatsappChatLabels.remoteJid, conversation.remoteJid),
        ),
      );
  }
  await publishChange(workspaceId, 'labels.updated', leadId);
  return true;
}
