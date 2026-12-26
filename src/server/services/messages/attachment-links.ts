// Storage links expire independently and bypass the CRM signature controls.
export function containsStorageLink(text: string) {
  return /(?:^|[^a-z0-9-])(?:[\w-]+\.)*(?:r2\.cloudflarestorage\.com|r2\.dev|s3(?:[.-][\w-]+)*\.amazonaws\.com)(?:[/:?#]|$)|[?&]X-Amz-(?:Signature|Credential|Algorithm)=/i.test(text);
}

export function validAgreementLink(text: string) {
  const urls = text.match(/https?:\/\/[^\s]+/gi) ?? [];
  return urls.length === 1 && /^https:\/\/crm\.shotlin\.in\/s\/[\w-]{40,60}$/.test(urls[0]);
}
