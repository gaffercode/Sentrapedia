// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { EncounterOverview } from "../../src/components/encounter-overview";
import { emptyCase, type AadiResult } from "../../src/lib/aadi/contract";
import { aadiMessage } from "../../src/lib/aadi/presentation";
import { initialWorkspace, type Encounter, type Patient, type Workspace } from "../../src/lib/workspace";

afterEach(cleanup);

const result: AadiResult = { contractVersion: "1", status: "ok", differential: { likely: [{ icd10: "J00", label: "Diagnosis sintetis", confidenceTier: "low" }], alternatives: [], cannotMiss: [] }, evidence: [], missingInformation: [], nextBestActions: [{ kind: "exam", item: "Foto toraks", reason: "" }, { kind: "question", item: "Durasi batuk", reason: "" }, { kind: "test", item: "Darah rutin", reason: "" }], disposition: null, unfilled: [], meta: { version: "test", model: "mock", costUsd: null } };
const analysis = { case: { ...emptyCase(), chiefComplaint: "Batuk" }, result, traceId: "t", createdAt: "2026-10-21T05:00:00.000Z" };
const document = aadiMessage(analysis);
const patient: Patient = { id: "p1", name: "Budi Santoso", age: "42", sex: "Male", notes: "Alergi: Penisilin" };
const encounter = (over: Partial<Encounter> = {}): Encounter => ({ id: "e1", patientId: "p1", title: "Batuk 3 hari", createdAt: "2026-10-21T04:00:00.000Z", messages: [document], context: "Keluhan utama: Batuk berdahak", ...over });
const props = (current: Encounter, linked?: Patient) => {
  const state: Workspace = { ...initialWorkspace, patients: linked ? [linked] : [], encounters: [current], activeEncounterId: current.id };
  return { state, encounter: current, patient: linked, onContext: vi.fn(), onPatient: vi.fn(), onSelect: vi.fn(), onTasksChange: vi.fn() };
};
const block = (name: string) => screen.getByRole("region", { name });

describe("EncounterOverview", () => {
  it("puts the checklist first and adds only the chosen suggestion", () => {
    const p = props(encounter(), patient);
    render(<EncounterOverview {...p}/>);
    expect(screen.getAllByRole("heading", { level: 3 })[0].textContent).toBe("Perlu dilengkapi");
    expect(within(block("Timeline")).getByText("Batuk 3 hari")).toBeTruthy();
    expect(within(block("Ringkasan sumber")).getByText("Batuk berdahak")).toBeTruthy();
    fireEvent.click(within(block("Ringkasan sumber")).getByRole("button", { name: /Edit konteks/ }));
    expect(p.onContext).toHaveBeenCalled();
    expect(within(block("Pasien")).getByText("Budi Santoso")).toBeTruthy();
    fireEvent.click(within(block("Pasien")).getByRole("button", { name: /Edit detail pasien/i }));
    expect(p.onPatient).toHaveBeenCalled();
    const tasks = block("Perlu dilengkapi");
    expect(within(tasks).getByText("Periksa: Foto toraks")).toBeTruthy();
    expect(within(tasks).getByText("Tanyakan: Durasi batuk")).toBeTruthy();
    expect(within(tasks).getByText("Pemeriksaan penunjang: Darah rutin")).toBeTruthy();
    fireEvent.click(within(tasks).getByRole("button", { name: "Tambahkan Periksa: Foto toraks" }));
    expect(p.onTasksChange).toHaveBeenCalledWith([{ id: expect.any(String), text: "Periksa: Foto toraks", done: false }]);
    expect(screen.getByText("Tersimpan di browser")).toBeTruthy();
    fireEvent.click(within(block("Timeline")).getByRole("button", { name: /Batuk 3 hari/ }));
    expect(p.onSelect).toHaveBeenCalledWith("e1");
  });

  it("uses the last valid assistant analysis by message order for suggestions", () => {
    const earlier = aadiMessage({
      ...analysis,
      traceId: "earlier",
      createdAt: "2026-10-22T05:00:00.000Z",
      result: { ...result, nextBestActions: [{ kind: "question", item: "Tugas lama", reason: "" }] },
    });
    const current = encounter({ messages: [
      earlier,
      document,
      { ...document, id: "local", mode: "clinic", content: "# Draf lokal", sourceText: undefined },
      { ...document, id: "malformed", sourceText: "{" },
      { ...earlier, id: "user", role: "user" },
    ] });
    const p = props(current, patient);
    render(<EncounterOverview {...p}/>);

    const tasks = within(block("Perlu dilengkapi"));
    const lines = ["Periksa: Foto toraks", "Tanyakan: Durasi batuk", "Pemeriksaan penunjang: Darah rutin"];
    expect(tasks.getAllByRole("button").map((item) => item.getAttribute("aria-label"))).toEqual(lines.map((line) => "Tambahkan " + line));
    expect(tasks.queryByRole("checkbox")).toBeNull();
  });

  it("shows no task draft when the last valid analysis has no next actions", () => {
    const empty = aadiMessage({
      ...analysis,
      traceId: "no-actions",
      result: { ...result, nextBestActions: [] },
    });
    render(<EncounterOverview {...props(encounter({ messages: [document, empty] }), patient)}/>);

    const tasks = within(block("Perlu dilengkapi"));
    expect(tasks.getByText("Belum ada tugas.")).toBeTruthy();
    expect(tasks.queryByRole("list")).toBeNull();
    expect(tasks.queryByRole("button")).toBeNull();
  });

  it("shows the review status of non-analysis Timeline documents and leaves AADI in the chat", () => {
    const current = encounter({ messages: [
      { ...document, sourceText: undefined, content: "# Dokumen lokal", id: "legacy", reviewStatus: undefined },
      { ...document, sourceText: undefined, content: "# Dokumen lokal", id: "draft", reviewStatus: "draft" },
      { ...document, sourceText: undefined, content: "# Dokumen lokal", id: "reviewed", reviewStatus: "reviewed" },
      { ...document, sourceText: undefined, content: "# Dokumen lokal", id: "final", reviewStatus: "final" },
      document,
    ] });
    render(<EncounterOverview {...props(current, patient)}/>);

    expect(within(block("Timeline")).queryByText(/LAPORAN ANALISIS KASUS/i)).toBeNull();
    const statuses = within(block("Timeline")).getAllByText(/WIB · (Draf|Ditinjau|Final)$/);
    expect(statuses.map((status) => status.textContent?.split(" · ").at(-1))).toEqual(["Draf", "Draf", "Ditinjau", "Final"]);
  });

  it("shows the link control when the encounter has no patient", () => {
    const p = props(encounter({ patientId: null }));
    render(<EncounterOverview {...p}/>);
    fireEvent.click(within(block("Pasien")).getByRole("button", { name: "Hubungkan Pasien" }));
    expect(p.onPatient).toHaveBeenCalled();
  });

  it("says there are no tasks until an analysis with next actions exists", () => {
    render(<EncounterOverview {...props(encounter({ messages: [] }), patient)}/>);
    expect(within(block("Perlu dilengkapi")).getByText("Belum ada tugas.")).toBeTruthy();
    expect(within(block("Perlu dilengkapi")).queryByRole("button")).toBeNull();
  });
});
