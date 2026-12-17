import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { DirectionProvider } from '@/components/foundations/direction/direction';
import { PwaRegister } from '@/components/layout/PwaRegister';
import '../styles.css';
import '../styles-settings.css';
import '../styles-meta.css';
import '../styles-ai.css';
import '../styles-inbox.css';
import '../styles-gst.css';
import '../styles-storage.css';
import '../styles-books.css';
import '../styles-share.css';
import '../styles/globals.css';

// Fills the whole phone screen, including the notch area, so the bottom bar can sit above the home bar.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#111b21',
};

export const metadata: Metadata = {
  title: 'Shotlin CRM',
  description: 'A focused CRM for WhatsApp and Meta enquiries.',
  applicationName: 'Shotlin CRM',
  appleWebApp: { capable: true, title: 'Shotlin CRM', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon.svg', apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" dir="ltr">
      <body>
        <DirectionProvider locale="en-IN">{children}</DirectionProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
