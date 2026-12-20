import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { readPayToken, upiLink } from '@/server/payments/link';
import { inr } from '@/server/proposals/pricing';
import '../pay.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Pay Shotlin', robots: { index: false, follow: false } };

// The page behind the "Pay now" button: each amount opens the customer's UPI app with it filled in.
export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const request = readPayToken((await params).token);
  const upi = process.env.PAYMENT_UPI_ID;
  if (!request || !upi) notFound();
  const options = request.o.length ? request.o : [{ l: 'Pay Shotlin', a: 0 }];
  const cards = await Promise.all(options.map(async (option) => {
    const link = upiLink(upi, option.a || undefined);
    return { ...option, link, qr: await QRCode.toDataURL(link, { margin: 1, width: 440 }) };
  }));
  return (
    <main className="pay">
      <div className="pay-in">
        <img src="/signing/shotlin.png" alt="Shotlin" className="pay-logo" />
        <h1>{request.n ? `${request.n}, complete your payment` : 'Complete your payment'}</h1>
        {cards.map((card) => (
          <section key={card.l} className="pay-card">
            <p className="pay-label">{card.l}</p>
            {card.a ? <p className="pay-amount">{inr(card.a)}</p> : <p className="pay-small">Enter the amount in your UPI app</p>}
            <a href={card.link} className="pay-button">Pay with UPI app</a>
            <img src={card.qr} alt={`UPI QR code for ${card.l}`} width={220} height={220} />
            <p className="pay-small">Or scan from another phone · UPI: <bdi>{upi}</bdi></p>
          </section>
        ))}
        <p className="pay-small">After paying, send the screenshot on WhatsApp. GST is included where an amount is shown.</p>
      </div>
    </main>
  );
}
