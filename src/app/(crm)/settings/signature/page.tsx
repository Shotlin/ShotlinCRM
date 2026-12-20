'use client';

import { PageHeader } from '@/components/layout/PageHeader';
import { CompanySignatureSettings } from '@/features/deals/CompanySignatureSettings';

export default function SignatureSettingsPage() {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Settings / Company signature"
        title="Company signature"
        description="Shotlin signs first. The signature or seal saved here goes on every agreement and proposal the moment it is made, so the client always receives a copy Shotlin has already signed."
      />
      <CompanySignatureSettings />
    </div>
  );
}
