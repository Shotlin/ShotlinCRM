// Submits the founders' lead-alert template to Meta. Sends nothing.
export {};

(async () => {
  const response = await fetch(`https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}/${process.env.WHATSAPP_WABA_ID}/message_templates`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'shotlin_lead_alert',
      language: 'en',
      category: 'UTILITY',
      components: [
        {
          type: 'BODY',
          text: 'A lead is waiting for your team.\n\nName: {{1}}\nPhone: {{2}}\nRequirement: {{3}}\nLast message: {{4}}\n\nPlease open the CRM and contact them.',
          example: { body_text: [['Rahul', '+919000000000', 'Grocery app, one store, Pune', 'Is mahine start karna hai']] },
        },
      ],
    }),
  });
  const result = (await response.json()) as { status?: string; category?: string; error?: { message?: string; error_user_msg?: string } };
  console.log(result.error ? `ERROR: ${result.error.error_user_msg ?? result.error.message}` : `${result.status} ${result.category}`);
})();
