// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ChipRow } from "../../src/components/chip-row";
import { Composer } from "../../src/components/composer";
import { modes } from "../../src/lib/drafts";
import { chipLabel, chipShortlist } from "../../src/lib/studio";
import { initialWorkspace } from "../../src/lib/workspace";

const noop = () => undefined;
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); });
afterEach(cleanup);

const composerProps = (overrides: Partial<ComponentProps<typeof Composer>> = {}): ComponentProps<typeof Composer> => ({
  prompt: "", onPrompt: noop, mode: "question", onMode: noop, settings: initialWorkspace.settings, onModel: noop, context: "", onContext: noop, onScribe: noop,
  templates: [], favorites: [], templateKey: null, onTemplate: noop, onSubmit: noop, busy: false, ...overrides,
});

describe("chip row", () => {
  it("template chips carry a Template badge and AI chips an AI badge", () => {
    render(<ChipRow mode="question" busy={false} onChip={noop}/>);
    expect(screen.getByRole("button", { name: "Catatan Klinis (SOAP)" }).querySelector(".chip-kind")?.textContent).toBe("Template");
    expect(screen.getByRole("button", { name: "Diagnosis Banding (DDx)" }).querySelector(".chip-kind")?.textContent).toBe("AI");
  });

  it("renders the shortlist as one scrollable row and marks the active mode", () => {
    render(<ChipRow mode="ddx" busy={false} onChip={noop}/>);
    const chips = screen.getAllByRole("button");
    expect(chips.map((chip) => chip.querySelector("span")?.textContent)).toEqual(chipShortlist.map((id) => chipLabel(id)));
    expect(screen.getByRole("button", { name: "Diagnosis Banding (DDx)" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("group", { name: "Mode" }).classList.contains("chip-row")).toBe(true);
  });

  it("a chip reads Perbarui once the encounter already holds a document of that mode", () => {
    const encounter = { messages: [{ id: "m1", role: "assistant" as const, mode: "ddx" as const, content: "x", createdAt: "2026-11-04T00:00:00.000Z" }] };
    render(<ChipRow encounter={encounter} mode="question" busy={false} onChip={noop}/>);
    expect(screen.getByRole("button", { name: "Perbarui Diagnosis Banding (DDx)" })).toBeTruthy();
  });

  it("a chip prefills the composer with the mode's opening and never submits", () => {
    const onSubmit = vi.fn(), onPrompt = vi.fn(), onMode = vi.fn();
    render(<Composer {...composerProps({ onSubmit, onPrompt, onMode, prompt: "" })}/>);
    fireEvent.click(screen.getByRole("button", { name: "Catatan Klinis (SOAP)" }));
    expect(onMode).toHaveBeenCalledWith("clinic");
    expect(onPrompt).toHaveBeenCalledWith(modes.find((m) => m.id === "clinic")!.opening + "\n");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("chips are disabled while an analysis runs so a click cannot cancel or resend it", () => {
    render(<Composer {...composerProps({ busy: true, aadiEnabled: true })}/>);
    const chips = screen.getByRole("group", { name: "Mode" }).querySelectorAll("button");
    expect(chips).toHaveLength(chipShortlist.length);
    for (const chip of chips) expect((chip as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Mulai Scribe" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a chip keeps what the doctor typed: the opening goes in front, and a second chip swaps it", () => {
    const onPrompt = vi.fn();
    const { rerender } = render(<Composer {...composerProps({ onPrompt, prompt: "demam 3 hari" })}/>);
    fireEvent.click(screen.getByRole("button", { name: "Catatan Klinis (SOAP)" }));
    const soap = modes.find((m) => m.id === "clinic")!.opening;
    expect(onPrompt).toHaveBeenLastCalledWith(`${soap}\ndemam 3 hari`);
    rerender(<Composer {...composerProps({ onPrompt, prompt: `${soap}\ndemam 3 hari` })}/>);
    fireEvent.click(screen.getByRole("button", { name: "Diagnosis Banding (DDx)" }));
    expect(onPrompt).toHaveBeenLastCalledWith(`${modes.find((m) => m.id === "ddx")!.opening}\ndemam 3 hari`);
  });

  it("an active mode outside the shortlist leads the row as a pressed chip", () => {
    render(<ChipRow mode="icd10" busy={false} onChip={noop}/>);
    const chips = screen.getAllByRole("button");
    expect(chips).toHaveLength(chipShortlist.length + 1);
    expect(chips[0].querySelector("span")?.textContent).toBe("Pengodean Diagnosis (ICD-10)");
    expect(chips[0].getAttribute("aria-pressed")).toBe("true");
    expect(chips.slice(1).map((chip) => chip.querySelector("span")?.textContent)).toEqual(chipShortlist.map((id) => chipLabel(id)));
    expect(chips.slice(1).every((chip) => chip.getAttribute("aria-pressed") === "false")).toBe(true);
  });

  it("an active personal template leads the row by its name and unpresses its mode's chip", () => {
    const templates = [{ id: "t1", name: "QA SOAP pribadi", mode: "clinic" as const, sections: [], instructions: "" }];
    render(<ChipRow mode="clinic" templateKey="template:t1" templates={templates} busy={false} onChip={noop}/>);
    const chips = screen.getAllByRole("button");
    expect(chips[0].querySelector("span")?.textContent).toBe("QA SOAP pribadi");
    expect(chips[0].querySelector(".chip-kind")?.textContent).toBe("Template");
    expect(chips[0].getAttribute("aria-pressed")).toBe("true");
    expect(chips[0].getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "Catatan Klinis (SOAP)" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("Format keluaran shows only for template modes, where it changes the draft", () => {
    const { rerender } = render(<Composer {...composerProps({ mode: "question", aadiEnabled: true })}/>);
    expect(screen.queryByLabelText("Format keluaran")).toBeNull();
    rerender(<Composer {...composerProps({ mode: "clinic", aadiEnabled: false })}/>);
    expect(screen.getByLabelText("Format keluaran")).toBeTruthy();
  });

  it("sending is the one primary action; Mulai Scribe is secondary", () => {
    render(<Composer {...composerProps({ prompt: "demam 3 hari" })}/>);
    expect(screen.getByRole("button", { name: /Mulai Scribe/ }).classList.contains("primary")).toBe(false);
  });

  it("the slash picker names each mode's kind", () => {
    render(<Composer {...composerProps({ prompt: "/" })}/>);
    const picker = within(screen.getByRole("listbox", { name: "Pilih templat" }));
    expect(picker.getByRole("option", { name: /Catatan Klinis \(SOAP\)/ }).textContent).toContain("Template");
    expect(picker.getByRole("option", { name: /Diagnosis Banding \(DDx\)/ }).textContent).toContain("AI");
  });

  it("the slash picker lists every mode under Mode and personal templates under Templat pribadi", () => {
    const onTemplate = vi.fn();
    render(<Composer {...composerProps({ onTemplate, prompt: "/", templates: [{ id: "t1", name: "QA SOAP pribadi", mode: "clinic", sections: [], instructions: "" }] })}/>);
    const picker = within(screen.getByRole("listbox", { name: "Pilih templat" }));
    const modeGroup = within(picker.getByRole("group", { name: "Mode" }));
    expect(modeGroup.getAllByRole("option").map((option) => option.querySelector("strong")?.textContent)).toEqual([
      "Anamnesis (HPI)", "Catatan Klinis (SOAP)", "Diagnosis Banding (DDx)", "Asesmen dan Rencana (A&P)",
      "Catatan Scribe", "Pemeriksaan Penunjang", "Pengodean Diagnosis (ICD-10)", "Catatan Penyakit Kronis",
      "Pemantauan Klinis", "Ringkasan Kunjungan", "Edukasi Pasien", "Catatan Konsultasi Telepon",
      "Daftar Tugas Klinis", "Surat Rujukan", "Telaah Rujukan", "Serah Terima Klinis (SBAR)",
      "Pertanyaan Klinis (PICO)", "Persetujuan Penjaminan (Prior Authorization)",
    ]);
    expect(picker.getByRole("group", { name: "Templat pribadi" })).toBeTruthy();
    fireEvent.click(picker.getByRole("option", { name: /QA SOAP pribadi/ }));
    expect(onTemplate).toHaveBeenCalledWith("template:t1");
  });

  it("the slash picker puts favourites first and picking a mode strips the query", () => {
    const onMode = vi.fn(), onPrompt = vi.fn();
    render(<Composer {...composerProps({ onMode, onPrompt, prompt: "/", favorites: ["mode:handoff"] })}/>);
    const picker = within(screen.getByRole("listbox", { name: "Pilih templat" }));
    expect(picker.getAllByRole("group").map((group) => group.getAttribute("aria-label"))).toEqual(["Favorit", "Mode"]);
    fireEvent.click(picker.getAllByRole("option")[0]);
    expect(onMode).toHaveBeenCalledWith("handoff");
    expect(onPrompt).toHaveBeenCalledWith("");
  });

  it.each(["/cLiNiC", "/sOaP"])("filters slash results for %s and keeps matching favorites in saved order", (prompt) => {
    render(<Composer {...composerProps({
      prompt,
      templates: [{ id: "t1", name: "SOAP Clinic QA", mode: "clinic", sections: [], instructions: "" }],
      favorites: ["template:t1", "mode:ddx", "mode:clinic"],
    })}/>);

    const picker = within(screen.getByRole("listbox", { name: "Pilih templat" }));
    const groups = picker.getAllByRole("group");
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual(["Favorit", "Mode", "Templat pribadi"]);
    expect(groups.map((group) => within(group).getAllByRole("option").map((option) => option.querySelector("strong")?.textContent))).toEqual([
      ["SOAP Clinic QA", "Catatan Klinis (SOAP)"],
      ["Catatan Klinis (SOAP)"],
      ["SOAP Clinic QA"],
    ]);
  });

  it("arrow keys move through the slash picker and Enter picks, Escape closes it", () => {
    const onMode = vi.fn();
    render(<Composer {...composerProps({ onMode, prompt: "/" })}/>);
    const box = screen.getByLabelText("Pertanyaan atau catatan klinis");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    const second = within(screen.getByRole("listbox")).getAllByRole("option")[1];
    expect(second.getAttribute("aria-selected")).toBe("true");
    expect(box.getAttribute("aria-activedescendant")).toBe(second.id);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onMode).toHaveBeenCalledOnce();
    fireEvent.change(box, { target: { value: "/d" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("keeps the active slash option aligned with its row across groups", () => {
    const onTemplate = vi.fn(), onSubmit = vi.fn();
    render(<Composer {...composerProps({
      prompt: "/sOaP", onTemplate, onSubmit,
      templates: [
        { id: "first", name: "SOAP Pertama", mode: "clinic", sections: [], instructions: "" },
        { id: "second", name: "SOAP Kedua", mode: "clinic", sections: [], instructions: "" },
      ],
      favorites: ["template:first", "mode:clinic"],
    })}/>);

    const box = screen.getByRole("textbox", { name: "Pertanyaan atau catatan klinis" });
    const picker = within(screen.getByRole("listbox", { name: "Pilih templat" }));
    const order = [
      ...within(picker.getByRole("group", { name: "Favorit" })).getAllByRole("option"),
      within(picker.getByRole("group", { name: "Mode" })).getByRole("option", { name: /Catatan Klinis \(SOAP\)/ }),
      ...within(picker.getByRole("group", { name: "Templat pribadi" })).getAllByRole("option"),
    ];
    expect(order).toHaveLength(5);
    expect(new Set(order.map((option) => option.id)).size).toBe(order.length);
    expect(box.getAttribute("aria-activedescendant")).toBe(order[0].id);
    expect(picker.getByRole("option", { selected: true })).toBe(order[0]);

    for (const option of order.slice(1)) {
      fireEvent.keyDown(box, { key: "ArrowDown" });
      expect(box.getAttribute("aria-activedescendant")).toBe(option.id);
      expect(picker.getByRole("option", { selected: true })).toBe(option);
    }

    fireEvent.keyDown(box, { key: "Enter" });
    expect(onTemplate.mock.calls).toEqual([["template:second"]]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  describe.each([
    { action: "Enter", activate: (box: HTMLElement) => fireEvent.keyDown(box, { key: "Enter" }) },
    { action: "Buat draf", activate: () => fireEvent.click(screen.getByRole("button", { name: "Buat draf" })) },
  ])("slash picker via $action", ({ activate }) => {
    it("chooses the active template and clears the query without submitting a note", () => {
      const onTemplate = vi.fn(), onPrompt = vi.fn(), onSubmit = vi.fn();
      render(<Composer {...composerProps({
        prompt: "/qa-parity", onTemplate, onPrompt, onSubmit,
        templates: [
          { id: "first", name: "QA-Parity Pertama", mode: "clinic", sections: [], instructions: "" },
          { id: "second", name: "QA-Parity Kedua", mode: "clinic", sections: [], instructions: "" },
        ],
      })}/>);
      const box = screen.getByLabelText("Pertanyaan atau catatan klinis");
      fireEvent.keyDown(box, { key: "ArrowDown" });

      activate(box);

      expect(onTemplate.mock.calls).toEqual([["template:second"]]);
      expect(onPrompt.mock.calls).toEqual([[""]]);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.queryByRole("listbox", { name: "Pilih templat" })).toBeNull();
    });

    it("keeps the picker open without selecting or submitting when no option matches", () => {
      const onChoose = vi.fn(), onPrompt = vi.fn(), onSubmit = vi.fn();
      render(<Composer {...composerProps({
        prompt: "/zz-parity-no-match", onMode: onChoose, onTemplate: onChoose, onPrompt, onSubmit,
      })}/>);

      activate(screen.getByLabelText("Pertanyaan atau catatan klinis"));

      const picker = within(screen.getByRole("listbox", { name: "Pilih templat" }));
      expect(picker.getByText("Tidak ada templat yang cocok.")).toBeTruthy();
      expect(onChoose).not.toHaveBeenCalled();
      expect(onPrompt).not.toHaveBeenCalled();
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  it("no intent tabs, quick-action label, Templat lain or slash hint remain", () => {
    render(<Composer {...composerProps({})}/>);
    for (const text of ["Analisis", "Dokumentasi", "Rencana", "Komunikasi", "Tindakan cepat", "Templat lain", "/ untuk templat"]) expect(screen.queryByText(text)).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Mode atau templat" })).toBeNull();
  });

  it("Mulai Scribe opens the scribe dialog; the composer has no vitals strip or toggle (Gaffer, 2026-11-04)", () => {
    const onScribe = vi.fn();
    render(<Composer {...composerProps({ onScribe, aadiEnabled: true })}/>);
    fireEvent.click(screen.getByRole("button", { name: "Mulai Scribe" }));
    expect(onScribe).toHaveBeenCalledOnce();
    expect(screen.queryByRole("group", { name: "Usia, jenis kelamin, dan tanda vital" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Usia dan tanda vital" })).toBeNull();
  });
});
