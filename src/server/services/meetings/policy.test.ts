import { describe, expect, it } from 'vitest';
import { guestAccess, recordingObjectKey } from './policy';

describe('meeting admission', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const meeting = { state: 'open', inviteRevokedAt: null, inviteExpiresAt: new Date('2026-11-21T12:00:00Z') };
  const guest = { state: 'waiting', expiresAt: new Date('2026-11-20T12:15:00Z') };

  it('requires both approval and an active recording to issue a media token', () => {
    expect(guestAccess(meeting, guest, true, now)).toBe('waiting');
    expect(guestAccess(meeting, { ...guest, state: 'admitted' }, false, now)).toBe('waiting');
    expect(guestAccess(meeting, { ...guest, state: 'admitted' }, true, now)).toBe('issue');
  });

  it('closes admission when the host ends the meeting, revokes the invite, or it expires', () => {
    const admitted = { ...guest, state: 'admitted' };
    expect(guestAccess({ ...meeting, state: 'ending' }, admitted, true, now)).toBe('closed');
    expect(guestAccess({ ...meeting, inviteRevokedAt: now }, admitted, true, now)).toBe('closed');
    expect(guestAccess({ ...meeting, inviteExpiresAt: now }, admitted, true, now)).toBe('closed');
    expect(guestAccess(meeting, { ...admitted, expiresAt: now }, true, now)).toBe('closed');
  });

  it('never issues another token for denied or already redeemed guests', () => {
    expect(guestAccess(meeting, { ...guest, state: 'denied' }, true, now)).toBe('denied');
    expect(guestAccess(meeting, { ...guest, state: 'redeemed' }, true, now)).toBe('closed');
  });
});

describe('recording keys', () => {
  it('accepts only the matching room’s composite MP4', () => {
    expect(recordingObjectKey('room_1', 'room_1_20261120.mp4')).toBe('recordings/room_1_20261120.mp4');
    expect(recordingObjectKey('room_1', 'room_2_20261120.mp4')).toBeNull();
    expect(recordingObjectKey('room_1', '../room_1_20261120.mp4')).toBeNull();
    expect(recordingObjectKey('room_1', 'room_1_20261120.mp3')).toBeNull();
  });
});
