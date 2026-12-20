'use client';

import { ShotlinLogo } from './ShotlinLogo';

import { useEffect, useRef, useState } from 'react';
import { RiCheckLine, RiDownloadLine, RiWhatsappLine, RiEraserLine, RiArrowRightUpLine, RiQuillPenLine, RiLockLine } from '@remixicon/react';
import { Button, ButtonLink } from '@/components/base/buttons/button';
import { Checkbox } from '@/components/base/checkbox/checkbox';
import { Input } from '@/components/base/input/input';

import { ScrollFade, useScrollFade } from '@/components/foundations/scroll-fade/scroll-fade';
import { StudioIntro } from './StudioIntro';
import './signing.css';

function Wave() {
  return <svg aria-hidden="true" className="sign-wave" viewBox="0 0 20 20" fill="currentColor" shapeRendering="crispEdges">
    <path d="M3 6h2v5h1V3h2v7h1V1h2v9h1V3h2v10h1v-2h1V9h3v3h-1v2h-1v2h-2v2h-2v1H6v-2H4v-3H3z"/>
    <path d="M0 2h2v2H0zM4 0h1v2H4zM16 4h2v2h-2z"/>
  </svg>;
}

type View = {
  title: string;
  kind: 'proposal' | 'agreement';
  reference: string;
  status: string;
  party: string;
  baseMinor: number;
  gstMinor: number;
  gstRatePct: number;
  reviewNote: string;
  signBoxPages: number[];
  milestones: { title: string; trigger: string; grossMinor: number }[];
  clientSignature: { name: string; title: string; signedAt: string } | null;
  countersigned: boolean;
  companySignedAt?: string | null;
};

const when = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(iso));

