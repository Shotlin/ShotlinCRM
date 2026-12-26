# Shotlin WhatsApp voice cost

## V4 Flash and persistent audio, 20 December 2026

The previous measured V3 test used 2,677 synthesized characters in 237.62 service seconds. TTS alone was ₹8.03 of ₹11.61, or 69%. With identical text, V4 Flash at ₹2 per thousand characters saves ₹2.68, bringing the same workload to roughly ₹2.26 per minute before other savings. The previous zero reuse count did not distinguish a cold cache from dynamic speech.

A connected Indian outbound minute with 60 seconds of submitted audio starts at ₹0.8785 for the line and recognizer. At ₹0.02 per minute for chat, reaching ₹1 leaves room for about 50 newly synthesized characters. If only 30 seconds of audio are submitted, this increases to 173 characters. Recheck with the actual Meta and Sarvam invoices. Short calls have more rounding overhead.

Use CALL_TTS_MODEL=bulbul:v4-flash with CALL_VOICE=sunny_enhi_customer, CALL_PACE=1.06 and CALL_TTS_TEMPERATURE=0.6. CALL_TRIM_SILENCE=on skips zero frames only after the VAD tail while local listening continues. skippedSilenceSamples / 16000 gives the omitted seconds. The first nonzero frame is forwarded immediately. Time to first audio includes the end-of-speech wait.

With CALL_AUDIO_CACHE_DIR pointing to a private directory outside the release, run node --import tsx scripts/warm-voice.ts as the voice service account with its exact environment after a model, voice, pace or FAQ change. Warming 89 clips initially used 4,807 characters (₹9.614) and 26 MiB. A second process hit all 89 files with zero new TTS requests. Amortize initial and refresh charges over connected minutes. Other testing, including sample synthesis and synthetic recognition probes, is separate.

## Historical V3 estimate, 20 December 2026

For a connected India outbound call, budget around ₹2.40 per minute before GST at 100 synthesized characters per answer and 4.84 answers per minute. The same mix on inbound WhatsApp costs about ₹2.01. A first call with long explanations can cost more. These are usage estimates, not provider invoices.

The reference quality test lasted 223 seconds with 18 answers and 11,170 incoming frames. It had no saved transcript or usage counters. Its actual text and token bill cannot be reconstructed. We use 20 ms per frame for this estimate, or 223.4 seconds of submitted audio. The service now measures submitted samples directly.

| Item | Calculation for the reference duration | INR |
|---|---|---:|
| Saaras realtime | 224 seconds × ₹0.49 / 60 | 1.83 |
| Bulbul v3 | 1,800 assumed characters × ₹3 / 1,000 | 5.40 |
| Sarvam 105B | Six times the three-turn synthetic token sample below | 0.24 |
| India outbound | 38 six-second pulses × ₹0.03885 | 1.48 |
| Total based on unrounded values | 223 connected seconds | 8.94 |

A server probe of three synthetic chat turns reported 9,281 input tokens, including 6,048 cached, and 228 output tokens. With introductory list rates, that costs about ₹0.03955. Actual CRM history, tools, cache availability and turn lengths vary. Direct answers often skip chat entirely.

| Synthesized text per reply before reuse | Outbound, no reuse | Outbound, 40% characters reused | Inbound, no reuse |
|---|---:|---:|---:|
| 80 characters | ₹2.12/min | ₹1.65/min | ₹1.72/min |
| 100 characters | ₹2.41/min | ₹1.83/min | ₹2.01/min |
| 150 characters | ₹3.13/min | ₹2.26/min | ₹2.74/min |

40% reuse is a scenario, not a measured fleet hit rate. At the middle assumption, saving 40% of billed speech characters saves around ₹581 per 1,000 minutes. A sample of 18 longer Hindi FAQ answers contained 2,377 spoken characters. At this call duration and the same chat assumption that would be about ₹2.87/min outbound before reuse.

## How to audit new calls

The crm-voice log emits one `[voice] usage` entry at the end of a connected call with incoming media. It contains aggregate counters, no spoken text. Sum estimatedInr and divide by total connected seconds / 60. Calculate reuse as reusedCharacters divided by the sum of reusedCharacters and ttsCharacters. Chat cache savings count only tokens the provider reports as cached. Monitor the share of unpriced calls separately.

The current calculator covers Sarvam speech, supported chat models and Indian WhatsApp outbound at the first INR volume tier. Inbound WhatsApp line cost is zero. Other routes, incomplete token reports, Claude fallback or expired chat prices can leave totals null. Check the account invoices for actual charges, retries, partial requests, provider credits or discounts. The estimate excludes taxes, message fees, summaries, recordings, hosting and other overhead. STT uses submitted audio including silent frames. TTS uses submitted Unicode code points, including synthesis started before interruption. Connection and billing clocks may differ.

The 24 MiB in-memory cache holds only complete clips matching public FAQ phrases and fixed opening lines. The key includes the spoken text and synthesis settings. A new process can reuse the disk layer, including across release switches. Only approved phrases are eligible. Monitor disk size and remove obsolete voice configurations during maintenance. cacheHits includes diskHits. cacheMisses counts eligible phrases without a clip, cacheBypasses counts unapproved or disabled requests, cacheErrors flags damaged clips or I/O failures. avoidedPhrases counts queued phrases cancelled before synthesis. Set CALL_AUDIO_CACHE=off to disable it. Do not cache caller recordings or arbitrary generated replies. Keep static instructions before call-specific data for provider prompt-cache reuse. Adding Redis for model KV values would not reuse a hosted model’s internal state.

## Rate references

- [Sarvam API pricing and billing units](https://docs.sarvam.ai/api/getting-started/pricing) lists speech rates and introductory 105B token prices through 2026. Refresh the chat constants before 1 January 2027.
- [India calling rate breakdown](https://digitaldooragency.co.in/blog/whatsapp-business-calling-api) summarizes the Meta INR calling card. Reconcile the currency and volume tier with WhatsApp Manager.
- [Ola Maps API rates](https://maps.olakrutrim.com/pricing/details) distinguish per-API usage units from customers and orders. [Google Play repetitive content policy](https://support.google.com/googleplay/android-developer/answer/9899034/spam?hl=en-GB) explains the review risk of repetitive apps.

## V4 Flash founder quality test, 20 December 2026

CRM recorded 79 seconds, with an 80.016-second service clock. The voice worker submitted 28.04 seconds of audio, omitted 51.2 seconds of gated silence, and sent 799 new characters to V4 Flash. Two disk hits saved 94 characters (₹0.188). All 14 other clips bypassed the public allowlist. There were no eligible misses or cache errors. Chat reported 19,488 cached prompt tokens out of 20,986, with 253 generated tokens.

| Estimated item | INR |
|---|---:|
| Recognizer | 0.2368 |
| Synthesis | 1.5980 |
| Chat | 0.0262 |
| WhatsApp outbound | 0.5439 |
| Total before taxes and overhead | 2.4049 |

Per CRM minute the rate was ₹1.83, compared with ₹2.91 over the earlier 239-second V3 call. Using service clocks instead gives ₹1.80 and ₹2.93. These are different conversations. Five measured replies had a median 978 ms from last caller speech to first outgoing audio and 321 ms after the final transcript. This is server playout timing. Playback at the receiving phone can be later. No recording or CRM summary was generated for this test.

At this duration and the same other costs, a sub-₹1 minute would require at most 254 new V4 characters instead of 799. Avoid reusing recordings of personal details or approximating prices through fuzzy cache matches. Keep aggregate costs separate from the one-time warmup.
