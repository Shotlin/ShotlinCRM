// Submits the "about your proposal" follow-up template to Meta and lists the templates' state. Sends nothing.
export {};

const graph = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;
const headers = { Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`, 'Content-Type': 'application/json' };

(async () => {
  const response = await fetch(`${graph}/${process.env.WHATSAPP_WABA_ID}/message_templates`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'shotlin_proposal_followup',
      language: 'en',
      category: 'UTILITY',
      components: [
        {
          type: 'BODY',
          text: 'Hello {{1}}, this is about the proposal Shotlin sent you on {{2}}.\n\nIs anything stopping you from going ahead: price, timeline or a feature? Reply here with what you need.',
          example: { body_text: [['Rahul', '7 December']] },
        },
        { type: 'BUTTONS', buttons: ['I have a question', 'Call me', 'Close enquiry'].map((text) => ({ type: 'QUICK_REPLY', text })) },
      ],
    }),
  });
  const result = (await response.json()) as { status?: string; category?: string; error?: { message?: string; error_user_msg?: string } };
  console.log('submit:', result.error ? `ERROR: ${result.error.error_user_msg ?? result.error.message}` : `${result.status} ${result.category}`);
  await new Promise((resolve) => setTimeout(resolve, 30_000));
  const list = (await (await fetch(`${graph}/${process.env.WHATSAPP_WABA_ID}/message_templates?fields=name,status,category&limit=50`, { headers })).json()) as { data?: { name: string; status: string; category: string }[] };
  for (const item of list.data ?? []) console.log(item.name, item.status, item.category);
})();
