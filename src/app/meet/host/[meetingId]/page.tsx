import { redirect } from 'next/navigation';
import { HostMeet } from '@/features/meetings/HostMeet';
import { auth } from '@/server/auth/config';

export const metadata = { title: 'Shotlin Meet host room' };

export default async function Page({ params }: { params: Promise<{ meetingId: string }> }) {
  if (!(await auth())?.user) redirect('/login');
  const { meetingId } = await params;
  return <HostMeet meetingId={meetingId} />;
}
