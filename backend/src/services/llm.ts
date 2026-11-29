/**
 * OpenAI-compatible chat-completions client.
 *
 * Default provider: NVIDIA (build.nvidia.com / NIM), configurable via env:
 *   AI_BASE_URL   (default https://integrate.api.nvidia.com/v1)
 *   AI_MODEL      (default nvidia/nemotron-3.5-super-vl-120b-a12b)
 *   AI_API_KEY    (or NVIDIA_API_KEY)
 *   AI_MAX_TOKENS (default 1024), AI_TEMPERATURE (default 0.4), AI_TIMEOUT_MS (default 90000)
 *   AI_THINKING   auto (default: reasoning off on NVIDIA, untouched elsewhere) | on | off
 * Any OpenAI-compatible endpoint works (OpenAI, Together, vLLM, Ollama's /v1, ...).
 */

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

const BASE_URL = (process.env.AI_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
const MODEL = process.env.AI_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const API_KEY = process.env.AI_API_KEY || process.env.NVIDIA_API_KEY || '';
const MAX_TOKENS = Math.max(64, Number(process.env.AI_MAX_TOKENS || 1024));
const TEMPERATURE = Number(process.env.AI_TEMPERATURE ?? 0.4);
const TIMEOUT_MS = Math.max(5000, Number(process.env.AI_TIMEOUT_MS || 90000));
/**
 * Reasoning models (e.g. Nemotron) spend output tokens "thinking" before answering, which
 * slows replies and can exhaust max_tokens. NIM endpoints accept
 * chat_template_kwargs.enable_thinking; other providers may reject unknown fields.
 */
const THINKING_MODE = (process.env.AI_THINKING || 'auto').toLowerCase();
function thinkingParams(): Record<string, unknown> {
  const isNvidia = /nvidia\.com/i.test(BASE_URL);
  if (THINKING_MODE === 'off' || (THINKING_MODE === 'auto' && isNvidia)) return { chat_template_kwargs: { enable_thinking: false } };
  if (THINKING_MODE === 'on' && isNvidia) return { chat_template_kwargs: { enable_thinking: true } };
  return {};
}

export class LLMError extends Error {
  constructor(message: string, public status = 502, public code = 'llm_error') { super(message); }
}

export function llmInfo() {
  return { configured: !!API_KEY, baseUrl: BASE_URL, model: MODEL };
}

/** Remove reasoning traces some models (e.g. Nemotron) emit before the answer. */
export function stripReasoning(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').trim();
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function chatCompletion(messages: ChatMessage[], opts: { maxTokens?: number; temperature?: number; fetchImpl?: typeof fetch } = {}): Promise<{ text: string; usage?: any; model: string }> {
  if (!API_KEY) throw new LLMError('AI is not configured on this server (AI_API_KEY is missing).', 503, 'not_configured');
  const doFetch = opts.fetchImpl || fetch;
  const body = JSON.stringify({
    model: MODEL,
    messages,
    max_tokens: opts.maxTokens ?? MAX_TOKENS,
    temperature: opts.temperature ?? TEMPERATURE,
    stream: false,
    ...thinkingParams(),
  });

  let lastErr: LLMError | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await doFetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${API_KEY}` },
        body,
        signal: ctrl.signal,
      });
      const raw = await res.text();
      if (!res.ok) {
        let detail = raw.slice(0, 300);
        try { const j = JSON.parse(raw); detail = j?.error?.message || j?.detail || j?.message || detail; } catch {}
        const retriable = res.status === 429 || res.status >= 500;
        const status = res.status === 401 || res.status === 403 ? 502 : res.status === 429 ? 429 : 502;
        lastErr = new LLMError(
          res.status === 401 || res.status === 403 ? 'The AI provider rejected the API key.' :
          res.status === 429 ? 'The AI provider is rate-limiting requests. Please try again shortly.' :
          `The AI provider returned an error (HTTP ${res.status}): ${detail}`,
          status, res.status === 429 ? 'rate_limited' : 'provider_error');
        if (retriable && attempt < 2) { await sleep(800 * (attempt + 1) ** 2); continue; }
        throw lastErr;
      }
      const data = JSON.parse(raw);
      const content = data?.choices?.[0]?.message?.content;
      const text = typeof content === 'string' ? content
        : Array.isArray(content) ? content.map((c: any) => c?.text || '').join('') : '';
      const cleaned = stripReasoning(text);
      if (!cleaned) throw new LLMError('The AI provider returned an empty answer.', 502, 'empty');
      return { text: cleaned, usage: data?.usage, model: data?.model || MODEL };
    } catch (err: any) {
      if (err instanceof LLMError) throw err; // HTTP errors were already retried above when retriable
      lastErr = new LLMError(err?.name === 'AbortError' ? 'The AI provider timed out.' : `Could not reach the AI provider: ${err?.message || err}`, 504, 'network');
      if (attempt < 2) { await sleep(800 * (attempt + 1) ** 2); continue; }
      throw lastErr;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new LLMError('AI request failed');
}
