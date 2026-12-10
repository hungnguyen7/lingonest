// Talking to Groq's OpenAI-compatible API, straight from the extension.

export const GROQ_BASE = "https://api.groq.com/openai/v1";
export const MODEL = "openai/gpt-oss-120b";

export function chatBody(messages, { temperature, json = false, stream = true }) {
  const body = { model: MODEL, messages, temperature, stream };
  if (json) body.response_format = { type: "json_object" };
  return body;
}

export const authHeaders = (key) => ({ "Content-Type": "application/json", Authorization: `Bearer ${key}` });

/** What to tell the user about a failed Groq request. */
export function groqError(status) {
  if (status === 401 || status === 403) {
    return { message: "Groq rejected your API key. Check it in LingoNest settings.", needsSetup: true };
  }
  if (status === 429) {
    return { message: "Groq's rate limit for your key was reached. Wait a minute and try again.", needsSetup: false };
  }
  if (status === 413) return { message: "The selected text is too long.", needsSetup: false };
  return { message: `Groq is unavailable right now (HTTP ${status}). Try again later.`, needsSetup: false };
}

export const UNREACHABLE = "Cannot reach Groq (api.groq.com). A company proxy or firewall may block it.";

/** true if Groq accepts the key, false if it rejects it; throws on anything else. */
export async function checkKey(key, fetchFn = fetch) {
  const res = await fetchFn(`${GROQ_BASE}/models`, { headers: authHeaders(key), signal: AbortSignal.timeout(8000) });
  if (res.status === 200) return true;
  if (res.status === 401 || res.status === 403) return false;
  throw new Error(`Groq answered HTTP ${res.status}`);
}

/**
 * Reads an OpenAI chat-completions event stream. feed(chunk) calls onDelta(text) for each
 * piece of content and onDone() at "data: [DONE]". Chunks may split events anywhere.
 */
export function createChatStreamParser(onDelta, onDone = () => {}) {
  let buf = "";
  return function feed(chunk) {
    buf = (buf + chunk).replace(/\r\n/g, "\n");
    let idx;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = block.split("\n").filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim()).join("\n");
      if (!data) continue;
      if (data === "[DONE]") { onDone(); continue; }
      const ev = JSON.parse(data);
      if (ev.error) throw new Error(ev.error.message || "Groq reported an error");
      const text = ev.choices?.[0]?.delta?.content;
      if (text) onDelta(text);
    }
  };
}
