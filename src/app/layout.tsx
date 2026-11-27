import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DirectionProvider } from '@/components/foundations/direction/direction';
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

export const metadata: Metadata = {
  title: 'Shotlin CRM',
  description: 'A focused CRM for WhatsApp and Meta enquiries.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" dir="ltr">
      <body><DirectionProvider locale="en-IN">{children}</DirectionProvider></body>
    </html>
  );
}
