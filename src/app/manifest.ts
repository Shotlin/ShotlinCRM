import type { MetadataRoute } from 'next';

// Makes the CRM installable: "Add to Home screen" gives it an icon, a full-screen window, and no browser bar.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Shotlin CRM',
    short_name: 'Shotlin',
    description: 'Shotlin CRM: WhatsApp chats, calls, leads, proposals and invoices in one app.',
    start_url: '/inbox?source=app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#111b21',
    theme_color: '#111b21',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Inbox', short_name: 'Inbox', url: '/inbox', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Overview and calls', short_name: 'Overview', url: '/', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Pipeline', short_name: 'Pipeline', url: '/pipeline', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
