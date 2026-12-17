'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Tag } from 'lucide-react';
import { useCrmStore } from '../../store/crmStore';
import { LABEL_COLORS, labelColor } from './labelColors';

type CatalogLabel = { id: string; name: string; color: number; chats: number };

// Pick labels for one chat, or make a new one. New labels live in the CRM only.
export function LabelPicker({ leadId, current }: { leadId: string; current: { name: string }[] }) {
  const refresh = useCrmStore((state) => state.refresh);
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<CatalogLabel[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  const [color, setColor] = useState(1);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    void fetch('/api/labels')
      .then((response) => response.json())
      .then((payload: { labels: CatalogLabel[] }) => {
        setCatalog(payload.labels);
        const names = new Set(current.map((label) => label.name));
        setChosen(new Set(payload.labels.filter((label) => names.has(label.name)).map((label) => label.id)));
      })
      .catch(() => setError('Labels could not be loaded.'));
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
    // Only reload the catalogue when the picker opens or the chat changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, leadId]);

  async function toggle(labelId: string) {
    const on = !chosen.has(labelId);
    setChosen((previous) => {
      const next = new Set(previous);
      if (on) next.add(labelId);
      else next.delete(labelId);
      return next;
    });
    const response = await fetch(`/api/conversations/${encodeURIComponent(leadId)}/labels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ labelId, on }),
    });
    if (!response.ok) setError('Could not save the label.');
    await refresh().catch(() => undefined);
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    const response = await fetch('/api/labels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color }),
    });
    const payload = (await response.json().catch(() => ({}))) as { label?: CatalogLabel; error?: string };
    if (!response.ok || !payload.label) {
      setError(payload.error ?? 'Could not create the label.');
      return;
    }
    setError('');
    setName('');
    setCatalog((previous) => [...previous, payload.label as CatalogLabel]);
    await toggle(payload.label.id);
  }

  return (
    <div className="wa-label-picker" ref={box}>
      <button
        type="button"
        className={`wa-icon-btn${open ? ' active' : ''}`}
        onClick={() => setOpen((value) => !value)}
        aria-label="Labels"
        aria-expanded={open}
        title="Labels"
      >
        <Tag size={20} />
      </button>
      {open ? (
        <div className="wa-label-menu" role="dialog" aria-label="Chat labels">
          <strong>Labels</strong>
          <div className="wa-label-menu-list">
            {catalog.map((label) => (
              <label key={label.id} className="wa-label-menu-row">
                <input type="checkbox" checked={chosen.has(label.id)} onChange={() => void toggle(label.id)} />
                <i style={{ background: labelColor(label.color) }} aria-hidden="true" />
                <span>{label.name}</span>
              </label>
            ))}
          </div>
          <form onSubmit={create} className="wa-label-new">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="New label name"
              maxLength={40}
              aria-label="New label name"
            />
            <div className="wa-label-swatches" role="group" aria-label="Label colour">
              {LABEL_COLORS.map((value, index) => (
                <button
                  key={value}
                  type="button"
                  className={color === index ? 'active' : ''}
                  style={{ background: value }}
                  onClick={() => setColor(index)}
                  aria-label={`Colour ${index + 1}`}
                />
              ))}
            </div>
            <button type="submit" className="wa-pill-btn" disabled={!name.trim()}>
              Create and add
            </button>
          </form>
          {error ? <p className="wa-label-error" role="alert">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
