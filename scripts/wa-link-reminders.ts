// Submit the CRM reminders for Meta review. This never contacts a recipient.
import { reminders, ownerNotice } from '../src/server/agent/link-templates';

const env = process.env;
if (!env.WHATSAPP_WABA_ID || !env.WHATSAPP_CLOUD_TOKEN) throw Error('WhatsApp not configured');
const url = `https://graph.facebook.com/${env.META_GRAPH_VERSION ?? 'v23.0'}/${env.WHATSAPP_WABA_ID}/message_templates`;
const headers = { Authorization: 'Bearer ' + env.WHATSAPP_CLOUD_TOKEN, 'Content-Type': 'application/json' };
for (const { name, body } of [...Object.values(reminders), ownerNotice]) {
  const previous = await fetch(url + '?fields=name,status,category,language&name=' + name, { headers });
  if (!previous.ok) throw Error('Could not check existing templates');
  const found = (await previous.json()).data.find(
    (t: { name: string; language: string }) => t.name === name && t.language === 'en',
  );
  if (found) {
    console.log(name, found.status, found.category);
    continue;
  }
  if (!process.argv.includes('--submit')) {
    console.log(name, 'not submitted');
    continue;
  }
  const result = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name,
      language: 'en',
      category: 'UTILITY',
      components: [
        {
          type: 'BODY',
          text: body,
          ...(body.includes('{{1}}') ? { example: { body_text: [['SHT-AGR-2612-ABCD']] } } : {}),
        },
      ],
    }),
  });
  const answer = await result.json();
  console.log(name, answer.status, answer.category, answer.error?.code, answer.error?.error_user_msg);
}
