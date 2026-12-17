import { phoneCountry } from '@/utils/country';
import { labelColor } from './labelColors';
import { LabelPicker } from './LabelPicker';
import { WaTemplatePanel, type WaTemplate } from './WaTemplatePanel';
import { VoiceNote } from './VoiceNote';
import { CALL_START_EVENT } from '../../components/layout/CallManager';
import { RiVideoOnLine } from '@remixicon/react';
import { ButtonLink } from '@/components/base/buttons/button';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Info,
  Moon,
  Phone,
  Sun,
  Trash2,
  Mic,
  Paperclip,
  Image as ImageIcon,
  Music,
  Search,
  SendHorizontal,
  Sparkles,
  User,
  Video,
  X,
  CircleAlert,
  Lock,
} from 'lucide-react';
import { isToday, isYesterday, parseISO, differenceInCalendarDays } from 'date-fns';
import { useBackClose } from '../../lib/useBackClose';
import { Link } from '../../lib/router';
import { formatMoney } from '../../data/currencies';
import type { Lead, Message } from '../../data/types';
import { formatDate, formatFollowUp } from '../../lib/format';
import { useCrmStore } from '../../store/crmStore';
import { StatusPill } from '../../components/ui/Badges';
import { useToast } from '../../components/ui/Toast';

type MessageTemplate = { id: string; name: string; body: string };
type LoadedDraft = {
  id: string;
  leadId: string;
  body: string;
  triggeringMessageId: string | null;
  generatedAt: string;
};
const NO_LABEL = '\u0000none';

type Filter = 'all' | 'needs' | 'unread' | 'pipeline' | 'meta';

// Set by the WhatsApp agent when a person has to take over; cleared when someone on the team replies.
const NEEDS_YOU = 'ai:handover';

function renderPreview(template: MessageTemplate, name: string, company: string, followUpAt?: string) {
  return template.body
    .replace(/\{\{\s*name\s*\}\}/g, name)
    .replace(/\{\{\s*company\s*\}\}/g, company)
    .replace(/\{\{\s*followUpDate\s*\}\}/g, followUpAt ? formatDate(followUpAt, 'd MMM') : '');
}

// Same rules as the WhatsApp chat list: time today, "Yesterday", weekday, then date.
function listTime(iso: string) {
  const date = parseISO(iso);
  if (isToday(date)) return formatDate(iso, 'h:mm a');
  if (isYesterday(date)) return 'Yesterday';
  if (differenceInCalendarDays(new Date(), date) < 7) return formatDate(iso, 'EEEE');
  return formatDate(iso, 'dd/MM/yyyy');
}

function dayLabel(iso: string) {
  const date = parseISO(iso);
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return formatDate(iso, 'd MMMM yyyy');
}

const previewText = (message: Message | undefined, fallback: string) => {
  if (!message) return fallback;
  if (message.body && !/^\[(image|video|audio|document)\]$/.test(message.body)) return message.body;
  if (message.kind === 'image') return 'Photo';
  if (message.kind === 'video') return 'Video';
  if (message.kind === 'audio') return 'Voice message';
  if (message.kind === 'document') return 'Document';
  return message.body || fallback;
};

function Ticks({ state, className = '' }: { state: Message['state']; className?: string }) {
  if (state === 'failed') return <CircleAlert size={15} className={`wa-tick wa-tick-failed ${className}`} aria-label="Failed" />;
  if (state === 'queued' || state === 'sample') return <Clock size={13} className={`wa-tick ${className}`} aria-label="Sending" />;
  if (state === 'sent') return <Check size={16} className={`wa-tick ${className}`} aria-label="Sent" />;
  return (
    <CheckCheck
      size={16}
      className={`wa-tick${state === 'read' ? ' wa-tick-read' : ''} ${className}`}
      aria-label={state === 'read' ? 'Read' : 'Delivered'}
    />
  );
}

function WaAvatar({ size = 49, lead }: { size?: number; lead?: { id: string; hasAvatar?: boolean } }) {
  return (
    <span className="wa-avatar" style={{ width: size, height: size }} aria-hidden="true">
      {lead?.hasAvatar ? (
        <img src={`/api/leads/${encodeURIComponent(lead.id)}/avatar`} alt="" width={size} height={size} loading="lazy" decoding="async" />
      ) : (
        <User size={Math.round(size * 0.62)} strokeWidth={0} fill="currentColor" />
      )}
    </span>
  );
}


