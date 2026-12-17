// Prints the follow-ups that are due right now. Sends nothing.
process.env.AGENT_FOLLOWUPS = 'preview';

(async () => {
  const { followUpSilent } = await import('../src/server/agent/followup');
  await followUpSilent();
  process.exit(0);
})();
