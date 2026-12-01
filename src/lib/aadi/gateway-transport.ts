export class ServiceFailure extends Error { constructor(readonly code: string, readonly retryAfter = 0) { super(code); } }

const RATE_LIMIT_WAIT_S = 60;
const retryAfterSeconds = (value: string | null) => { const seconds = Number(value); return Number.isInteger(seconds) && seconds >= 1 && seconds <= RATE_LIMIT_WAIT_S ? seconds : RATE_LIMIT_WAIT_S; };
export async function boundedBody(response: Response | Request, limit: number): Promise<string> {
  const reader = response.body?.getReader(); if (!reader) return "";
  const parts: Uint8Array[] = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > limit) throw new Error("BODY_LIMIT"); parts.push(value); } }
  catch (error) { await reader.cancel().catch(() => undefined); throw error; }
  const bytes = new Uint8Array(size); let offset = 0; for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return new TextDecoder().decode(bytes);
}

export function createEnginePost(fetchFn: typeof fetch, base: string, token: string) {
  return async (path: string, body: unknown, signal: AbortSignal): Promise<unknown> => {
    const serviceBody = JSON.stringify(body);
    if (new TextEncoder().encode(serviceBody).length > 65536) throw new ServiceFailure("INPUT");
    const response = await fetchFn(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: serviceBody, signal, cache: "no-store", redirect: "error" });
    if (response.status === 429) throw new ServiceFailure("RATE_LIMITED", retryAfterSeconds(response.headers.get("retry-after")));
    if (!response.ok) throw new ServiceFailure("SERVICE");
    const raw = await boundedBody(response, 1048576);
    if (token.length > 8 && raw.includes(token)) throw new ServiceFailure("RESPONSE");
    return JSON.parse(raw);
  };
}
