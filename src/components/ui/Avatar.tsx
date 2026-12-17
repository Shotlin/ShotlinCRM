'use client';

import { RiWhatsappFill } from '@remixicon/react';
import { initials } from '../../lib/format';
import { useCrmStore } from '../../store/crmStore';

const tail = (phone: string) => phone.replace(/\D/g, '').slice(-10);

// The contact's WhatsApp photo when we have it; a small WhatsApp mark when we only have their chat.
export function Avatar({
  name,
  size = 'md',
  muted = false,
  leadId,
  phone,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  muted?: boolean;
  leadId?: string;
  phone?: string;
}) {
  const wanted = tail(phone ?? '');
  const match = (lead: { id: string; phone: string }) => (leadId ? lead.id === leadId : wanted.length === 10 && tail(lead.phone) === wanted);
  const contact = useCrmStore((state) => (leadId || wanted ? (state.leads.find(match) ?? state.chats.find(match)) : undefined));
  const chatted = useCrmStore((state) => Boolean(contact) && state.messages.some((message) => message.leadId === contact?.id));
  return (
    <span className={`avatar avatar-${size}${muted ? ' avatar-muted' : ''}`} aria-hidden="true">
      {contact?.hasAvatar ? (
        <img src={`/api/leads/${encodeURIComponent(contact.id)}/avatar`} alt="" loading="lazy" decoding="async" />
      ) : (
        initials(name)
      )}
      {chatted ? (
        <i className="avatar-wa">
          <RiWhatsappFill size={size === 'lg' ? 16 : 12} />
        </i>
      ) : null}
    </span>
  );
}
