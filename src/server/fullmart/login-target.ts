export function fullmartLoginTarget(client: unknown, estimate: unknown) {
  return typeof client === 'string' && /^[a-z0-9_-]{1,100}$/i.test(client) &&
    typeof estimate === 'string' && /^FM-[A-F0-9]{12}$/.test(estimate)
    ? `/clients/${client}?fullmart=${estimate}`
    : '/';
}
