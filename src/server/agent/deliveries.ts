// Only combine paragraphs that belong to the same customer turn. Keep URLs
// and proposal text intact and retain stable send keys for retries.
export function deliveries(reply: string, extra?: string, showcase?: string, proposal?: string) {
  const parts: { body: string; suffix: string }[] = [];
  for (const [body, suffix] of [[reply, ''], [extra, ':2'], [proposal, ':proposal']] as const) {
    if (!body) continue;
    const last = parts.at(-1);
    if (last && last.body.length + 2 + body.length <= 3900) last.body += '\n\n' + body;
    else parts.push({ body, suffix });
  }
  if (showcase && !parts.some((part) => part.body.includes('dealkr.com/home'))) {
    if (parts[0] && parts[0].body.length + 2 + showcase.length <= 3900) {
      parts[0].body = showcase + '\n\n' + parts[0].body;
    } else parts.unshift({ body: showcase, suffix: ':showcase' });
  }
  return parts;
}
