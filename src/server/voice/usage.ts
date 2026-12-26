// Public pay-as-you-go estimates, before taxes. Sarvam 105B introductory
// pricing through 2026. See docs/ai-brain/voice-cost.md for scope and units.
export type TokenUsage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
};

const round = (v: number) => Math.round(v * 10000) / 10000;

export class VoiceUsage {
  sttSamples = 0;
  ttsCharacters = 0;
  reusedCharacters = 0;
  cacheHits = 0;
  cacheMisses = 0;
  cacheBypasses = 0;
  cacheErrors = 0;
  cacheFills = 0;
  diskHits = 0;
  skippedSilenceSamples = 0;
  avoidedPhrases = 0;
  blockedAddressRequests = 0;
  ttsRequests = 0;
  chatRequests = 0;
  usageReports = 0;
  promptTokens = 0;
  cachedTokens = 0;
  completionTokens = 0;
  claudeRequests = 0;

  tokens(usage: TokenUsage) {
    if (usage.prompt_tokens == null || usage.completion_tokens == null) return;
    this.usageReports++;
    this.promptTokens += usage.prompt_tokens;
    this.cachedTokens += Math.min(usage.prompt_tokens, usage.prompt_tokens_details?.cached_tokens ?? 0);
    this.completionTokens += usage.completion_tokens;
  }

  estimate(seconds: number, route: 'india-outbound' | 'inbound' | 'other') {
    const ttsModel = process.env.CALL_TTS_MODEL ?? 'bulbul:v3';
    const chatModel = process.env.CALL_SARVAM_MODEL || 'sarvam-105b-conversations';
    const ttsRate = ttsModel === 'bulbul:v3' ? 3 : ttsModel === 'bulbul:v4-flash' ? 2 : null;
    const speech = Math.ceil(this.sttSamples / 16_000) * 0.49 / 60;
    const synthesis = ttsRate === null ? null : this.ttsCharacters * ttsRate / 1000;
    const chat = !this.chatRequests ? 0 : !['sarvam-105b', 'sarvam-105b-conversations'].includes(chatModel) ||
      this.chatRequests !== this.usageReports || Date.now() >= Date.parse('2027-01-01T00:00:00Z') ? null :
      ((this.promptTokens - this.cachedTokens) * 10 + this.cachedTokens * 0.25 + this.completionTokens * 25) / 1_000_000;
    const line = route === 'other' ? null : route === 'india-outbound' ? Math.ceil(seconds / 6) * 0.03885 : 0;
    const total = line === null || synthesis === null || chat === null || this.claudeRequests ? null : speech + synthesis + chat + line;
    return {
      seconds, ...this, ttsModel, chatModel, route,
      sttInr: round(speech), ttsInr: synthesis === null ? null : round(synthesis),
      audioSavingsInr: ttsRate === null ? null : round(this.reusedCharacters * ttsRate / 1000),
      llmInr: chat === null ? null : round(chat), whatsappInr: line === null ? null : round(line),
      estimatedInr: total === null ? null : round(total),
      estimatedInrPerMinute: total !== null && seconds > 0 ? round(total * 60 / seconds) : null,
    };
  }
}
