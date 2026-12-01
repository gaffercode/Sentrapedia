import { validCase, validResult } from "./contract";

export function parseStoredSource(text: string | undefined): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export function readAadiSource(text: string | undefined) {
  const source = parseStoredSource(text);
  return source?.kind === "AADI" && source.contractVersion === "1" ? source : null;
}

export function readStoredCase(source: Record<string, unknown> | null) {
  return source && validCase(source.case) && validResult(source.result)
    ? { data: source.case, result: source.result }
    : null;
}