export function SignForm({ token, view, whatsapp }: { token: string; view: View; whatsapp?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [ink, setInk] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [open, setOpen] = useState(false);
  const fade = useScrollFade();
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState(0);
  const [current, setCurrent] = useState(0);
  const [digest, setDigest] = useState('');
  const pages = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const url = '/s/' + token + '/agreement';
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [state, setState] = useState<'idle' | 'signed'>('idle');

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ratio = 2;
    el.width = el.clientWidth * ratio;
    el.height = el.clientHeight * ratio;
    const ctx = el.getContext('2d');
    if (ctx) {
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = getComputedStyle(el).color;
    }
  }, [open]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * event.currentTarget.width / (2 * rect.width), y: (event.clientY - rect.top) * event.currentTarget.height / (2 * rect.height) };
  };
  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    const { x, y } = point(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.01, y + 0.01);
    ctx.stroke();

  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = point(event);
    setInk(true);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  const stop = () => {
    drawing.current = false;
  };
  const clear = () => {
    const el = canvas.current;
    el?.getContext('2d')?.clearRect(0, 0, el.width, el.height);
    setInk(false);
  };

  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/s/${token}/sign`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error ?? 'Could not save. Please try again.');
      setOpen(false);
      setState('signed');
      window.scrollTo(0,0);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const signed = view.status === 'client_signed' || view.status === 'signed' || state === 'signed';
  const canSign = view.status === 'sent' && state === 'idle';

  useEffect(() => {
    const root = pages.current;
    if (!root || signed) return;
    let stopped = false;
    let dispose = () => {};
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (entry.target === end.current) setReady(true);
        else setCurrent(Number(entry.target.getAttribute('data-page')));
      }
    }, { rootMargin: '-5% 0px -5% 0px' });
    async function load(container: HTMLDivElement) {
      const pdf = await import('pdfjs-dist');
      pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw Error();
      const bytes = await response.arrayBuffer();
      const fingerprint = await crypto.subtle.digest('SHA-256', bytes);
      if (stopped) return;
      setDigest(Array.from(new Uint8Array(fingerprint), n => n.toString(16).padStart(2,'0')).join(''));
      const task = pdf.getDocument({data: new Uint8Array(bytes)});
      dispose = () => { void task.destroy(); };
      const doc = await task.promise;
      if (stopped) return;
      setCount(doc.numPages);
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        if (stopped) return;
        const canvas = document.createElement('canvas');
        const viewport = page.getViewport({scale: Math.min(2, 1200 / page.getViewport({scale:1}).width)});
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.className = 'block w-full shadow-sm';
        canvas.dataset.page = String(i);
        canvas.setAttribute('aria-label', 'Page ' + i + ' of ' + doc.numPages);
        await page.render({canvas,viewport}).promise;
        if (stopped) return;
        container.append(canvas);
        observer.observe(canvas);
        page.cleanup();
      }
      setLoaded(true);
      if (end.current) observer.observe(end.current);
    }
    void load(root).catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; observer.disconnect(); dispose(); root.replaceChildren(); };
  }, [url, signed]);

  useEffect(() => {
    if (!open) return;
    const el = panel.current;
    const viewport = window.visualViewport;
    function fit() {
      if (!viewport || !el) return;
      el.style.setProperty('--visible-height', viewport.height + 'px');
      el.style.setProperty('--keyboard', Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + 'px');
    }
    fit();
    el?.focus({ preventScroll: true });
    const page = view.signBoxPages[0] || count;
    pages.current?.querySelector('[data-page="'+page+'"]')?.scrollIntoView({block:'start'});
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
    };
  }, [open, count, view.signBoxPages]);

  if (signed) return <section className="sign-room sign-receipt flex min-h-dvh items-center justify-center p-4">
    <div className="flex w-full max-w-md flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xl sm:p-8">
      <div className="flex items-center justify-between"><ShotlinLogo/><RiCheckLine size={32}/></div>
      <h1 role="status" className="text-title-1-semibold">Signature <em>recorded</em></h1>
      <p className="text-body-medium">{view.title}</p>
      <p className="text-body-regular text-text-secondary">{view.clientSignature ? view.clientSignature.name + ' · ' + when(view.clientSignature.signedAt) : 'Thank you. Your signed copy is ready.'}</p>
      <ButtonLink className="sign-submit" leadingIcon={RiDownloadLine} href={url+'?download=1'} download>Download signed PDF</ButtonLink>
      {whatsapp && <>
        <Button variant="secondary" className="sign-share" leadingIcon={RiWhatsappLine} onClick={()=>{
          const file = new URL(url, window.location.origin);
          const message = 'Hi Shotlin, I signed the ' + view.kind + '. Here is the signed PDF: ' + file.href;
          window.open('https://wa.me/' + whatsapp + '?text=' + encodeURIComponent(message),'_blank','noopener,noreferrer');
        }}>Share via WhatsApp</Button>
        <p className="text-caption-1-medium text-text-secondary">Opens a draft for Shotlin. The private PDF link works until the signing link expires.</p>
      </>}
    </div>
  </section>;

  const title = view.title.replace(/ (agreement|proposal)$/i, '');
  return <div className="sign-room">
    <StudioIntro/>
    <div className="mx-auto max-w-5xl px-3 sm:px-8">
      <header className="flex items-center justify-between border-b border-separator-border py-5">
        <ShotlinLogo/>
        <span className="flex items-center gap-2 text-caption-1-medium"><RiLockLine size={15}/>Private {view.kind}</span>
      </header>
      <div className="flex flex-col items-center gap-4 py-9 text-center sm:py-14">
        <span className="rounded-full border border-border-button-default bg-background-primary-default px-3 py-1 text-caption-1-medium">{view.reference || view.party}</span>
        <h1 className="text-title-1-semibold text-balance sm:text-display-1-semibold">{title}{title !== view.title && <> <em>{view.kind}</em></>}</h1>
        <p className="text-body-regular text-text-secondary">Review the document below{canSign && ' before signing'}.</p>
        {view.companySignedAt && <p className="flex items-center gap-1 text-caption-1-medium text-text-secondary"><RiCheckLine size={15}/>Signed by Shotlin on {when(view.companySignedAt)}</p>}
      </div>
      <div className="sign-bar sticky top-0 z-10 mx-auto flex max-w-3xl items-center justify-between gap-3 px-3 py-3 text-caption-1-medium sm:px-5">
        <span>Page {current || 1} / {count || '…'}</span>
        <div className="flex flex-1 gap-1" aria-hidden="true">{Array.from({length:Math.min(count,32)},(_,i)=><i key={i} className="h-1 flex-1 rounded-full bg-text-primary" style={{opacity:i < Math.ceil((current || 1)*Math.min(count,32)/count) ? 1 : .14}}/>)}</div>
        <a className="flex items-center gap-1" href={url} target="_blank" rel="noreferrer">Open PDF <RiArrowRightUpLine size={16}/></a>
      </div>
      <div ref={pages} className="sign-pages mx-auto flex max-w-3xl flex-col gap-5"/>
      {failed ? <p role="alert">Could not display all pages. Open the PDF separately or reload this page.</p> : !count && <p role="status">Opening document…</p>}
      <div ref={end} className="h-6"/>
      {!canSign && <p>This document is currently closed for signing.</p>}
      {canSign && !open && !failed && <div className="sign-dock fixed inset-x-0 z-20 mx-auto flex w-fit max-w-full items-center justify-center gap-3 rounded-full p-1 shadow-xl">
        <Button className="sign-action" disabled={!loaded} onClick={()=>{
          fade.reset();
          setOpen(true);
        }}><span className="flex items-center gap-3"><Wave/>{!loaded ? 'Opening document…' : ready ? 'Add your signature' : 'Go to signature'}</span></Button>
      </div>}
    </div>
    {open && <section ref={panel} tabIndex={-1} aria-label="Sign document" className="signature-sheet fixed inset-x-2 z-20 mx-auto flex max-w-xl flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-2xl outline-none">
      <div className="sign-heading flex shrink-0 items-center justify-between gap-2 px-4 py-3">
        <h2 className="flex items-center gap-2 text-title-3-semibold"><RiQuillPenLine/>Sign {view.kind}</h2>
        <Button variant="secondary" size="small" disabled={busy} onClick={()=>{setOpen(false);setInk(false);setConsent(false);}}>Close</Button>
      </div>
      <div className="relative flex min-h-0 flex-col">
      <ScrollFade progress={fade.progress}/>
      <div tabIndex={0} onScroll={fade.onScroll} className="sign-fields flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain px-4 py-3">
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <Input label="Full name" value={name} onChange={setName} autoComplete="name" maxLength={120} isRequired/>
        <Input label="Phone number" type="tel" autoComplete="tel" maxLength={20} value={phone} onChange={setPhone} isRequired/>
      </div>
      <div className="flex items-center justify-between text-body-medium">Draw your signature
        <Button variant="secondary" size="small" leadingIcon={RiEraserLine} onClick={clear}>Clear</Button>
      </div>
      <canvas ref={canvas} className="w-full touch-none cursor-crosshair rounded-xl border border-border-button-default bg-background-secondary-default text-text-primary" onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} aria-label="Signature pad"/>
      <div className="flex flex-col gap-1 pt-1">
        <Checkbox size="sm" className="py-1" isSelected={consent} onChange={setConsent}>
          I have read and agree to this {view.kind}. I’m authorised to sign for the client.
        </Checkbox>
        <p className="text-caption-1-regular text-text-secondary">
          The PDF records your name, phone, signature, time and IP address.
        </p>
        <div className="flex flex-wrap gap-x-4 text-caption-1-medium text-text-secondary">
          <a href="https://shotlin.in/terms" target="_blank" rel="noopener noreferrer" className="py-1 underline underline-offset-2">Terms &amp; Conditions</a>
          <a href="https://shotlin.in/privacy" target="_blank" rel="noopener noreferrer" className="py-1 underline underline-offset-2">Privacy Policy</a>
        </div>
      </div>
      {error && <p className="text-text-error-primary" role="alert">{error}</p>}
      </div></div>
      <div className="shrink-0 border-t border-separator-border p-3">
      <Button className="sign-submit w-full" leadingIcon={RiCheckLine} disabled={busy || !ink || !consent || name.trim().length < 2 || !/^\+?\d{7,15}$/.test(phone.replace(/[ ()-]/g,''))} onClick={()=>void send({action:'sign', name, phone, digest, signature:canvas.current?.toDataURL('image/png'), consent})}>{busy ? 'Saving…' : 'Agree and sign'}</Button>
      </div>
    </section>}
  </div>;
}
