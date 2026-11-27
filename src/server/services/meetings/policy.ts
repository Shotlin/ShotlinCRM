type Invite = {
  state: string;
  inviteRevokedAt: Date | null;
  inviteExpiresAt: Date;
};

export function inviteOpen(invite: Invite, now = new Date()) {
  return invite.state === 'open' && !invite.inviteRevokedAt && invite.inviteExpiresAt > now;
}

export function guestAccess(
  invite: Invite,
  guest: { state: string; expiresAt: Date },
  recording: boolean,
  now = new Date(),
) {
  if (!inviteOpen(invite, now) || guest.expiresAt <= now || guest.state === 'redeemed') return 'closed';
  if (guest.state === 'denied') return 'denied';
  return guest.state === 'admitted' && recording ? 'issue' : 'waiting';
}

export function recordingObjectKey(prefix: string, filename: string) {
  if (!/^[a-zA-Z0-9_]+$/.test(prefix) || !filename.startsWith(`${prefix}_`)
    || !/^[a-zA-Z0-9_-]+\.mp4$/i.test(filename)) return null;
  return `recordings/${filename}`;
}
