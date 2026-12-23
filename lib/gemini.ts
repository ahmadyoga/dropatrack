import { getGeminiApiKey, recordGeminiSuccess, recordGeminiError, geminiConfiguredKeyCount } from '@/lib/keys/geminiKeyRotation';

// Server-side only — GEMINI keys are never exposed to the browser.
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const TIMEOUT_MS = 12_000;

export type GeminiResult = { status: 'ok'; data: unknown } | { status: 'blocked' } | { status: 'error' };

/**
 * One generateContent call that must return JSON. Tries each configured key once;
 * a safety block is final, since another key would only be blocked again.
 */
export async function generateGeminiJson(body: Record<string, unknown>): Promise<GeminiResult> {
  const maxAttempts = geminiConfiguredKeyCount();
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const apiKey = getGeminiApiKey();
    if (!apiKey) break;
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        }
      );
      if (!res.ok) {
        console.error('Gemini error:', res.status, (await res.text()).slice(0, 200));
        recordGeminiError(apiKey, res.status);
        continue;
      }
      recordGeminiSuccess(apiKey);
      const data = await res.json();
      const candidate = data?.candidates?.[0];
      if (data?.promptFeedback?.blockReason || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(candidate?.finishReason)) {
        return { status: 'blocked' };
      }
      return { status: 'ok', data: JSON.parse(candidate?.content?.parts?.[0]?.text ?? '') };
    } catch (err) {
      console.error('Gemini request failed:', err);
    }
  }
  return { status: 'error' };
}
