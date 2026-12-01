"use client";

import { useState } from "react";
import { readableSource, type TheOracleReferenceItem } from "../lib/aadi/presentation";

// Two passages stay in view; the rest wait behind one count (Gaffer, 2026-10-17, kept in the Glass shape).
const visible = 2;
const referenceNotes: Record<string, { title: string; relevance: string }> = {
  "c8e3c3ee-51df-4592-aed3-d39a42a69381": {
    title: "Panduan Praktik Klinis FKTP — IDI (2017)",
    relevance: "Pemeriksaan fisik, GDP, GD2PP, dan urinalisis pada pasien diabetes.",
  },
  "1379a92e-9b3e-76cc-fa9f-b518c199b111": {
    title: "Diabetes Melitus Tipe 2 — Pedoman Klinis",
    relevance: "Kriteria diagnosis diabetes, GDPT, TGT, dan komplikasi.",
  },
};

/** The "Kutipan pedoman" passages as numbered cards that in-text `[n]` markers link to. */
export function GuidelineCitations({ items, idPrefix, nested = false }: { items: TheOracleReferenceItem[]; idPrefix: string; nested?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const shown = open ? items : items.slice(0, visible);
  const rest = items.length - visible;
  return <section className="guideline-citations" aria-label="Kutipan pedoman">
    {nested ? <h4>Rujukan Klinis Berbasis Bukti</h4> : <h3>Kutipan pedoman</h3>}
    <ol>{shown.map((item, index) => nested ? <li key={item.id} id={`${idPrefix}-${index + 1}`} className="guideline-citation">
      <p><strong>{index + 1}. {referenceNotes[item.id]?.title ?? readableSource(item.title)}</strong></p>
      <ul>
        <li>ID Referensi: <code>{item.id.slice(0, 8)}</code></li>
        <li>Status: <span className="guideline-citation-tag">Terverifikasi</span></li>
        <li>Relevansi: {referenceNotes[item.id]?.relevance ?? "Lihat kutipan sumber."}</li>
      </ul>
      <details><summary>Kutipan sumber</summary><p className="guideline-citation-text">{item.text}</p></details>
    </li> : <li key={item.id} id={`${idPrefix}-${index + 1}`} className="guideline-citation">
      <p className="guideline-citation-head"><strong>{readableSource(item.title)}</strong><code>{item.id.slice(0, 8)}</code><span className="guideline-citation-tag">Terverifikasi</span></p>
      <p className="guideline-citation-text">{item.text}</p>
    </li>)}</ol>
    {rest > 0 && <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{open ? "Lipat kutipan" : `Tampilkan ${rest} kutipan lagi`}</button>}
  </section>;
}
