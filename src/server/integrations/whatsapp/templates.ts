// Message templates approved by Meta. They are the only way to start a chat or to write after the 24-hour window.
const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;

export type MetaTemplate = {
  name: string;
  language: string;
  category: string;
  body: string;
  variableCount: number;
  // False when the template needs a header file or a button value the CRM cannot fill in yet.
  supported: boolean;
  note?: string;
};

type Component = {
  type?: string;
  format?: string;
  text?: string;
  buttons?: { type?: string; url?: string }[];
};

export function countVariables(text: string): number {
  const numbers = [...text.matchAll(/\{\{(\d+)\}\}/g)].map((match) => Number(match[1]));
  return numbers.length ? Math.max(...numbers) : 0;
}

export function renderTemplateText(body: string, variables: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_match, index: string) => variables[Number(index) - 1] ?? '');
}

export function describeTemplate(raw: { name: string; language: string; category?: string; components?: Component[] }): MetaTemplate {
  const body = raw.components?.find((component) => component.type === 'BODY')?.text ?? '';
  const header = raw.components?.find((component) => component.type === 'HEADER');
  const buttons = raw.components?.find((component) => component.type === 'BUTTONS')?.buttons ?? [];
  let note: string | undefined;
  if (header && header.format && header.format !== 'TEXT') note = `Has a ${header.format.toLowerCase()} header that the CRM cannot attach yet.`;
  else if (header?.text && /\{\{/.test(header.text)) note = 'Its header has a variable the CRM cannot fill in yet.';
  else if (buttons.some((button) => button.url && /\{\{/.test(button.url))) note = 'A button needs a link value the CRM cannot fill in yet.';
  return {
    name: raw.name,
    language: raw.language,
    category: raw.category ?? '',
    body,
    variableCount: countVariables(body),
    supported: !note,
    note,
  };
}

let cache: { at: number; templates: MetaTemplate[] } | null = null;

export async function listMetaTemplates(): Promise<MetaTemplate[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.templates;
  const token = process.env.WHATSAPP_CLOUD_TOKEN;
  const account = process.env.WHATSAPP_WABA_ID;
  if (!token || !account) return [];
  const out: MetaTemplate[] = [];
  let url: string | null = `${graph()}/${account}/message_templates?fields=name,status,language,category,components&limit=100`;
  for (let page = 0; url && page < 5; page += 1) {
    const response: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) break;
    const payload = (await response.json()) as {
      data?: { name: string; status: string; language: string; category?: string; components?: Component[] }[];
      paging?: { next?: string };
    };
    for (const raw of payload.data ?? []) if (raw.status === 'APPROVED') out.push(describeTemplate(raw));
    url = payload.paging?.next ?? null;
  }
  cache = { at: Date.now(), templates: out };
  return out;
}