export function InboxPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [waMode, setWaMode] = useState<'cloud' | 'linked' | null>(null);
  const [waTemplates, setWaTemplates] = useState<WaTemplate[]>([]);
  const [showWaTemplates, setShowWaTemplates] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [labelFilter, setLabelFilter] = useState<string[]>([]);
  const [countryFilter, setCountryFilter] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [sending, setSending] = useState(false);
  const [mobilePane, setMobilePane] = useState<'list' | 'thread'>('list');
  const [infoOpen, setInfoOpen] = useState(false);
  const [loadedDraft, setLoadedDraft] = useState<LoadedDraft | null>(null);
  const [inboxReady, setInboxReady] = useState(false);
  const messages = useCrmStore((state) => state.messages);
  const leads = useCrmStore((state) => state.leads);
  const chats = useCrmStore((state) => state.chats);
  const sendMessage = useCrmStore((state) => state.sendMessage);
  const refresh = useCrmStore((state) => state.refresh);
  const { notify } = useToast();
  const threadEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const markedReadRef = useRef(new Set<string>());

  useEffect(() => {
    fetch('/api/templates')
      .then((response) => (response.ok ? response.json() : { templates: [] }))
      .then((payload: { templates?: MessageTemplate[] }) => setTemplates(payload.templates ?? []))
      .catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const leadId = search.get('leadId');
    const draftId = search.get('draftId');
    if (leadId) {
      setSelectedId(leadId);
      setMobilePane('thread');
    }
    if (!draftId) {
      setInboxReady(true);
      return;
    }
    void fetch(`/api/ai/replies/${draftId}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('AI draft could not be loaded');
        return (await response.json()) as {
          draft: {
            id: string;
            leadId: string;
            body: string;
            triggeringMessageId: string | null;
            generatedAt: string;
          };
        };
      })
      .then(({ draft }) => {
        setSelectedId(draft.leadId);
        setMobilePane('thread');
        setReply(draft.body);
        setLoadedDraft({
          id: draft.id,
          leadId: draft.leadId,
          body: draft.body,
          triggeringMessageId: draft.triggeringMessageId,
          generatedAt: draft.generatedAt,
        });
      })
      .catch(() => notify('AI draft could not be loaded'))
      .finally(() => setInboxReady(true));
  }, [notify]);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setFilePreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // WhatsApp-style dark mode, remembered per browser. It is set on <html> so the slim side rail follows it too.
  useEffect(() => {
    const saved = window.localStorage.getItem('wa-theme');
    if (saved === 'light' || saved === 'dark') setTheme(saved);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.waTheme = theme;
    window.localStorage.setItem('wa-theme', theme);
    return () => {
      delete document.documentElement.dataset.waTheme;
    };
  }, [theme]);

  // Does this CRM send through the official API, and which templates are approved?
  useEffect(() => {
    void fetch('/api/whatsapp/templates')
      .then((response) => response.json())
      .then((payload: { mode: 'cloud' | 'linked'; templates: WaTemplate[] }) => {
        setWaMode(payload.mode);
        setWaTemplates(payload.templates);
      })
      .catch(() => undefined);
  }, []);
  // Keeps the "time left in the chat window" fresh without reloading.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // On a phone, back goes from the chat to the chat list (and from contact info to the chat).
  const phone = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 780px)').matches;
  useBackClose(mobilePane === 'thread' && phone(), () => setMobilePane('list'));
  useBackClose(infoOpen && phone(), () => setInfoOpen(false));

  // On a phone an open chat is full screen, like WhatsApp: hide the bottom menu while it is open.
  useEffect(() => {
    document.documentElement.dataset.waThread = mobilePane === 'thread' ? '1' : '0';
    return () => {
      delete document.documentElement.dataset.waThread;
    };
  }, [mobilePane]);

  const pipelineIds = useMemo(() => new Set(leads.map((lead) => lead.id)), [leads]);

  const byLead = useMemo(() => {
    const map = new Map<string, Message[]>();
    for (const message of messages) {
      const list = map.get(message.leadId);
      if (list) list.push(message);
      else map.set(message.leadId, [message]);
    }
    for (const list of map.values()) list.sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    return map;
  }, [messages]);

  const conversations = useMemo(
    () =>
      [...leads, ...chats]
        .filter((lead) => byLead.has(lead.id))
        .sort((a, b) => {
          const lastA = byLead.get(a.id)?.at(-1)?.sentAt ?? a.lastActivityAt;
          const lastB = byLead.get(b.id)?.at(-1)?.sentAt ?? b.lastActivityAt;
          return lastB.localeCompare(lastA);
        }),
    [leads, chats, byLead],
  );

  // Countries ordered by how many chats each has, so your busiest market is always first.
  const countries = useMemo(() => {
    const tally = new Map<string, { code: string; name: string; flag: string; count: number }>();
    for (const lead of conversations) {
      const country = phoneCountry(lead.phone);
      if (!country) continue;
      const entry = tally.get(country.code) ?? { ...country, count: 0 };
      entry.count += 1;
      tally.set(country.code, entry);
    }
    return [...tally.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [conversations]);

  const toggleLabelFilter = (name: string) =>
    setLabelFilter((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]));

  const allLabels = useMemo(() => {
    const seen = new Map<string, { name: string; color: number; count: number }>();
    for (const lead of conversations) {
      for (const label of lead.labels ?? []) {
        const entry = seen.get(label.name) ?? { ...label, count: 0 };
        entry.count += 1;
        seen.set(label.name, entry);
      }
    }
    return [...seen.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [conversations]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return conversations.filter((lead) => {
      if (filter === 'needs' && !lead.tags?.includes(NEEDS_YOU)) return false;
      if (filter === 'unread' && !(lead.unread && lead.unread > 0)) return false;
      if (filter === 'pipeline' && !pipelineIds.has(lead.id)) return false;
      if (filter === 'meta' && lead.source !== 'meta') return false;
      if (labelFilter.length) {
        const mine = lead.labels ?? [];
        const wantsNone = labelFilter.includes(NO_LABEL);
        const matches = mine.some((label) => labelFilter.includes(label.name)) || (wantsNone && mine.length === 0);
        if (!matches) return false;
      }
      if (countryFilter && phoneCountry(lead.phone)?.code !== countryFilter) return false;
      return (
        !needle ||
        lead.name.toLowerCase().includes(needle) ||
        lead.company.toLowerCase().includes(needle) ||
        lead.phone.replace(/\D/g, '').includes(needle.replace(/\D/g, '') || '\u0000')
      );
    });
  }, [conversations, query, filter, labelFilter, countryFilter, pipelineIds]);

  // Like WhatsApp Web, nothing is open until a chat is chosen.
  const selected: Lead | null = conversations.find((lead) => lead.id === selectedId) ?? null;
  const thread = useMemo(() => (selected ? byLead.get(selected.id) ?? [] : []), [byLead, selected]);
  const inPipeline = selected ? pipelineIds.has(selected.id) : false;
  const windowMs = selected?.windowEndsAt ? new Date(selected.windowEndsAt).getTime() - now : 0;
  const windowOpen = windowMs > 0;
  const windowLabel = windowOpen
    ? `${Math.floor(windowMs / 3_600_000)}h ${Math.floor((windowMs % 3_600_000) / 60_000)}m left to reply freely`
    : 'Chat window closed · send a template';
  const selectedTemplate = templates.find((template) => template.id === templateId);
  const preview =
    selectedTemplate && selected
      ? renderPreview(selectedTemplate, selected.name, selected.company, selected.followUpAt)
      : '';
  const draftStale = useMemo(() => {
    if (!loadedDraft?.triggeringMessageId) return false;
    const trigger = messages.find((message) => message.id === loadedDraft.triggeringMessageId);
    const latestInbound = messages
      .filter((message) => message.leadId === loadedDraft.leadId && message.direction === 'inbound')
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
    return Boolean(trigger && latestInbound && latestInbound.sentAt > trigger.sentAt);
  }, [loadedDraft, messages]);

  useEffect(() => {
    if (!inboxReady || !selected) return;
    const compactLayout = window.matchMedia('(max-width: 780px)').matches;
    if (compactLayout && mobilePane !== 'thread') return;
    const key = `${selected.id}:${selected.lastActivityAt}:${selected.unread ?? 0}`;
    if (markedReadRef.current.has(key)) return;
    markedReadRef.current.add(key);
    void fetch(`/api/conversations/${selected.id}/read`, { method: 'POST' })
      .then(() => (selected.unread ? refresh() : undefined))
      .catch(() => undefined);
  }, [inboxReady, mobilePane, selected, refresh]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.length, selected?.id]);

  const chooseConversation = (leadId: string) => {
    setSelectedId(leadId);
    setTemplateId('');
    setFile(null);
    setReply('');
    setLoadedDraft(null);
    setMobilePane('thread');
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0] ?? null;
    if (next && next.size > 64 * 1024 * 1024) {
      notify('Choose a file smaller than 64 MB');
      event.target.value = '';
      return;
    }
    setLoadedDraft(null);
    setFile(next);
    setAttachOpen(false);
    // Lets the same file be picked again after it was removed.
    event.target.value = '';
  };

  const deleteMessage = async (id: string) => {
    try {
      const response = await fetch(`/api/messages/${id}`, { method: 'DELETE' });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? 'Could not delete the message');
      await refresh();
      notify('Deleted from your CRM');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not delete the message');
    } finally {
      setDeletingId(null);
    }
  };

  const addToPipeline = async () => {
    if (!selected) return;
    try {
      const response = await fetch(`/api/conversations/${selected.id}/pipeline`, { method: 'POST' });
      if (!response.ok) throw new Error('Could not add this chat to the pipeline');
      await refresh();
      notify('Added to pipeline as a new lead');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not add this chat to the pipeline');
    }
  };

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || sending || draftStale) return;
    if (!reply.trim() && !selectedTemplate && !file) return;
    setSending(true);
    let sentViaAi = false;
    try {
      if (loadedDraft && loadedDraft.leadId === selected.id && !selectedTemplate && !file) {
        const edited = await fetch(`/api/ai/replies/${loadedDraft.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: reply.trim() }),
        });
        if (!edited.ok) {
          const payload = (await edited.json().catch(() => null)) as { error?: string } | null;
          throw new Error(payload?.error ?? 'The draft could not be saved');
        }
        const sent = await fetch(`/api/ai/replies/${loadedDraft.id}/send`, {
          method: 'POST',
        });
        if (!sent.ok) {
          const payload = (await sent.json().catch(() => null)) as { error?: string } | null;
          throw new Error(payload?.error ?? 'The draft could not be sent');
        }
        sentViaAi = true;
      } else {
        await sendMessage(selected.id, selectedTemplate ? '' : reply.trim(), {
          templateId: selectedTemplate?.id,
          file: file ?? undefined,
        });
      }
      setLoadedDraft(null);
      setReply('');
      setTemplateId('');
      setFile(null);
      for (const input of [fileInputRef, docInputRef, audioInputRef]) if (input.current) input.current.value = '';
      if (sentViaAi) await refresh().catch(() => undefined);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Message could not be queued');
    } finally {
      setSending(false);
    }
  };

  const canSend = !sending && !draftStale && Boolean(reply.trim() || selectedTemplate || file);

  return (
    <div className={`wa-app${mobilePane === 'thread' ? ' wa-mobile-thread' : ''}${infoOpen ? ' wa-info-open' : ''}`}>
      <section className="wa-list" aria-label="Chats">
        <header className="wa-list-head">
          <h1>Chats</h1>
          <button
            type="button"
            className="wa-icon-btn wa-theme-toggle"
            onClick={() => setTheme((value) => (value === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </header>
        <div className="wa-search-wrap">
          <label className="wa-search">
            <Search size={16} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search or start a new chat"
              aria-label="Search chats"
            />
          </label>
        </div>
        <div className="wa-filters" role="group" aria-label="Filter chats">
          {(
            [
              ['all', 'All'],
              ['needs', `Needs you ${conversations.filter((lead) => lead.tags?.includes(NEEDS_YOU)).length || ''}`.trim()],
              ['unread', 'Unread'],
              ['pipeline', 'Pipeline'],
              ['meta', 'Meta'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? 'active' : ''}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {countries.length ? (
          <div className="wa-country-filters" role="group" aria-label="Filter by country">
            {countries.map((country) => (
              <button
                key={country.code}
                type="button"
                className={countryFilter === country.code ? 'active' : ''}
                title={country.name}
                onClick={() => setCountryFilter(countryFilter === country.code ? null : country.code)}
              >
                <span aria-hidden="true">{country.flag}</span> {country.name} <small>{country.count}</small>
              </button>
            ))}
          </div>
        ) : null}

        {allLabels.length ? (
          <div className="wa-label-filters" role="group" aria-label="Filter by label">
            <button
              type="button"
              className={labelFilter.includes(NO_LABEL) ? 'active' : ''}
              style={{ ['--label' as string]: '#7f9aa8' }}
              onClick={() => toggleLabelFilter(NO_LABEL)}
            >
              No label
            </button>
            {allLabels.map((label) => (
              <button
                key={label.name}
                type="button"
                className={labelFilter.includes(label.name) ? 'active' : ''}
                style={{ ['--label' as string]: labelColor(label.color) }}
                onClick={() => toggleLabelFilter(label.name)}
              >
                {label.name} <small>{label.count}</small>
              </button>
            ))}
          </div>
        ) : null}

        <div className="wa-chat-list">
          {filtered.map((lead) => {
            const list = byLead.get(lead.id) ?? [];
            const last = list.at(-1);
            const unread = lead.unread ?? 0;
            return (
              <button
                type="button"
                key={lead.id}
                className={`wa-chat-row${selected?.id === lead.id ? ' active' : ''}`}
                onClick={() => chooseConversation(lead.id)}
              >
                <WaAvatar lead={lead} />
                <span className="wa-chat-main">
                  <span className="wa-chat-top">
                    <strong>
                      {phoneCountry(lead.phone) ? <span className="wa-flag" title={phoneCountry(lead.phone)?.name}>{phoneCountry(lead.phone)?.flag}</span> : null}
                      {lead.name}
                    </strong>
                    <small className={unread ? 'unread' : ''}>
                      {listTime(last?.sentAt ?? lead.lastActivityAt)}
                    </small>
                  </span>
                  {lead.tags?.includes(NEEDS_YOU) ? <span className="wa-needs">Needs you</span> : null}
                  {lead.labels?.length ? (
                    <span className="wa-label-row">
                      {lead.labels.map((label) => (
                        <span key={label.name} className="wa-label" style={{ ['--label' as string]: labelColor(label.color) }}>
                          {label.name}
                        </span>
                      ))}
                    </span>
                  ) : null}
                  <span className="wa-chat-bottom">
                    <span className="wa-chat-preview">
                      {last?.direction === 'outbound' ? <Ticks state={last.state} /> : null}
                      {last?.kind === 'image' ? <Camera size={15} className="wa-preview-icon" /> : null}
                      {last?.kind === 'video' ? <Video size={15} className="wa-preview-icon" /> : null}
                      {last?.kind === 'audio' ? <Mic size={15} className="wa-preview-icon" /> : null}
                      {last?.kind === 'document' ? <FileText size={15} className="wa-preview-icon" /> : null}
                      <span>{previewText(last, lead.initialMessage)}</span>
                    </span>
                    {unread > 0 ? <span className="wa-badge">{unread > 99 ? '99+' : unread}</span> : null}
                  </span>
                </span>
              </button>
            );
          })}
          {filtered.length === 0 ? (
            <p className="wa-empty-list">
              {conversations.length === 0 ? 'No chats yet. Messages will appear here.' : 'No chats found.'}
            </p>
          ) : null}
        </div>
      </section>

      <section className="wa-thread" aria-label="Conversation">
        {selected ? (
          <>
            <header className="wa-thread-head">
              <button
                type="button"
                className="wa-icon-btn wa-back"
                onClick={() => (phone() ? window.history.back() : setMobilePane('list'))}
                aria-label="Back to chats"
              >
                <ArrowLeft size={20} />
              </button>
              <button type="button" className="wa-identity" onClick={() => setInfoOpen((open) => !open)}>
                <WaAvatar size={40} lead={selected} />
                <span className="wa-identity-copy">
                  <strong>{selected.name}</strong>
                  <small>
                    {phoneCountry(selected.phone) ? `${phoneCountry(selected.phone)?.flag} ${phoneCountry(selected.phone)?.name} · ` : ''}
                    {selected.phone || selected.email || selected.company}
                  </small>
                  {waMode === 'cloud' ? (
                    <small className={`wa-window${windowOpen ? ' open' : ''}`}>{windowLabel}</small>
                  ) : null}
                </span>
              </button>
              <div className="wa-head-actions">
                {waMode === 'cloud' && selected.phone ? (
                  <button
                    type="button"
                    className="wa-icon-btn"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent(CALL_START_EVENT, { detail: { leadId: selected.id, name: selected.name, phone: selected.phone } }),
                      )
                    }
                    aria-label="Call on WhatsApp"
                    title="Call on WhatsApp"
                  >
                    <Phone size={20} />
                  </button>
                ) : null}
                <span className="wa-hide-mobile">
                <ButtonLink
                  href={`/meet?leadId=${encodeURIComponent(selected.id)}`}
                  size="small"
                  variant="secondary"
                  iconOnly
                  title="Shotlin Meet"
                  aria-label="Shotlin Meet"
                  leadingIcon={RiVideoOnLine}
                />
                </span>
                {inPipeline ? (
                  <span className="wa-stage wa-hide-mobile">
                    <StatusPill status={selected.status} />
                  </span>
                ) : (
                  <button type="button" className="wa-pill-btn wa-hide-mobile" onClick={addToPipeline}>
                    Add to pipeline
                  </button>
                )}
                <LabelPicker leadId={selected.id} current={selected.labels ?? []} />
                <button
                  type="button"
                  className={`wa-icon-btn${infoOpen ? ' active' : ''}`}
                  onClick={() => setInfoOpen((open) => !open)}
                  aria-label="Contact info"
                  aria-pressed={infoOpen}
                >
                  <Info size={20} />
                </button>
              </div>
            </header>

            <div className="wa-messages" aria-live="polite">
              <div className="wa-messages-inner">
                {thread.map((message, index) => {
                  const previous = thread[index - 1];
                  const newDay = !previous || dayLabel(previous.sentAt) !== dayLabel(message.sentAt);
                  const tail = newDay || previous?.direction !== message.direction;
                  return (
                    <div key={message.id} className="wa-message-block">
                      {newDay ? (
                        <div className="wa-day">
                          <span>{dayLabel(message.sentAt)}</span>
                        </div>
                      ) : null}
                      <div className={`wa-row wa-${message.direction}${tail ? ' tail' : ''}`}>
                        <div className={`wa-bubble${message.media && !message.body ? ' media-only' : ''}`}>
                          <MessageAttachment message={message} />
                          {message.body && !/^\[(image|audio|video|document|sticker)\]$/.test(message.body) ? (
                            <p>{message.body}</p>
                          ) : null}
                          {!message.media && /^\[(image|audio|video|document|sticker)\]$/.test(message.body) ? (
                            <p className="wa-unavailable">
                              {message.kind === 'audio' ? 'Voice message' : message.kind === 'image' ? 'Photo' : message.kind === 'video' ? 'Video' : 'File'} was not saved.
                              {message.direction === 'inbound' ? ' Ask them to send it again.' : ''}
                            </p>
                          ) : null}
                          {!message.body && !message.media ? (
                            <p className="wa-unavailable">
                              {message.kind === 'text' ? 'Empty message' : `${message.kind} unavailable`}
                            </p>
                          ) : null}
                          <span className="wa-meta">
                            {formatDate(message.sentAt, 'h:mm a')}
                            {message.direction === 'outbound' ? <Ticks state={message.state} /> : null}
                            {message.state !== 'queued' ? (
                              <button type="button" className="wa-delete" onClick={() => setDeletingId(message.id)} aria-label="Delete message">
                                <Trash2 size={13} />
                              </button>
                            ) : null}
                          </span>
                          {deletingId === message.id ? (
                            <span className="wa-delete-ask" role="alertdialog" aria-label="Delete message">
                              <span>
                                Delete from your CRM only?
                                {message.direction === 'outbound' && message.state !== 'failed' ? ' The customer still has it on WhatsApp.' : ''}
                              </span>
                              <span className="wa-delete-actions">
                                <button type="button" className="danger" onClick={() => void deleteMessage(message.id)}>Delete</button>
                                <button type="button" onClick={() => setDeletingId(null)}>Cancel</button>
                              </span>
                            </span>
                          ) : null}
                          {message.state === 'failed' ? (
                            <span className="wa-failed" role="alert">
                              Not delivered{message.failureReason ? `: ${message.failureReason}` : '.'}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={threadEndRef} />
              </div>
            </div>

            {loadedDraft ? (
              <div className={`wa-draft-note${draftStale ? ' stale' : ''}`} role="status">
                <Sparkles size={14} aria-hidden="true" />
                <span>
                  {draftStale
                    ? 'A newer client message arrived. Regenerate this draft before sending.'
                    : 'AI draft loaded · review before sending.'}
                </span>
                <Link to={`/ai/contacts/${loadedDraft.leadId}`}>
                  {draftStale ? 'Regenerate' : 'View evidence'}
                </Link>
              </div>
            ) : null}

            {file ? (
              <div className="wa-attach-preview">
                {filePreview ? (
                  <img src={filePreview} alt="" />
                ) : (
                  <span className="wa-attach-icon">
                    <FileText size={28} />
                  </span>
                )}
                <span className="wa-attach-name">{file.name}</span>
                <button type="button" className="wa-icon-btn" onClick={() => setFile(null)} aria-label="Remove attachment">
                  <X size={20} />
                </button>
              </div>
            ) : null}

            {waMode === 'cloud' && !windowOpen ? (
              <div className="wa-window-closed">
                <p>
                  The 24-hour chat window is closed. Send an approved template first. When {selected.name.split(' ')[0] || 'the customer'} replies,
                  you can write freely again.
                </p>
                <WaTemplatePanel lead={selected} templates={waTemplates} />
              </div>
            ) : (
              <>
                {waMode === 'cloud' && showWaTemplates ? (
                  <div className="wa-window-closed">
                    <WaTemplatePanel lead={selected} templates={waTemplates} onSent={() => setShowWaTemplates(false)} />
                  </div>
                ) : null}
            <form className="wa-composer" onSubmit={handleSend}>
              <input
                ref={fileInputRef}
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/3gpp"
                onChange={handleFile}
                aria-label="Attach a photo or video"
              />
              <input
                ref={docInputRef}
                className="sr-only"
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,application/pdf,application/msword,application/vnd.ms-excel,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain"
                onChange={handleFile}
                aria-label="Attach a document"
              />
              <input
                ref={audioInputRef}
                className="sr-only"
                type="file"
                accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.amr,.wav,.flac"
                onChange={handleFile}
                aria-label="Attach an audio file"
              />
              <div className="wa-attach-wrap">
                <button
                  type="button"
                  className={`wa-icon-btn${attachOpen ? ' active' : ''}`}
                  onClick={() => setAttachOpen((open) => !open)}
                  aria-label="Attach a file"
                  aria-expanded={attachOpen}
                >
                  <Paperclip size={22} />
                </button>
                {attachOpen ? (
                  <div className="wa-attach-menu" role="menu">
                    <button type="button" role="menuitem" onClick={() => fileInputRef.current?.click()}>
                      <ImageIcon size={20} /> Photos and videos
                    </button>
                    <button type="button" role="menuitem" onClick={() => docInputRef.current?.click()}>
                      <FileText size={20} /> Document
                    </button>
                    <button type="button" role="menuitem" onClick={() => audioInputRef.current?.click()}>
                      <Music size={20} /> Audio file
                    </button>
                  </div>
                ) : null}
              </div>
              {waMode === 'cloud' ? (
                <button
                  type="button"
                  className={`wa-pill-btn wa-tpl-toggle${showWaTemplates ? ' active' : ''}`}
                  onClick={() => setShowWaTemplates((value) => !value)}
                  aria-label="WhatsApp template"
                  title="WhatsApp template"
                >
                  <FileText size={18} aria-hidden="true" />
                  <span className="wa-tpl-label">Template</span>
                </button>
              ) : null}
              {templates.length ? (
              <select
                className="wa-template"
                value={templateId}
                onChange={(event) => {
                  setTemplateId(event.target.value);
                  setLoadedDraft(null);
                  setReply('');
                }}
                aria-label="Message template"
              >
                <option value="">Quick replies</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
              ) : null}
              <label className="sr-only" htmlFor="reply-message">
                Type a message
              </label>
              <input
                id="reply-message"
                className="wa-input"
                value={selectedTemplate ? preview : reply}
                onChange={(event) => setReply(event.target.value)}
                placeholder="Type a message"
                readOnly={Boolean(selectedTemplate)}
                autoComplete="off"
              />
              {canSend || sending || waMode !== 'cloud' ? (
                <button
                  type="submit"
                  className={`wa-send${canSend ? ' ready' : ''}`}
                  disabled={!canSend}
                  aria-label="Send message"
                >
                  <SendHorizontal size={22} />
                </button>
              ) : (
                <VoiceNote leadId={selected.id} />
              )}
            </form>
              </>
            )}
          </>
        ) : (
          <div className="wa-welcome">
            <div className="wa-welcome-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="64" height="64" fill="currentColor">
                <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.200Zm4.500-6.100c-.2-.1-1.500-.7-1.700-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.6.1a6.700 6.700 0 0 1-3.300-2.900c-.2-.4.200-.4.700-1.300.1-.1 0-.3 0-.4l-.8-1.800c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.300 3 3 0 0 0-.9 2.200 5.300 5.300 0 0 0 1.100 2.800 12 12 0 0 0 4.600 4c1.700.7 2.400.8 3.300.7a2.800 2.800 0 0 0 1.800-1.300 2.300 2.300 0 0 0 .2-1.300c-.1-.1-.3-.2-.6-.3Z" />
              </svg>
            </div>
            <h2>Shotlin CRM for WhatsApp</h2>
            <p>Send and receive messages with your linked WhatsApp, right here in your CRM.</p>
            <small>
              <Lock size={12} aria-hidden="true" /> Your chats stay on your own server
            </small>
          </div>
        )}
      </section>

      {selected && infoOpen ? (
        <aside className="wa-info" aria-label="Contact info">
          <header className="wa-info-head">
            <button type="button" className="wa-icon-btn" onClick={() => setInfoOpen(false)} aria-label="Close contact info">
              <X size={20} />
            </button>
            <h2>Contact info</h2>
          </header>
          <div className="wa-info-body">
            <div className="wa-info-card wa-info-identity">
              <WaAvatar size={150} lead={selected} />
              <h3>{selected.name}</h3>
              <p>{selected.phone}</p>
            </div>
            <div className="wa-info-card">
              <dl>
                <div>
                  <dt>Phone</dt>
                  <dd>{selected.phone || '—'}</dd>
                </div>
                {selected.email ? (
                  <div>
                    <dt>Email</dt>
                    <dd>{selected.email}</dd>
                  </div>
                ) : null}
                {inPipeline ? (
                  <>
                    <div>
                      <dt>Stage</dt>
                      <dd>
                        <StatusPill status={selected.status} />
                      </dd>
                    </div>
                    <div>
                      <dt>Estimated value</dt>
                      <dd>{formatMoney(selected.valueMinor, selected.currency)}</dd>
                    </div>
                    <div>
                      <dt>Next follow-up</dt>
                      <dd>{selected.followUpAt ? formatFollowUp(selected.followUpAt) : 'Not scheduled'}</dd>
                    </div>
                  </>
                ) : null}
              </dl>
            </div>
            <div className="wa-info-card wa-info-actions">
              {inPipeline ? (
                <>
                  <Link to={`/leads/${selected.id}`} className="wa-action">
                    Open lead
                  </Link>
                  <Link to="/proposals" className="wa-action">
                    Proposals
                  </Link>
                </>
              ) : (
                <button type="button" className="wa-action" onClick={addToPipeline}>
                  Add to pipeline
                </button>
              )}
            </div>
            <p className="wa-info-note">
              Messages are sent through your linked WhatsApp device. The phone can unlink this session at any
              time.
            </p>
          </div>
        </aside>
      ) : null}
    </div>
  );
}

function MessageAttachment({ message }: { message: Message }) {
  if (!message.media) return null;
  if (message.kind === 'image') {
    return (
      <a href={message.media.url} target="_blank" rel="noreferrer" className="wa-media-link">
        <img className="wa-media" src={message.media.url} alt={message.body || 'Image attachment'} loading="lazy" />
      </a>
    );
  }
  if (message.kind === 'video') {
    return <video className="wa-media" src={message.media.url} controls preload="metadata" />;
  }
  if (message.kind === 'audio') {
    return <audio className="wa-audio" src={message.media.url} controls preload="metadata" />;
  }
  return (
    <a className="wa-document" href={message.media.url} target="_blank" rel="noreferrer">
      <FileText size={28} />
      <span>{message.media.filename ?? 'Document'}</span>
    </a>
  );
}
