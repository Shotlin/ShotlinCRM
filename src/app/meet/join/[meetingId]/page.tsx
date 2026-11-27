import { GuestMeet } from '@/features/meetings/GuestMeet';

export const metadata = { title: 'Join Shotlin Meet' };

export default async function Page({ params }: { params: Promise<{ meetingId: string }> }) {
  const { meetingId } = await params;
  return <GuestMeet meetingId={meetingId} />;
}
