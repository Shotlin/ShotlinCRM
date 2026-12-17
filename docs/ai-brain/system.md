# System plan

```
Instagram comment/DM (Zernio) ─> WhatsApp link
WhatsApp Cloud API ─> CRM webhook ─> queue ─> Agent worker ─> reply / alert / meeting
                                              │
                        business.md + rules.md + price list + this lead's history
```

- **Brain:** Claude through the API with an API key (Claude Agent SDK). Not a personal Claude Code/Codex login: that is not meant for serving customers.
- **No shell, no files.** Customer text is untrusted. A CLI with a terminal on a shared server is a real risk. The agent gets only these tools: send_reply, send_demo, set_lead_group, book_meeting, alert_admin, hand_over.
- **Knowledge:** the business facts are small, so give the whole file to the model each time. A search database (RAG) is not needed yet. Add it when there are many documents or proposals.
- **Human control:** pause button per chat. If an admin replies, the agent stays quiet in that chat.
- **Turn off Meta's own AI bot** before ours goes live, or both will reply.

## Build order
1. Fill the CONFIRM lines. (Sayan / Souvik)
2. Lead group labels in the CRM, "Premium" filter first in the inbox.
3. Agent in **suggest mode**: it writes, a human presses send.
4. After one good week: auto-reply for new and interested leads only.
5. Meeting booking and admin alerts.
6. Instagram DMs and comments in the same brain.
