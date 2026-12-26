'use client';

import {
  CalendarDays,
  ChartNoAxesCombined,
  FileSignature,
  FileText,
  FolderKanban,
  HardDrive,
  Landmark,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  PenLine,
  ReceiptText,
  Settings2,
  Sparkles,
  SquareKanban,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { RiCoinsLine, RiFilter3Line } from '@remixicon/react';
import { signOut } from 'next-auth/react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link, NavLink, usePathname } from '../../lib/router';
import { useBackClose } from '../../lib/useBackClose';
import { Avatar } from '../ui/Avatar';
import { StorageBanner } from './StorageBanner';
import { useToast } from '../ui/Toast';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/ai', label: 'AI assistant', icon: Sparkles },
  { to: '/pipeline', label: 'Pipeline', icon: SquareKanban },
  { to: '/inbox', label: 'Inbox', icon: MessageSquareText },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/proposals', label: 'Proposals', icon: FileText },
  { to: '/agreements', label: 'Agreements', icon: FileSignature },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/invoices', label: 'Invoices', icon: ReceiptText },
  { to: '/finance', label: 'Finance', icon: ChartNoAxesCombined },
  { to: '/gst', label: 'GST returns', icon: Landmark },
  { to: '/expenses', label: 'Expenses', icon: Wallet },
  { to: '/sales-control', label: 'Sales control', icon: RiFilter3Line },
  { to: '/costing', label: 'Costing', icon: RiCoinsLine },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
];

// The four a phone keeps in the bottom bar; the rest live behind "More".
const PHONE_TABS = new Set(['/', '/inbox', '/pipeline', '/clients']);

const SETTINGS_ITEMS = [
  { to: '/settings/integrations', label: 'Integrations', icon: Settings2 },
  { to: '/settings/storage', label: 'Storage', icon: HardDrive },
  { to: '/settings/signature', label: 'Company signature', icon: PenLine },
  { to: '/settings/ai', label: 'AI settings', icon: Sparkles },
  { to: '/settings/templates', label: 'Message templates', icon: MessageSquareText },
];

export function AppShell({
  children,
  user,
  canReset,
}: {
  children: ReactNode;
  user: { name: string; email: string };
  canReset: boolean;
}) {
  const { notify } = useToast();
  const [resetting, setResetting] = useState(false);
  // The inbox is a full-screen chat app, so the shell shrinks to a slim icon rail.
  const pathname = usePathname();
  const chatMode = pathname.startsWith('/inbox');
  const [moreOpen, setMoreOpen] = useState(false);
  useBackClose(moreOpen, () => setMoreOpen(false));
  const closeMore = () => window.history.back();
  const inMore = !NAV_ITEMS.some((item) => PHONE_TABS.has(item.to) && (item.end ? pathname === item.to : pathname.startsWith(item.to)));

  const resetData = async () => {
    if (!window.confirm('Replace all workspace records with the demo data? This cannot be undone.')) {
      return;
    }
    setResetting(true);
    try {
      const response = await fetch('/api/crm/reset', { method: 'POST' });
      if (!response.ok) throw new Error('Reset failed');
      window.location.reload();
    } catch {
      notify('Could not reset the workspace');
      setResetting(false);
    }
  };

  return (
    <div className={`app-shell${chatMode ? ' app-shell--chat' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">S</span>
          <div className="brand-copy">
            <span className="brand-name">Shotlin CRM</span>
            <span className="brand-caption">Client operations</span>
          </div>
        </div>

        <nav className="side-nav" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `side-link${isActive ? ' active' : ''}${PHONE_TABS.has(to) ? '' : ' side-extra'}`}
              title={label}
              aria-label={label}
            >
              <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
          <button type="button" className={`side-link side-more${inMore || moreOpen ? ' active' : ''}`} aria-expanded={moreOpen} onClick={() => (moreOpen ? closeMore() : setMoreOpen(true))}>
            <Menu size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>

        <div className="side-footer">
          <p className="demo-note">
            <span className="demo-dot" aria-hidden="true" />
            Private workspace
          </p>
          <details className="profile-menu" key={pathname}>
            <summary className="profile-summary">
              <Avatar name={user.name} size="sm" />
              <span className="profile-copy">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </span>
              <span className="profile-chevron" aria-hidden="true">⌄</span>
            </summary>
            <div className="profile-popover">
              {SETTINGS_ITEMS.map(({ to, label, icon: Icon }) => (
                <Link key={to} to={to} className="profile-action">
                  <Icon size={14} /> {label}
                </Link>
              ))}
              {canReset ? (
                <button type="button" className="profile-action" disabled={resetting} onClick={resetData}>
                  {resetting ? 'Resetting…' : 'Reset demo workspace'}
                </button>
              ) : null}
              <button type="button" className="profile-action" onClick={() => signOut({ callbackUrl: '/login' })}>
                Sign out
              </button>
            </div>
          </details>
        </div>
      </aside>

      {moreOpen ? (
        <div className="more-layer">
          <button type="button" className="more-shade" aria-label="Close menu" onClick={closeMore} />
          <section className="more-sheet" role="dialog" aria-label="All pages">
            <header>
              <Avatar name={user.name} size="sm" />
              <span>
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </span>
              <button type="button" aria-label="Close menu" onClick={closeMore}>
                <X size={20} />
              </button>
            </header>
            {[
              { title: 'Pages', items: NAV_ITEMS.filter((item) => !PHONE_TABS.has(item.to)) },
              { title: 'Settings', items: SETTINGS_ITEMS },
            ].map((group) => (
              <div key={group.title}>
                <h2>{group.title}</h2>
                <div className="more-grid">
                  {group.items.map(({ to, label, icon: Icon }) => (
                    // replace: the page takes the menu's place in history, so back goes to the page before.
                    <Link key={to} to={to} replace className={pathname.startsWith(to) ? 'active' : undefined} onClick={() => setMoreOpen(false)}>
                      <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                      {label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <button type="button" className="more-signout" onClick={() => signOut({ callbackUrl: '/login' })}>
              Sign out
            </button>
          </section>
        </div>
      ) : null}

      <main className="main-canvas">
        {chatMode ? null : <StorageBanner />}
        {children}
      </main>
    </div>
  );
}
