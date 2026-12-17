'use client';

import { useEffect, useMemo, useState } from 'react';
import { SendHorizontal } from 'lucide-react';
import { useCrmStore } from '../../store/crmStore';

export type WaTemplate = {
  name: string;
  language: string;
  category: string;
  body: string;
  variableCount: number;
  supported: boolean;
  note?: string;
};

const fill = (body: string, values: string[]) =>
  body.replace(/\{\{(\d+)\}\}/g, (_match, index: string) => values[Number(index) - 1] || `{{${index}}}`);

// Pick an approved WhatsApp template, fill its values, and send it. Needed when the 24-hour window is closed.
export function WaTemplatePanel({
  lead,
  templates,
  onSent,
}: {
  lead: { id: string; name: string };
  templates: WaTemplate[];
  onSent?: () => void;
}) {
  const refresh = useCrmStore((state) => state.refresh);
  const [key, setKey] = useState('');
  const [values, setValues] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const chosen = useMemo(
    () => templates.find((template) => `${template.name}|${template.language}` === key),
    [templates, key],
  );

  useEffect(() => {
    if (!chosen) return;
    const firstName = lead.name.trim().split(/\s+/)[0] ?? '';
    setValues(Array.from({ length: chosen.variableCount }, (_, index) => (index === 0 ? firstName : '')));
    setError('');
  }, [chosen, lead.id, lead.name]);

  async function send() {
    if (!chosen || sending) return;
    setSending(true);
    setError('');
    try {
      const response = await fetch('/api/messages/template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: lead.id,
          name: chosen.name,
          language: chosen.language,
          variables: values,
          clientIdempotencyKey: globalThis.crypto.randomUUID(),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? 'The template could not be sent');
      setKey('');
      await refresh().catch(() => undefined);
      onSent?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The template could not be sent');
    } finally {
      setSending(false);
    }
  }

  if (!templates.length) {
    return (
      <p className="wa-tpl-empty">
        No approved templates yet. Create one in WhatsApp Manager → Message templates, and it appears here within a minute.
      </p>
    );
  }

  const ready = chosen?.supported && values.length === (chosen?.variableCount ?? 0) && values.every((value) => value.trim());

  return (
    <div className="wa-tpl">
      <select value={key} onChange={(event) => setKey(event.target.value)} aria-label="WhatsApp template">
        <option value="">Choose a template…</option>
        {templates.map((template) => (
          <option key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`}>
            {template.name} · {template.language} · {template.category.toLowerCase()}
          </option>
        ))}
      </select>
      {chosen ? (
        <>
          <p className="wa-tpl-preview">{fill(chosen.body, values)}</p>
          {chosen.note ? <p className="wa-tpl-error">{chosen.note}</p> : null}
          {chosen.variableCount > 0 ? (
            <div className="wa-tpl-vars">
              {values.map((value, index) => (
                <input
                  key={index}
                  value={value}
                  onChange={(event) => setValues((previous) => previous.map((item, position) => (position === index ? event.target.value : item)))}
                  placeholder={`Value for {{${index + 1}}}`}
                  aria-label={`Template value ${index + 1}`}
                />
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      {error ? <p className="wa-tpl-error" role="alert">{error}</p> : null}
      <button type="button" className="wa-pill-btn" onClick={() => void send()} disabled={!ready || sending}>
        <SendHorizontal size={16} aria-hidden="true" /> {sending ? 'Sending…' : 'Send template'}
      </button>
    </div>
  );
}
