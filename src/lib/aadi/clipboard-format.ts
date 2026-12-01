import type { AadiResult } from "./contract";
import type { CaseState } from "./types";
import { doctorSummaryTitle, vitalLabels } from "./report-format";
import { readAadiSource, readStoredCase } from "./stored-source";
import { physicalExamPlain } from "../physical-exam";
import { documentSections, emptySection } from "../studio";
import type { Message } from "../workspace";

function readDoctorSummaryLines(content: string): string[] | null {
  const body = documentSections(content).find(section => section.title === doctorSummaryTitle)?.body.trim();
  if (!body) return null;
  return body.split(/\n+/).map(line => line.replace(/\*\*/g, "").trim()).filter(Boolean);
}

/** The five "Ringkasan untuk dokter" lines as written, bold marks removed; `[]` for any other document. */
export function doctorSummary(content: string): string[] {
  return readDoctorSummaryLines(content) ?? [];
}

// What the answer card offers to copy (design D1, D2), read from the summary as currently written, so an edit is copied as edited.
export function summaryCopies(content: string): { summary: string; codes: { code: string; text: string }[]; therapy: string } | null {
  const lines = readDoctorSummaryLines(content);
  if (lines === null) return null;
  const codes = lines.filter(line => /^(?:Perlu disaring segera|Diagnosis kerja)/.test(line)).flatMap(line => [...line.slice(line.indexOf(":") + 1).matchAll(/([^;.]+?) \(([A-Z]\d{2}(?:\.\d{1,2})?)\)/g)].map(([, name, code]) => ({ code, text: `${code} — ${name.trim()}` })));
  const therapy = lines.find(line => line.startsWith("Terapi usulan:"))?.slice("Terapi usulan:".length).trim() ?? "";
  return { summary: [doctorSummaryTitle, ...lines].join("\n"), codes: codes.filter((item, index) => codes.findIndex(other => other.code === item.code) === index), therapy: /^lihat bagian/.test(therapy) ? "" : therapy };
}

// A referral letter prefilled from the analysis (design D4): labelled lines the local referral draft understands; the
// destination and request stay for the doctor. Nothing is inferred beyond what the case and AADI's candidates say.
export function referralPrompt(message: Pick<Message, "sourceText">): string {
  const stored = readStoredCase(readAadiSource(message.sourceText));
  if (!stored) return "";
  const { data } = stored, likely = candidates(stored.result), { history, notes } = caseHistory(data);
  const person = [data.demographics.ageYears == null ? "" : `${data.demographics.ageYears} tahun`, data.demographics.sex === "M" ? "laki-laki" : data.demographics.sex === "F" ? "perempuan" : ""].filter(Boolean).join(", ");
  const story = [person, history, notes].filter(Boolean).join(". ").replace(/\s*\n\s*/g, " ");
  const exam = [...Object.entries(data.vitals).map(([key, value]) => `${vitalLabels[key] ?? key} ${value}`), ...findings(data)].join("; ");
  return [
    `Keluhan utama: ${data.chiefComplaint.trim()}${likely ? `. Diagnosis kerja (kandidat AADI, belum terkonfirmasi): ${likely}` : ""}`,
    story ? `Riwayat penyakit sekarang: ${story}` : "",
    exam ? `Pemeriksaan fisik: ${exam}` : "",
    data.currentMedications.length ? `Terapi sebelumnya: ${data.currentMedications.join("; ")}` : "",
    "Permintaan: ",
    "Penerima: ",
  ].filter(Boolean).join("\n");
}

// The history as typed, without the encounter heading, and the saved patient's notes apart.
export function caseHistory(data: CaseState): { history: string; notes: string } {
  const [history, notes = ""] = (data.anamnesis.freeText ?? "").split(/(?:^|\n\n)Catatan kasus\n/);
  return { history: history.replace(/^Konteks Encounter\n/, "").trim(), notes: notes.trim() };
}
const candidates = (result: AadiResult) => result.differential.likely.map(d => `${d.label} (${d.icd10})`).join("; ");
const findings = (data: CaseState) => [...data.physicalExam, ...data.results.map(r => `${r.name}: ${r.value}${r.unit ? ` ${r.unit}` : ""}`)];
const decimal = (value: number) => String(value).replace(".", ",");
const shortVitals = ({ systolic, diastolic, heartRate, respiratoryRate, temperature, spo2 }: CaseState["vitals"]) => [
  systolic != null && diastolic != null ? `TD ${systolic}/${diastolic} mmHg` : "", heartRate != null ? `Nadi ${heartRate}/mnt` : "", respiratoryRate != null ? `Napas ${respiratoryRate}/mnt` : "",
  temperature != null ? `Suhu ${decimal(temperature)} °C` : "", spo2 != null ? `SpO₂ ${spo2}%` : "",
].filter(Boolean);

// P-Care's entry fields in its order (Puskesmas flow, feature 4): each chip copies one value the draft holds, read as
// currently written; a field without a value has no chip. Diagnosa is the bare candidate code, with a reminder to confirm it.
export interface PcareCopy { field: string; label: string; value: string; done: string; name?: string }
const copy = (field: string, value: string, label = field): PcareCopy[] => value.trim() ? [{ field, label, value: value.trim(), done: `${label} disalin.` }] : [];
export function pcareCopies(message: Pick<Message, "sourceText" | "mode">, content: string): PcareCopy[] {
  const source = readAadiSource(message.sourceText);
  if (source) {
    const stored = readStoredCase(source);
    if (!stored) return [];
    const { data } = stored, summary = summaryCopies(content);
    return [
      ...copy("Keluhan", [data.chiefComplaint.trim(), caseHistory(data).history].filter(Boolean).join("\n")),
      ...copy("Pemeriksaan fisik", [...shortVitals(data.vitals), ...data.physicalExam].join("; ")),
      ...(summary?.codes ?? []).map(item => ({ field: "Diagnosa", label: `Diagnosa ${item.code}`, value: item.code, name: item.text.replace(`${item.code} — `, ""), done: `Kode kandidat ${item.code} disalin. Konfirmasi diagnosis sebelum dientri.` })),
      ...copy("Terapi", summary?.therapy ?? "").map(item => ({ ...item, done: "Terapi usulan disalin." })),
      ...copy("Alergi", data.allergies.join(", ")),
    ];
  }
  // A local draft: its filled sections by title ("1. Keluhan Utama" in the SOAP note); "Riwayat Pengobatan / Alergi"
  // mixes two fields and is not mapped.
  const filled = documentSections(content).filter(section => !emptySection(section.body));
  const body = (...titles: string[]) => filled.filter(section => titles.includes(section.title.replace(/^\d+\.\s+/, ""))).map(section => section.body.trim()).join("\n");
  return [
    ...copy("Keluhan", body("Keluhan Utama", "Riwayat Penyakit", "Chief concern", "History of present illness")),
    ...copy("Pemeriksaan fisik", physicalExamPlain(body("Pemeriksaan Fisik", "Examination"))),
    ...copy("Diagnosa", body("Assessment"), "Diagnosa (teks)"),
    ...copy("Terapi", body("Tata Laksana", "Plan")),
  ];
}
