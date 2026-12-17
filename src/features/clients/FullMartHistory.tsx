import { useEffect, useState } from 'react';
import { formatDate } from '../../lib/format';
import { formatMoney } from '../../data/currencies';

type Estimate = {
  quoteNumber: string; name: string; phone: string; company: string;
  createdAt: string; expiresAt: string; plan: 'monthly' | 'purchase'; total: number;
  address?: string;
  projectUrl?: string | null;
  archive?: boolean; internalPdf?: boolean;
  requirements?: { id: string; name: string }[];
  ideas?: string[];
  demo: string; pdf: string; apk: string | null; demoPassword: string | null;
};

export function FullMartHistory({ clientId, selected }: { clientId: string; selected: string | null }) {
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/clients/${encodeURIComponent(clientId)}/fullmart`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load FullMart history');
        return response.json() as Promise<Estimate[]>;
      })
      .then((entries) => {
        setEstimates(entries);
        setState('ready');
      })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [clientId]);

  useEffect(() => {
    if (state === 'ready' && selected) document.getElementById(selected)?.scrollIntoView({ block: 'nearest' });
  }, [state, selected]);

  if (state === 'ready'  && estimates.length === 0) return null;
  return (
    <section className="card section-card">
      <div className="section-head"><h2>FullMart estimates</h2></div>
      {state === 'loading' && <p role="status">Loading FullMart estimates…</p>}
      {state === 'error' && <p role="alert">FullMart history couldn’t be loaded.</p>}
      <div className="activity-feed">
        {estimates.map((estimate) => {
          const expired = Date.parse(estimate.expiresAt) <= Date.now();
          const download = `/api/clients/${encodeURIComponent(clientId)}/fullmart?estimate=${encodeURIComponent(estimate.quoteNumber)}&download=`;
          return (
            <article className="activity-item" key={estimate.quoteNumber} id={estimate.quoteNumber}>
              <span className="activity-marker" />
              <div>
                <div className="activity-title"><strong>{estimate.company || 'FullMart'} · {estimate.quoteNumber}</strong><time>{formatDate(estimate.createdAt, 'd MMM · h:mm a')}</time></div>
                <p>{estimate.name} · <bdi dir="ltr">{estimate.phone}</bdi></p>
                <p>{formatMoney(estimate.total * 100, 'INR')}{estimate.plan === 'monthly' ? ' per month' : ' one time'}</p>
                {estimate.projectUrl && <p><a className="text-link" href={estimate.projectUrl}>Open project link</a></p>}
                {estimate.address && <p>{estimate.address}</p>}
                {!!estimate.requirements?.length && <details>
                  <summary>Selected requirements</summary>
                  <ul>{estimate.requirements.map((line) => <li key={line.id}>{line.name}</li>)}</ul>
                  {estimate.ideas?.map((idea, index) => <p key={index}>{idea}</p>)}
                </details>}
                {(estimate.internalPdf || estimate.archive) && <p className="flex flex-wrap gap-3">
                  {estimate.internalPdf && <a className="text-link" href={download + 'pdf'} download>Estimate PDF</a>}
                  {estimate.archive && <a className="text-link" href={download + 'zip'} download>Technical handoff ZIP</a>}
                </p>}
                {expired ? <p>Links expired {formatDate(estimate.expiresAt)}</p> : (
                  <>
                    <p className="flex flex-wrap gap-3">
                      <a className="text-link" href={estimate.demo} target="_blank" rel="noreferrer">Web demo</a>
                      {!estimate.internalPdf && <a className="text-link" href={estimate.pdf} target="_blank" rel="noreferrer">Customer estimate PDF</a>}
                      {estimate.apk && <a className="text-link" href={estimate.apk} rel="noreferrer">Android APK</a>}
                    </p>
                    {estimate.demoPassword && <details><summary>Demo password</summary><code dir="ltr">{estimate.demoPassword}</code></details>}
                    <p>Links available until {formatDate(estimate.expiresAt)}</p>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
