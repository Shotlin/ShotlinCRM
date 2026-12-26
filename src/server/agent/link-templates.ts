// Only these exact Utility templates may be used after the customer window closes.
export const reminders = {
  agreement: {
    name: 'shotlin_agreement_review_v1',
    body: 'A gentle reminder about your Shotlin agreement {{1}}. Please review the link we shared whenever convenient. If you have a question or need a change, you can reply here.',
  },
  payment: {
    name: 'shotlin_payment_link_v1',
    body: 'A gentle reminder about the payment link we shared for your Shotlin agreement {{1}}. Please ignore this message if you have already paid. If you need help, you can reply here.',
  },
} as const;
export type LinkKind = keyof typeof reminders;

// A serious lead while the founder's own 24-hour window is closed. Name, phone, requirement, last message.
export const leadAlert = {
  name: 'shotlin_lead_alert',
  body: 'A lead is waiting for your team.\n\nName: {{1}}\nPhone: {{2}}\nRequirement: {{3}}\nLast message: {{4}}\n\nPlease open the CRM and contact them.',
} as const;

export const ownerNotice = {
  name: 'shotlin_crm_updates_v1',
  body: 'You have pending updates in your Shotlin CRM workspace. Reply here to receive your summary, or open https://crm.shotlin.in to review them. We will hold further WhatsApp alerts until you reply.',
} as const;
