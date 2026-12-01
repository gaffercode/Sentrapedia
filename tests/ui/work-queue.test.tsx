// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { WorkQueue } from "../../src/components/work-queue";
import { initialWorkspace, type Encounter, type Message, type Workspace } from "../../src/lib/workspace";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
});
afterEach(cleanup);

const at = "2026-10-21T05:00:00.000Z";
const message = (id: string, fields: Partial<Message> = {}): Message => ({
  id, role: "assistant", mode: "clinic", content: "Catatan sintetis", createdAt: at, ...fields,
});
const encounter = (title: string, messages: Message[]): Encounter => ({
  id: title, title, patientId: null, context: "", createdAt: at, messages,
});

it("counts assistant documents and shows the status of the last one in message order", () => {
  const userMessage = message("user", { role: "user" });
  const trailingUser = message("trailing-user", { role: "user" });
  const reviewed = message("reviewed", { reviewStatus: "reviewed", createdAt: "2026-10-20T05:00:00.000Z" });
  const final = message("final", { reviewStatus: "final" });
  const legacy = message("legacy");
  const state = { ...initialWorkspace, encounters: [
    encounter("Dokumen lama", [final, legacy, userMessage]),
    encounter("Dokumen ditinjau", [final, userMessage, reviewed, trailingUser]),
    encounter("Dokumen final", [reviewed, final, userMessage]),
    encounter("Hanya pesan pengguna", [userMessage]),
  ] };
  render(<WorkQueue state={state} dispatch={vi.fn()} onSelect={vi.fn()} onClose={vi.fn()}/>);

  const queue = within(screen.getByRole("dialog", { name: "Antrean kerja" }));
  const checks = [
    ["Dokumen lama", "2 draf · Draf"],
    ["Dokumen ditinjau", "2 draf · Ditinjau"],
    ["Dokumen final", "2 draf · Final"],
    ["Hanya pesan pengguna", "0 draf · Belum ada dokumen"],
  ];
  for (const [title, summary] of checks) {
    const card = queue.getByRole("button", { name: title }).closest("article");
    expect(card).not.toBeNull();
    expect(within(card!).getByText(summary)).toBeTruthy();
  }
});

it("keeps the queue columns in order with matching card counts as filters change", () => {
  const patient = { id: "patient", name: "Pasien uji", age: "", sex: "", notes: "" };
  const state: Workspace = { ...initialWorkspace, patients: [patient], encounters: [
    { ...encounter("Kunjungan lama", []), patientId: patient.id, workStatus: "active" },
    { ...encounter("Kontrol terbaru", []), workStatus: "active", updatedAt: "2026-10-22T05:00:00.000Z" },
    { ...encounter("Kontrol tersemat", []), pinned: true, createdAt: "2026-10-20T05:00:00.000Z" },
    { ...encounter("Kontrol ditinjau", []), patientId: patient.id, workStatus: "review" },
    { ...encounter("Kunjungan selesai", []), workStatus: "done" },
  ] };
  render(<WorkQueue state={state} dispatch={vi.fn()} onSelect={vi.fn()} onClose={vi.fn()}/>);

  const queue = within(screen.getByRole("dialog", { name: "Antrean kerja" }));
  function expectColumn(label: string, titles: string[]) {
    const heading = queue.getByRole("heading", { name: label + " " + titles.length });
    const column = within(heading.closest("section")!);
    const orderedCards = titles.map((name) => column.getByRole("button", { name }).closest("article"));
    expect(column.queryAllByRole("article")).toEqual(orderedCards);
    if (titles.length === 0) {
      expect(column.getByText("Belum ada pekerjaan.")).toBeTruthy();
    } else {
      expect(column.queryByText("Belum ada pekerjaan.")).toBeNull();
    }
  }

  expect(queue.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
    "Sedang dikerjakan 3", "Perlu ditinjau 1", "Selesai 1",
  ]);
  expectColumn("Sedang dikerjakan", ["Kontrol tersemat", "Kontrol terbaru", "Kunjungan lama"]);
  expectColumn("Perlu ditinjau", ["Kontrol ditinjau"]);
  expectColumn("Selesai", ["Kunjungan selesai"]);

  fireEvent.change(queue.getByRole("textbox", { name: "Cari antrean" }), { target: { value: "kontrol" } });
  expectColumn("Sedang dikerjakan", ["Kontrol tersemat", "Kontrol terbaru"]);
  expectColumn("Perlu ditinjau", ["Kontrol ditinjau"]);
  expectColumn("Selesai", []);

  fireEvent.change(queue.getByRole("combobox", { name: "Filter Pasien antrean" }), { target: { value: patient.id } });
  expectColumn("Sedang dikerjakan", []);
  expectColumn("Perlu ditinjau", ["Kontrol ditinjau"]);
  expectColumn("Selesai", []);
});
