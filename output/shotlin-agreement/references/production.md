# Production

Use the skill folder as the starting point. The renderer uses Node.js, Playwright or playwright-core, and Chromium. It reads local assets without fetching external fonts. In a temporary work directory with package access, install Playwright with npm and run `npx playwright install chromium` if needed. Use `CHROME_CHANNEL=chrome` with a local Chrome installation. Run the script by absolute path from the working directory if dependencies are installed there.

```sh
node scripts/render.cjs assets/brief.json example
```

The second argument is an output prefix in an existing writable directory. Outputs are .pdf, .html and .fields.json. For authorised signing, the optional third argument is a transparent PNG path. Set signedOn to the actual signature date. The HTML contains embedded images, including any applied signature. Treat it as private.

With Node alone, use `HTML_ONLY=1 node scripts/render.cjs assets/brief.json example`. Print the standalone HTML as PDF with CSS page size, backgrounds on, scale 100%, margins none, browser headers off. Check pagination manually and remeasure fields. Without Node, reproduce the design using the host's document tools. Prefer the packaged fonts when supported. Report substitutions.

## Design

Use portrait A4, approximately 40 pt side margins, the original lightning wordmark on the left and document reference on the right. Repeat confidentiality and page count. Use the warm paper grid on the cover, ink price band, soft white pages, restrained orange rules and compact tables. No green theme. Bricolage Grotesque headings, Geist body around 10.6 pt, Instrument Serif italic for the agreement subtitle. Match the exact colours and spacing in assets/print.css. Use short headings, plain English and specific outcomes.

Use as many pages as the project needs. Each modules entry is a triple of title, deliverables and acceptance test. Every three modules start another page. extraPages accepts objects with label, title and sections, each section a pair of heading and text. Use these for detailed records, rights or integrations. If a page overflows, split the affected content in a working copy, preserving all agreed terms. Never deliver a stale PDF from an earlier run. Inspect actual output at phone width and print size, including the last signature box. Check the exported text for stale names, placeholders, mixed versions, wrong prices and incorrect renewal dates.
