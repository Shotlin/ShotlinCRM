// Shows the WhatsApp account's health and its message templates. Reads only; prints no secrets.
const graph = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;
const get = async (path: string) => (await fetch(`${graph}/${path}`, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}` } })).json();

(async () => {
  console.log(JSON.stringify(await get(`${process.env.WHATSAPP_PHONE_NUMBER_ID}?fields=verified_name,name_status,quality_rating,messaging_limit_tier,health_status`)));
  console.log(JSON.stringify(await get(`${process.env.WHATSAPP_WABA_ID}?fields=name,account_review_status,business_verification_status,health_status`)));
  const list = (await get(`${process.env.WHATSAPP_WABA_ID}/message_templates?fields=name,status,category,language,rejected_reason&limit=50`)) as { data?: unknown[] };
  console.log(JSON.stringify(list.data ?? list));
})();

export {};
