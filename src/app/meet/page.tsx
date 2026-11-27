import { redirect } from 'next/navigation';
import { MeetingList } from '@/features/meetings/MeetingList';
import { CrmBootstrap } from '@/components/layout/CrmBootstrap';
import { AppShell } from '@/components/layout/AppShell';
import { auth } from '@/server/auth/config';

export default async function Page({ searchParams }: { searchParams: Promise<{ leadId?: string | string[] }> }) {
  const session = await auth();
  if (!session?.user) redirect('/login');
  const { leadId } = await searchParams;
  return (
    <CrmBootstrap>
      <AppShell user={{ name: session.user.name ?? 'Owner', email: session.user.email ?? '' }} canReset={process.env.NODE_ENV !== 'production'}>
        <MeetingList leadId={typeof leadId === 'string' && leadId.length <= 200 ? leadId : undefined} />
      </AppShell>
    </CrmBootstrap>
  );
}
