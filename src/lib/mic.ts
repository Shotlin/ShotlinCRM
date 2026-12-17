// Plain-words help for the ways a microphone can fail in the browser.
export function isMicError(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name ?? '';
  return ['NotAllowedError', 'SecurityError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError'].includes(name);
}

export function micErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'The microphone is blocked for this site. Click the lock icon next to the address bar, set Microphone to Allow, then reload the page.';
  }
  if (name === 'NotFoundError') return 'No microphone was found on this device.';
  if (name === 'NotReadableError') return 'Another app is using the microphone. Close it and try again.';
  return 'Could not use the microphone.';
}
