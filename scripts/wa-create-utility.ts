// Submits a plain "your enquiry" update as a utility template. Meta decides the final category.
export {};

const graph = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;

(async () => {
  const response = await fetch(`${graph}/${process.env.WHATSAPP_WABA_ID}/message_templates`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'shotlin_enquiry_update',
      language: 'en',
      category: 'UTILITY',
      components: [
        {
          type: 'BODY',
          text: 'Hello {{1}}, this is an update on the enquiry you sent to Shotlin on {{2}}.\n\nYour enquiry is still open and waiting for your reply. Tap "Continue" to carry on in this chat, or "Close enquiry" if you no longer need it.',
          example: { body_text: [['Rahul', '10 December']] },
        },
        { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Continue' }, { type: 'QUICK_REPLY', text: 'Close enquiry' }] },
      ],
    }),
  });
  const result = (await response.json()) as { status?: string; category?: string; error?: { message?: string; error_user_msg?: string } };
  console.log(result.error ? `ERROR: ${result.error.error_user_msg ?? result.error.message}` : `${result.status} ${result.category}`);
})();
