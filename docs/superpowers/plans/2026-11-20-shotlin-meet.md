# Shotlin Meet Implementation Plan

> Execute in the current workspace following the approved MVP discussion.

**Goal:** Create client meetings from the WhatsApp Inbox and make a private recording available after the call.

**Architecture:** The CRM stores rooms, invite passwords, guest admission and recording metadata. RealtimeKit provides browser media and exports to Shotlin's private R2 bucket. The existing outbound worker delivers explicitly sent invites.

**Tech Stack:** Next.js, TypeScript, PostgreSQL, Drizzle, BullMQ, RealtimeKit React and R2.

- [x] Add meeting and waiting room tables. Require owner access for host actions and rate-limit password verification.
- [x] Integrate provider room creation, short-lived participant tokens, recording readiness and signed webhooks. Verify the configured R2 object before publishing a recording playback link.
- [x] Add Inbox entry, host lobby, password-only guest page and embedded call UI. Restrict media permissions to meeting pages.
- [x] Verify the admission and recording transitions with tests, then run lint, typecheck, tests and build. Document the Cloudflare setup and live pilot.
