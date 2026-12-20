'use client';

import { LoaderCircle, PenLine, ShieldCheck, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

type Company = { hasSignature: boolean; name: string; title: string; autoSign: boolean };

// The company signature or seal, who signs for Shotlin, and whether it goes on every document before it is sent.
export function CompanySignatureSettings() {
  const [company, setCompany] = useState<Company | null>(null);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  // Changes when a new picture is saved, so the preview reloads.
  const [version, setVersion] = useState(0);
  const picker = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const response = await fetch('/api/settings/signature', { cache: 'no-store' });
    if (!response.ok) return;
    const payload = (await response.json()) as Company;
    setCompany(payload);
    setName((current) => current || payload.name);
    setTitle((current) => current || payload.title);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const respond = async (response: Response, done: string) => {
    const payload = (await response.json().catch(() => null)) as (Company & { error?: string }) | null;
    setBusy(false);
    if (!response.ok || !payload) {
      setError(payload?.error ?? 'That did not work.');
      return;
    }
    setCompany(payload);
    setSaved(done);
  };

  const upload = async (file: File) => {
    setBusy(true);
    setError('');
    setSaved('');
    const data = new FormData();
    data.set('file', file);
    data.set('name', name);
    data.set('title', title);
    await respond(await fetch('/api/settings/signature', { method: 'POST', body: data }), 'Signature saved. Drafts now carry it.');
    setVersion((value) => value + 1);
  };

  const toggle = async (autoSign: boolean) => {
    setBusy(true);
    setError('');
    setSaved('');
    await respond(
      await fetch('/api/settings/signature', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ autoSign }) }),
      autoSign ? 'Every new agreement and proposal will be signed for Shotlin.' : 'Documents will no longer be signed before sending.',
    );
  };

  return (
    <section className="card section-card bk-tint-go">
      <h3><PenLine size={16} aria-hidden="true" /> Signature for Shotlin</h3>
      {error ? <p className="bk-error" role="alert">{error}</p> : null}
      {saved ? <p className="bk-note" role="status"><ShieldCheck size={14} aria-hidden="true" /> {saved}</p> : null}

      <div className="bk-form">
        <label>Signing for Shotlin<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Sayan Mondal" /></label>
        <label>Designation<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Proprietor" /></label>
      </div>

      <div className="bk-drop">
        <input
          ref={picker}
          type="file"
          accept="image/png,image/jpeg"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            event.target.value = '';
          }}
        />
        {company?.hasSignature ? (
          <img src={`/api/settings/signature/image?v=${version}`} alt="Saved company signature" style={{ maxHeight: 96, maxWidth: '100%', objectFit: 'contain' }} />
        ) : (
          <p>No company signature saved yet. Upload a picture of the signature or seal (PNG or JPG, under 2 MB). A clear picture on a white or transparent background looks best.</p>
        )}
        <button type="button" className="btn btn-secondary" disabled={busy || name.trim().length < 2} onClick={() => picker.current?.click()}>
          {busy ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <Upload size={15} aria-hidden="true" />} {company?.hasSignature ? 'Change signature' : 'Upload signature'}
        </button>
      </div>
      {name.trim().length < 2 ? <p className="bk-sub">Type the name of the person signing for Shotlin before uploading.</p> : null}

      <label className="bk-note bk-note-top">
        <input type="checkbox" checked={company?.autoSign ?? true} disabled={busy || !company} onChange={(event) => void toggle(event.target.checked)} />{' '}
        Sign every agreement and proposal for Shotlin as soon as it is made. The signature goes in the Shotlin box, or on a page at the end when the document has no Shotlin box.
      </label>
    </section>
  );
}
