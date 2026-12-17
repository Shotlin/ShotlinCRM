// Submits Shotlin's message templates to Meta for approval. Sends nothing to customers.
const graph = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;

const buttons = (...texts: string[]) => ({ type: 'BUTTONS', buttons: [...texts, 'Stop'].map((text) => ({ type: 'QUICK_REPLY', text })) });

const templates = [
  {
    name: 'shotlin_demo_ready',
    body: 'Hello {{1}} 🙏 Shotlin se.\n\nAapne app ya website ke baare mein message kiya tha. Jawab dene mein der hui, uske liye sorry.\n\nAapke liye live demo ready hai, phone mein install karke khud dekh sakte hain. Neeche button dabaiye, yahin bhej denge.',
    buttons: buttons('Demo bhejo', 'Price batao'),
  },
  {
    name: 'shotlin_plans',
    body: 'Hello {{1}} 🙏 Shotlin se, aapne price poocha tha.\n\nApni ek dukaan ke liye (single vendor): ₹3,000 per month ya ₹30,000 one time.\nBahut saari dukaano wala (multi vendor): ₹5,000 per month ya ₹50,000 one time.\n18% GST extra, setup fee zero.\n\nCustomer app, vendor app, rider app, website aur dashboard sab saath milta hai. Aapka kaunsa business hai?',
    buttons: buttons('Demo bhejo', 'Call karo'),
  },
  {
    name: 'shotlin_restaurant_app',
    body: 'Hello {{1}} 🙏 Shotlin se.\n\nRestaurant, cafe ya cloud kitchen ke liye apna khud ka order app: menu, online order, kitchen screen aur delivery, sab ek jagah. Order seedha aapke paas aata hai.\n\nDemo app try karna chahenge?',
    buttons: buttons('Demo bhejo', 'Call karo'),
  },
  {
    name: 'shotlin_grocery_app',
    body: 'Hello {{1}} 🙏 Shotlin se.\n\nKirana aur grocery ke liye apna app: customer phone se order kare, aap dukaan app mein billing aur khata sambhalein, aur delivery wale ko order seedha mile.\n\nApni dukaan ke naam se kaisa dikhega, demo mein dekhna chahenge?',
    buttons: buttons('Demo bhejo', 'Price batao'),
  },
];

(async () => {
  for (const template of templates) {
    const response = await fetch(`${graph}/${process.env.WHATSAPP_WABA_ID}/message_templates`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: template.name,
        language: 'en',
        category: 'MARKETING',
        components: [{ type: 'BODY', text: template.body, example: { body_text: [['Rahul']] } }, template.buttons],
      }),
    });
    const result = (await response.json()) as { status?: string; category?: string; error?: { message?: string; error_user_msg?: string } };
    console.log(template.name, result.error ? `ERROR: ${result.error.error_user_msg ?? result.error.message}` : `${result.status} ${result.category}`);
  }
})();

export {};
