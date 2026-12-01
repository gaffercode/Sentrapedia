// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { WorkspaceApp } from "../../src/components/workspace";
import { DocumentPane } from "../../src/components/document-pane";
import { workspaceStorageKeys } from "../../src/lib/workspace-storage";
import { initialWorkspace, type Encounter, type Message } from "../../src/lib/workspace";
import { aadiMessage, pcareCopies } from "../../src/lib/aadi/presentation";
import { compactQuery, mobileQuery } from "../../src/lib/layout";
import { emptyCase, type AadiAnalysis } from "../../src/lib/aadi/contract";
import type { CaseState } from "../../src/lib/aadi/types";
import { THEORACLE_GROUNDING_CAPABILITY } from "../../src/lib/theoracle-grounding-types";
import { loadCatalogue } from "../../src/lib/theoracle-catalogue";

const { storageKey } = workspaceStorageKeys("user_test");
const g442 = loadCatalogue().diseases.find(d => d.kode.trim().toUpperCase() === "G44.2")?.nama ?? "Tension-type headache";
const analysis = (data: CaseState): AadiAnalysis => ({
  traceId: "trace-pane", createdAt: "2026-10-21T05:00:00.000Z", case: data,
  grounding: {
    version: THEORACLE_GROUNDING_CAPABILITY,
    corpus: { name: "TheOracle", indexSha256: "a".repeat(64), embeddingModel: { id: "onnx-community/embeddinggemma-300m-ONNX", revision: "e".repeat(40), dtype: "fp32", dims: 768 }, retrievedAt: "2026-10-21T05:00:00.000Z", reviewProvenance: "fixture" },
    queryDigest: "b".repeat(64),
    evidence: [{ evidenceId: "E1", text: "Nyeri kepala tipe tegang.", retrievalRank: 1, similarity: 0.8, source: { title: "nyeri-kepala.md", docSource: "pnpk", origin: "theoracle", textSha256: "c".repeat(64) } }],
  },
  result: { contractVersion: "1", status: "ok", differential: { likely: [{ icd10: "G44.2", label: "Tension-type headache", confidenceTier: "low" }], alternatives: [], cannotMiss: [] }, evidence: [], missingInformation: [], nextBestActions: [], disposition: null, unfilled: [], meta: { version: "test", model: "test", costUsd: 0 } },
});

// The viewport: wide by default; a phone matches both the mobile and the compact query. Reduced motion shows answers whole.
const viewport = (phone: boolean) => Object.defineProperty(window, "matchMedia", { writable: true, value: vi.fn().mockImplementation((query: string) => ({ matches: query.includes("reduce") || (phone && (query === mobileQuery || query === compactQuery)), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })) });

let sent: CaseState[] = [];
beforeEach(() => {
  sent = [];
  localStorage.clear();
  viewport(false);
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
  global.fetch = vi.fn().mockImplementation(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method !== "POST") return new Response(JSON.stringify({ configured: true, modelReady: true, groundingReady: true, ready: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    const body = JSON.parse(String(init.body)) as { case: CaseState };
    sent.push(body.case);
    return new Response(JSON.stringify(analysis(body.case)), { status: 200, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const textarea = () => screen.getByLabelText("Pertanyaan atau catatan klinis") as HTMLTextAreaElement;
const at = "2026-10-21T05:00:00.000Z";
const doc = (id: string, content: string, mode: Message["mode"] = "clinic"): Message => ({ id, role: "assistant", mode, content, originalContent: content, createdAt: at, reviewStatus: "draft" });
const encounterWith = (messages: Message[]): Encounter => ({ id: "enc-pane", title: "Encounter pane", patientId: "demo-patient", messages, context: "", createdAt: at, updatedAt: at });
// The pane with the unsaved drafts the workspace keeps for it.
function Pane(props: Omit<Parameters<typeof DocumentPane>[0], "drafts" | "onDraft">) {
  const [drafts, setDrafts] = useState(() => new Map<string, string>());
  return <DocumentPane {...props} drafts={drafts} onDraft={(id, text) => setDrafts((map) => { const next = new Map(map); if (text === null) next.delete(id); else next.set(id, text); return next; })}/>;
}
async function seeded(messages: Message[], encounters: Encounter[] = []) {
  localStorage.setItem(storageKey, JSON.stringify({ ...initialWorkspace, encounters: [encounterWith(messages), ...encounters], activeEncounterId: "enc-pane" }));
  render(<WorkspaceApp principalId="user_test"/>);
  await act(async () => { await Promise.resolve(); });
}

describe("the document pane", () => {
  it("preserves document status options and unlocks them through Peninjauan", async () => {
    await seeded([{
      ...doc("d1", "# Catatan Klinis\n\n## S\nx"),
      reviewStatus: undefined,
      reviewItems: [
        { id: "source", label: "Sumber diperiksa", required: true, checked: false, target: "source" },
        { id: "format", label: "Format diperiksa", required: true, checked: false, target: "document" },
        { id: "optional", label: "Catatan tambahan diperiksa", required: false, checked: false, target: "document" },
      ],
    }]);
    const status = screen.getByRole<HTMLSelectElement>("combobox", { name: "Status dokumen" });
    expect(status.value).toBe("draft");
    expect(Array.from(status.options, (option) => [option.value, option.text, option.disabled])).toEqual([
      ["draft", "Draf", false],
      ["reviewed", "Ditinjau", true],
      ["final", "Final", true],
    ]);
    const [, reviewed, final] = Array.from(status.options);
    const reviewHint = () => screen.queryByRole("button", { name: "Buka Peninjauan" });
    const reviewToggle = screen.getByRole("button", { name: "Peninjauan" });
    expect(screen.getByText("Centang semua item wajib di Peninjauan untuk menandai Ditinjau.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Buka Peninjauan" }));
    expect(screen.getByText(/Tanda peninjauan pengguna/)).toBeTruthy();
    expect(reviewHint()).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: /Sumber diperiksa/ }));
    expect(reviewed.disabled).toBe(true);
    fireEvent.click(reviewToggle);
    expect(reviewHint()).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Buka Peninjauan" }));

    fireEvent.click(screen.getByRole("checkbox", { name: /Format diperiksa/ }));
    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "Catatan tambahan diperiksa" }).checked).toBe(false);
    expect(status.value).toBe("draft");
    expect(reviewed.disabled).toBe(false);
    expect(final.disabled).toBe(true);
    fireEvent.click(reviewToggle);
    expect(screen.queryByText(/Tanda peninjauan pengguna/)).toBeNull();
    expect(reviewHint()).toBeNull();

    fireEvent.change(status, { target: { value: "reviewed" } });
    expect(status.value).toBe("reviewed");
    expect(final.disabled).toBe(false);

    fireEvent.change(status, { target: { value: "final" } });
    expect(status.value).toBe("final");
  });

  it("preserves checklist target option order and saves each item's selection", async () => {
    await seeded([{
      ...doc("d1", "# Catatan Klinis\n\n## Rencana\nIsi rencana.\n\n## Pemeriksaan\nIsi pemeriksaan."),
      reviewItems: [
        { id: "format", label: "Format diperiksa", required: true, checked: false, target: "document" },
        { id: "source", label: "Sumber diperiksa", required: true, checked: false, target: "source" },
      ],
    }]);
    fireEvent.click(screen.getByRole("button", { name: "Peninjauan" }));
    const editChecklist = screen.getByRole("button", { name: "Atur checklist dokumen" });
    fireEvent.click(editChecklist);

    const formatTarget = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Target item format" });
    const sourceTarget = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Target item source" });
    const expectedOptions = [
      ["document", "Dokumen"],
      ["source", "Sumber"],
      ["Rencana", "Rencana"],
      ["Pemeriksaan", "Pemeriksaan"],
    ];
    for (const target of [formatTarget(), sourceTarget()]) {
      expect(Array.from(target.options, (option) => [option.value, option.text])).toEqual(expectedOptions);
    }
    expect(formatTarget().value).toBe("document");
    expect(sourceTarget().value).toBe("source");

    fireEvent.change(formatTarget(), { target: { value: "Pemeriksaan" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan checklist dokumen" }));
    expect(screen.queryByRole("combobox", { name: "Target item format" })).toBeNull();
    fireEvent.click(editChecklist);
    expect(formatTarget().value).toBe("Pemeriksaan");
    expect(sourceTarget().value).toBe("source");
  });

  it.each([
    {
      draft: "an untouched legacy AADI draft",
      editedContent: undefined,
      title: "LAPORAN ANALISIS KASUS KLINIS",
      sections: [
        "Ringkasan untuk dokter",
        "1. Ringkasan kasus",
        "2. Skrining kegawatan",
        "3. Anamnesis",
        "4. Pemeriksaan fisik",
        "5. Asesmen dan diagnosis banding",
        "6. Rencana pemeriksaan penunjang",
        "7. Rencana tata laksana",
        "8. Edukasi dan tindak lanjut",
        "9. Referensi dan status verifikasi",
      ],
    },
    {
      draft: "an edited AADI draft",
      editedContent: "# Catatan hasil edit\n\n## Tindak lanjut lokal\nIsi edit.\n\n## Catatan tambahan\nIsi catatan.\n",
      title: "Catatan hasil edit",
      sections: ["Tindak lanjut lokal", "Catatan tambahan"],
    },
  ])("keeps the pane title and checklist targets for $draft", async ({ editedContent, title, sections }) => {
    const originalContent = "# Analisis kasus\n\n## Bagian laporan lama\nIsi lama.\n";
    await seeded([{
      ...aadiMessage(analysis({ ...emptyCase(), chiefComplaint: "Batuk" })),
      originalContent,
      content: editedContent ?? originalContent,
      reviewItems: [{ id: "format", label: "Format diperiksa", required: true, checked: false, target: "document" }],
    }]);
    const chat = within(screen.getByLabelText("Percakapan Encounter"));
    fireEvent.click(chat.getByRole("button", { name: /Analisis kasus/ }));
    const pane = within(screen.getByRole("region", { name: "Panel dokumen" }));
    expect(pane.queryByRole("tab", { name: /Analisis kasus/ })).toBeNull();
    expect(pane.getByRole("heading", { level: 2, name: title }).textContent).toBe(title);
    fireEvent.click(pane.getByRole("button", { name: "Peninjauan" }));
    fireEvent.click(pane.getByRole("button", { name: "Atur checklist dokumen" }));

    const target = pane.getByRole<HTMLSelectElement>("combobox", { name: "Target item format" });
    expect(Array.from(target.options, (option) => [option.value, option.text])).toEqual([
      ["document", "Dokumen"],
      ["source", "Sumber"],
      ...sections.map((section) => [section, section]),
    ]);
  });

  it("opens the pane with the first document and keeps the chat for question answers only", async () => {
    render(<WorkspaceApp principalId="user_test"/>);
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole("button", { name: "Catatan Klinis (SOAP)" }));
    fireEvent.change(textarea(), { target: { value: "Keluhan utama: batuk 3 hari, laki-laki 40 tahun, TD 150/90" } });
    await act(async () => { fireEvent.keyDown(textarea(), { key: "Enter" }); });
    const tabs = within(await screen.findByRole("tablist", { name: "Dokumen encounter" })).getAllByRole("tab");
    expect(tabs.map(t => t.textContent)).toEqual(expect.arrayContaining([expect.stringMatching(/^Encounter aktif/), expect.stringMatching(/Catatan Klinis/)]));
    expect(tabs.find(t => /Catatan Klinis/.test(t.textContent ?? ""))!.getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector(".workspace-body")!.getAttribute("data-split")).toBe("true");
    // The chat carries a card that opens the document, not the document itself.
    const chat = within(screen.getByLabelText("Percakapan Encounter"));
    expect(chat.getByRole("button", { name: /Catatan Klinis/i })).toBeTruthy();
    expect(chat.queryByRole("combobox", { name: "Status dokumen" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Status dokumen" })).toBeTruthy();
    // The overview tab shows Encounter aktif; the collapse control closes the pane.
    fireEvent.click(tabs[0]);
    expect(screen.getByRole("region", { name: "Perlu dilengkapi" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tutup panel dokumen" }));
    expect(screen.queryByRole("tablist", { name: "Dokumen encounter" })).toBeNull();
    expect(document.querySelector(".workspace-body")!.hasAttribute("data-split")).toBe(false);
    // The card in the chat reopens the pane on its document.
    fireEvent.click(chat.getByRole("button", { name: /Catatan Klinis/i }));
    expect(screen.getByRole("tab", { name: /Catatan Klinis/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Panel Encounter aktif" }));
    expect(screen.queryByRole("tablist", { name: "Dokumen encounter" })).toBeNull();
  });

  it.each([
    ["a heading before the first section", "# Judul tampilan khusus\r\n\r\n## Satu\r\nIsi.", "Judul tampilan khusus"],
    ["an empty heading", "# \n\n## Satu\nIsi.", "Catatan Klinis (SOAP)"],
    ["no heading before the first section", "## Satu\n# Judul setelah bagian\nIsi.", "Catatan Klinis (SOAP)"],
  ])("keeps the chat card and pane title for %s", async (_description, content, expected) => {
    await seeded([doc("d1", content)]);

    const chat = within(screen.getByLabelText("Percakapan Encounter"));
    const pane = within(screen.getByRole("region", { name: "Panel dokumen" }));
    expect(chat.getByText(expected, { selector: "strong" }).textContent).toBe(expected);
    expect(pane.getByRole("heading", { level: 2, name: expected }).textContent).toBe(expected);
  });

  it("copies the reviewed document and reports a rejected clipboard write", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const document = doc("d1", "# Catatan Klinis\n\nMata: Konjungtiva anemis (-/-) [otomatis normal]");
    await seeded([{
      ...document,
      reviewStatus: "reviewed",
      reviewItems: [{ id: "review", label: "Periksa dokumen", target: "document", required: true, checked: true }],
    }]);
    const toolbar = within(screen.getByRole("toolbar", { name: "Alat dokumen" }));
    const copy = toolbar.getByRole("button", { name: "Salin" });
    const payload = "# Catatan Klinis\n\nMata: Konjungtiva anemis (-/-)";

    await act(async () => { fireEvent.click(copy); });
    expect(writeText).toHaveBeenNthCalledWith(1, payload);
    const success = screen.getByText("Dokumen disalin.", { selector: ".toast span" });
    expect(success.closest(".toast")?.getAttribute("role")).toBe("status");

    await act(async () => { fireEvent.click(copy); });
    expect(writeText).toHaveBeenNthCalledWith(2, payload);
    const error = screen.getByText("Clipboard tidak tersedia. Gunakan Edit untuk memilih dan menyalin teks.", { selector: ".toast span" });
    expect(error.closest(".toast")?.getAttribute("role")).toBe("alert");
  });

  it("copies a P-Care field of an analysis from the pane tools and warns on a candidate code", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<WorkspaceApp principalId="user_test"/>);
    await act(async () => { await Promise.resolve(); });
    const complaint = "Laki-laki 45 tahun, nyeri kepala hebat sejak 2 jam, TD 170/100";
    fireEvent.change(textarea(), { target: { value: complaint } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Analisis kasus" })); });
    await act(async () => { await Promise.resolve(); });
    const chat = within(screen.getByLabelText("Percakapan Encounter"));
    expect(await chat.findByRole("heading", { name: "Laporan Analisis Kasus Klinis" })).toBeTruthy();
    expect(screen.queryByRole("tablist", { name: "Dokumen encounter" })).toBeNull();
    expect(chat.getByText("Analisis kasus", { selector: "strong" }).textContent).toBe("Analisis kasus");
    fireEvent.click(chat.getByRole("button", { name: /Analisis kasus/ }));
    const pane = within(await screen.findByRole("region", { name: "Panel dokumen" }));
    const title = "LAPORAN ANALISIS KASUS KLINIS";
    expect(pane.getByRole("heading", { level: 2, name: title }).textContent).toBe(title);
    fireEvent.click(await screen.findByRole("button", { name: "Salin ke P-Care" }));
    const menu = within(screen.getByRole("menu", { name: "Salin ke P-Care" }));
    await act(async () => { fireEvent.click(menu.getByRole("menuitem", { name: `Salin G44.2 — ${g442} ke Diagnosa P-Care (kandidat, belum terkonfirmasi)` })); });
    expect(writeText).toHaveBeenLastCalledWith("G44.2");
    expect(screen.getByText("Kode kandidat G44.2 disalin. Konfirmasi diagnosis sebelum dientri.", { selector: ".toast span" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salin ke P-Care" }));
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Salin Keluhan ke Keluhan P-Care" })); });
    expect(writeText).toHaveBeenLastCalledWith(complaint);
    expect(screen.getByText("Keluhan disalin.", { selector: ".toast span" }).closest(".toast")?.getAttribute("role")).toBe("status");

    writeText.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
    fireEvent.click(screen.getByRole("button", { name: "Salin ke P-Care" }));
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Salin Keluhan ke Keluhan P-Care" })); });
    expect(writeText).toHaveBeenNthCalledWith(3, complaint);
    const error = screen.getByText("Clipboard tidak tersedia. Gunakan Edit untuk memilih dan menyalin teks.", { selector: ".toast span" });
    expect(error.closest(".toast")?.getAttribute("role")).toBe("alert");
    expect(sent).toHaveLength(1);
  });

  it("does not open the pane for an encounter holding only question answers, and Ekspor still carries them", async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => { blobs.push(blob); return "blob:pane"; });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await seeded([{ id: "q1", role: "user", mode: "question", content: "Apa itu ISPA?", createdAt: at }, { id: "q2", role: "assistant", mode: "question", content: "Jawaban tentang ISPA.", createdAt: at }]);
    expect(screen.getByText("Jawaban tentang ISPA.")).toBeTruthy();
    expect(screen.queryByRole("tablist", { name: "Dokumen encounter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Panel Encounter aktif" })).toBeNull();
    expect(document.querySelector(".workspace-body")!.hasAttribute("data-split")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    expect(await blobs[0].text()).toContain("Jawaban tentang ISPA.");
  });

  it("on a 375 px viewport the sheet opens from the header button, traps focus, closes on Escape and returns focus", async () => {
    viewport(true);
    await seeded([doc("d1", "# Catatan Klinis\n\n## 1. Keluhan Utama\n\nBatuk.")]);
    expect(screen.queryByRole("tablist", { name: "Dokumen encounter" })).toBeNull();
    const button = screen.getByRole("button", { name: "Panel Encounter aktif" });
    expect(button.getAttribute("aria-label")).toBe("Panel Encounter aktif");
    button.focus();
    fireEvent.click(button);
    const sheet = screen.getByRole("dialog");
    expect(sheet.classList.contains("document-sheet")).toBe(true);
    // showModal makes the rest of the page inert: focus stays in the sheet.
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalled();
    expect(within(sheet).getByRole("tablist", { name: "Dokumen encounter" })).toBeTruthy();
    await act(async () => { fireEvent(sheet, new Event("cancel", { cancelable: true })); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Panel Encounter aktif" }));
  });

  it("Lainnya +n appears from the third document and selects a tab", async () => {
    await seeded([doc("d1", "# Dokumen satu\n\nIsi satu."), doc("d2", "# Dokumen dua\n\nIsi dua.", "referral"), doc("d3", "# Dokumen tiga\n\nIsi tiga.", "education")]);
    const tablist = within(screen.getByRole("tablist", { name: "Dokumen encounter" }));
    // The newest document is open; two document tabs show, the rest sit in the menu.
    expect(tablist.getAllByRole("tab").map(t => t.querySelector("span")?.textContent)).toEqual(["Encounter aktif", "Catatan Klinis (SOAP)", "Edukasi Pasien"]);
    expect(tablist.getAllByRole("tab")[2].getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Lainnya +1" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Dokumen lainnya" })).getByRole("menuitem", { name: /Surat Rujukan/ }));
    expect(screen.queryByRole("menu", { name: "Dokumen lainnya" })).toBeNull();
    expect(screen.getByRole("tab", { name: /Surat Rujukan/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("heading", { name: "Dokumen dua" })).toBeTruthy();
    expect(screen.getByText("Isi dua.")).toBeTruthy();
  });

  it("falls back to the overview for a stale active id and promotes an overflow selection", () => {
    const props = {
      encounter: encounterWith([
        doc("d1", "# Dokumen satu"),
        doc("d2", "# Dokumen dua", "referral"),
        doc("d3", "# Dokumen tiga", "education"),
        doc("d4", "# Dokumen empat", "tasks"),
      ]),
      onActive: vi.fn(),
      overview: <p>Isi ringkasan</p>,
      tools: { onCopy: vi.fn(), onDownload: vi.fn(), onPrint: vi.fn(), pcare: () => [] },
      onClose: vi.fn(),
      dispatch: vi.fn(),
      onToast: vi.fn(),
    };
    const { rerender } = render(<Pane {...props} activeId="missing"/>);
    const tabs = within(screen.getByRole("tablist", { name: "Dokumen encounter" }));
    const overview = tabs.getByRole("tab", { name: "Encounter aktif", selected: true });
    const tabLabels = () => tabs.getAllByRole("tab").map((tab) => tab.querySelector("span")?.textContent);
    expect(tabLabels()).toEqual(["Encounter aktif", "Catatan Klinis (SOAP)", "Surat Rujukan"]);
    const overviewPanel = screen.getByRole("tabpanel", { name: "Encounter aktif" });
    expect(overviewPanel.getAttribute("aria-labelledby")).toBe(overview.id);
    expect(within(overviewPanel).getByText("Isi ringkasan")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lainnya +2" }));
    const menu = within(screen.getByRole("menu", { name: "Dokumen lainnya" }));
    fireEvent.click(menu.getByRole("menuitem", { name: /^Daftar Tugas Klinis/ }));
    expect(props.onActive).toHaveBeenCalledWith("d4");

    rerender(<Pane {...props} activeId="d4"/>);
    expect(tabLabels()).toEqual(["Encounter aktif", "Catatan Klinis (SOAP)", "Daftar Tugas Klinis"]);
    const selected = tabs.getByRole("tab", { name: /^Daftar Tugas Klinis/, selected: true });
    const panel = screen.getByRole("tabpanel", { name: /^Daftar Tugas Klinis/ });
    expect(panel.getAttribute("aria-labelledby")).toBe(selected.id);
    expect(within(panel).getByRole("heading", { name: "Dokumen empat" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lainnya +2" }));
    const remaining = within(screen.getByRole("menu", { name: "Dokumen lainnya" })).getAllByRole("menuitem");
    expect(remaining.map((item) => item.querySelector("span")?.textContent)).toEqual(["Surat Rujukan", "Edukasi Pasien"]);
  });

  it.each([
    ["2026-12-01T18:05:00Z", "01.05", "2 Des 2026, 01.05 WIB"],
    ["not a date", "", "Tanggal belum tersedia"],
  ])("keeps the tab, overflow menu and header timestamps for %s", (createdAt, time, date) => {
    const document = { ...doc("d3", "# Dokumen tiga\n\nIsi tiga.", "education"), createdAt };
    const props = {
      encounter: encounterWith([doc("d1", "# Dokumen satu"), doc("d2", "# Dokumen dua", "referral"), document]),
      onActive: vi.fn(),
      overview: null,
      tools: { onCopy: vi.fn(), onDownload: vi.fn(), onPrint: vi.fn(), pcare: () => [] },
      onClose: vi.fn(),
      dispatch: vi.fn(),
      onToast: vi.fn(),
    };
    const { rerender } = render(<Pane {...props} activeId="d1"/>);

    fireEvent.click(screen.getByRole("button", { name: "Lainnya +1" }));
    const menu = within(screen.getByRole("menu", { name: "Dokumen lainnya" }));
    const item = menu.getByRole("menuitem", { name: /^Edukasi Pasien/ });
    expect(item.querySelector("small")?.textContent).toBe(time);
    fireEvent.click(item);
    expect(props.onActive).toHaveBeenCalledWith(document.id);

    rerender(<Pane {...props} activeId={document.id}/>);
    const tab = screen.getByRole("tab", { name: /^Edukasi Pasien/, selected: true });
    expect(tab.querySelector("small")?.textContent).toBe(time || undefined);
    expect(within(screen.getByRole("tabpanel")).getByText(date).textContent).toBe(date);
  });

  it("editing with the toolbar wraps the selection and Simpan dispatches message.edit", () => {
    const dispatch = vi.fn();
    const message = doc("d1", "# Catatan\n\nabc def");
    render(<Pane encounter={encounterWith([message])} activeId="d1" onActive={vi.fn()} overview={null} tools={{ onCopy: vi.fn(), onDownload: vi.fn(), onPrint: vi.fn(), pcare: (m) => pcareCopies(m, m.content) }} onClose={vi.fn()} dispatch={dispatch} onToast={vi.fn()}/>);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const box = screen.getByLabelText("Isi dokumen") as HTMLTextAreaElement;
    box.setSelectionRange(15, 18);
    fireEvent.click(within(screen.getByRole("toolbar", { name: "Format teks" })).getByRole("button", { name: "Tebal" }));
    expect(box.value).toBe("# Catatan\n\nabc **def**");
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "message.edit", encounterId: "enc-pane", messageId: "d1", content: "# Catatan\n\nabc **def**" });
    expect(screen.queryByLabelText("Isi dokumen")).toBeNull();
  });

  it("keeps an unsaved edit across a tab switch and a collapse", async () => {
    await seeded([doc("d1", "# Dokumen satu\n\nIsi satu."), doc("d2", "# Dokumen dua\n\nIsi dua.", "referral")]);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Isi dokumen"), { target: { value: "Teks yang belum disimpan" } });
    fireEvent.click(screen.getByRole("tab", { name: /Catatan Klinis/ }));
    expect(screen.queryByLabelText("Isi dokumen")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /Surat Rujukan/ }));
    expect((screen.getByLabelText("Isi dokumen") as HTMLTextAreaElement).value).toBe("Teks yang belum disimpan");
    fireEvent.click(screen.getByRole("button", { name: "Tutup panel dokumen" }));
    fireEvent.click(screen.getByRole("button", { name: "Panel Encounter aktif" }));
    expect((screen.getByLabelText("Isi dokumen") as HTMLTextAreaElement).value).toBe("Teks yang belum disimpan");
    // Batal drops the draft.
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getByRole("tab", { name: /Catatan Klinis/ }));
    fireEvent.click(screen.getByRole("tab", { name: /Surat Rujukan/ }));
    expect(screen.queryByLabelText("Isi dokumen")).toBeNull();
  });

  it("a document arriving while the open one is edited gets its tab but not the pane", async () => {
    await seeded([doc("d1", "# Dokumen satu\n\nIsi satu.", "referral")]);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Isi dokumen"), { target: { value: "Sedang diedit" } });
    fireEvent.click(screen.getByRole("button", { name: "Catatan Klinis (SOAP)" }));
    fireEvent.change(textarea(), { target: { value: "Keluhan utama: batuk 3 hari, laki-laki 40 tahun, TD 150/90" } });
    await act(async () => { fireEvent.keyDown(textarea(), { key: "Enter" }); });
    expect(await screen.findByRole("tab", { name: /Catatan Klinis/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Surat Rujukan/ }).getAttribute("aria-selected")).toBe("true");
    expect((screen.getByLabelText("Isi dokumen") as HTMLTextAreaElement).value).toBe("Sedang diedit");
  });

  it("Escape closes the Lainnya menu inside the sheet, keeps the sheet open and returns focus to the trigger", async () => {
    viewport(true);
    await seeded([doc("d1", "# Dokumen satu\n\nIsi satu."), doc("d2", "# Dokumen dua\n\nIsi dua.", "referral"), doc("d3", "# Dokumen tiga\n\nIsi tiga.", "education")]);
    fireEvent.click(screen.getByRole("button", { name: "Panel Encounter aktif" }));
    const trigger = screen.getByRole("button", { name: "Lainnya +1" });
    fireEvent.click(trigger);
    const item = within(screen.getByRole("menu", { name: "Dokumen lainnya" })).getByRole("menuitem");
    expect(document.activeElement).toBe(item);
    fireEvent.keyDown(item, { key: "ArrowDown" });
    expect(document.activeElement).toBe(item);
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => { item.dispatchEvent(escape); });
    expect(escape.defaultPrevented).toBe(true);
    expect(screen.queryByRole("menu", { name: "Dokumen lainnya" })).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(document.activeElement).toBe(trigger);
  });

  it("remembers each encounter's open document across a switch to another encounter", async () => {
    const other: Encounter = { ...encounterWith([doc("b1", "# Lain\n\nIsi lain.", "education")]), id: "enc-other", title: "Encounter lain" };
    await seeded([doc("d1", "# Dokumen satu\n\nIsi satu."), doc("d2", "# Dokumen dua\n\nIsi dua.", "referral")], [other]);
    fireEvent.click(screen.getByRole("tab", { name: /Catatan Klinis/ }));
    fireEvent.click(screen.getByTitle("Encounter lain").closest("button")!);
    expect(screen.getByRole("tab", { name: /Edukasi Pasien/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByTitle("Encounter pane").closest("button")!);
    expect(screen.getByRole("tab", { name: /Catatan Klinis/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("opens analysis only from its chat card and returns to the active encounter", async () => {
    await seeded([
      doc("d1", "# Dokumen satu"),
      aadiMessage(analysis({ ...emptyCase(), chiefComplaint: "Batuk" })),
      doc("d2", "# Dokumen dua", "referral"),
      doc("d3", "# Dokumen tiga", "education"),
    ]);
    fireEvent.click(screen.getByRole("tab", { name: "Encounter aktif" }));
    expect(screen.queryByRole("tab", { name: /Analisis kasus/ })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Status dokumen" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Lainnya +1" }));
    expect(screen.queryByRole("menuitem", { name: /Analisis kasus/ })).toBeNull();
    const chat = within(screen.getByLabelText("Percakapan Encounter"));
    fireEvent.click(chat.getByRole("button", { name: /Analisis kasus/ }));
    expect(screen.getByRole("heading", { name: "LAPORAN ANALISIS KASUS KLINIS" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Analisis kasus/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kembali ke Encounter aktif" }));
    expect(screen.getByRole("tab", { name: "Encounter aktif", selected: true })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Status dokumen" })).toBeNull();
  });

  it("adds one AADI suggestion and restores its checked state only in that encounter", async () => {
    const base = analysis({ ...emptyCase(), chiefComplaint: "Batuk" });
    const result = { ...base.result, nextBestActions: [{ kind: "exam" as const, item: "Hasil pemeriksaan", reason: "" }, { kind: "question" as const, item: "Durasi keluhan", reason: "" }] };
    const report = aadiMessage({ ...base, result });
    const other = { ...encounterWith([report]), id: "enc-other", title: "Encounter lain" };
    await seeded([report], [other]);
    fireEvent.click(screen.getByRole("button", { name: "Panel Encounter aktif" }));
    const tasks = () => within(screen.getByRole("region", { name: "Perlu dilengkapi" }));
    const taskName = "Periksa: Hasil pemeriksaan";
    const add = () => tasks().getByRole("button", { name: "Tambahkan " + taskName });
    fireEvent.change(textarea(), { target: { value: "Pertanyaan yang sedang diketik" } });
    fireEvent.click(add());
    fireEvent.click(tasks().getByRole("checkbox", { name: taskName }));
    expect(tasks().getByRole<HTMLInputElement>("checkbox", { name: taskName }).checked).toBe(true);
    expect(tasks().getAllByRole("checkbox")).toHaveLength(1);
    expect(tasks().queryByRole("button", { name: "Tambahkan " + taskName })).toBeNull();
    expect(textarea().value).toBe("Pertanyaan yang sedang diketik");

    fireEvent.click(screen.getByTitle("Encounter lain").closest("button")!);
    fireEvent.click(screen.getByRole("button", { name: "Panel Encounter aktif" }));
    expect(tasks().queryByRole("checkbox", { name: taskName })).toBeNull();
    expect(add()).toBeTruthy();

    cleanup();
    render(<WorkspaceApp principalId="user_test"/>);
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByTitle("Encounter pane").closest("button")!);
    expect(tasks().getByRole<HTMLInputElement>("checkbox", { name: taskName }).checked).toBe(true);
    fireEvent.click(tasks().getByRole("checkbox", { name: taskName }));
    expect(tasks().getByRole<HTMLInputElement>("checkbox", { name: taskName }).checked).toBe(false);
  });

  it("opens the report from chat in a compact sheet and reopens the overview from the header", async () => {
    viewport(true);
    await seeded([aadiMessage(analysis({ ...emptyCase(), chiefComplaint: "Batuk" }))]);
    const card = within(screen.getByLabelText("Percakapan Encounter")).getByRole("button", { name: /Analisis kasus/ });
    card.focus();
    fireEvent.click(card);
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("heading", { name: "LAPORAN ANALISIS KASUS KLINIS" })).toBeTruthy();
    expect(within(sheet).queryByRole("tab", { name: /Analisis kasus/ })).toBeNull();
    await act(async () => { fireEvent(sheet, new Event("cancel", { cancelable: true })); });
    expect(document.activeElement).toBe(card);
    fireEvent.click(screen.getByRole("button", { name: "Panel Encounter aktif" }));
    expect(within(screen.getByRole("dialog")).getByRole("region", { name: "Perlu dilengkapi" })).toBeTruthy();
  });

  it("offers a report of problematic output under an AADI answer, and under no local draft", async () => {
    await seeded([aadiMessage(analysis({ ...emptyCase(), chiefComplaint: "Batuk" }))]);
    fireEvent.click(within(screen.getByLabelText("Percakapan Encounter")).getByRole("button", { name: /Analisis kasus/ }));
    expect(screen.getByRole("button", { name: "Laporkan output bermasalah" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kembali ke Encounter aktif" }));
    expect(screen.queryByRole("button", { name: "Laporkan output bermasalah" })).toBeNull();
  });
});
