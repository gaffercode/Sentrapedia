"use client";

import { ArrowLeft, ClipboardCopy, Copy, Download, History, PanelRightClose, Printer } from "lucide-react";
import { useState, type ReactNode } from "react";
import { modes } from "../lib/drafts";
import { documentDisplayTitle, workspaceDate, workspaceTime } from "../lib/studio";
import { reviewStatusLabel } from "../lib/ui-labels";
import type { Encounter, Message, ReviewStatus, WorkspaceAction } from "../lib/workspace";
import { reviewComplete } from "../lib/workflow";
import { diagnosisContent, hasAadiSource, type PcareCopy } from "../lib/aadi/presentation";
import { copyPaneText, paneDocuments } from "../lib/document-pane";
import { DocumentStudio } from "./document-studio";
import { HistoryPanel, ReviewPanel } from "./document-workflow";
import { useMenu } from "./use-menu";

export interface PaneTools { onCopy: (m: Message) => void; onDownload: (m: Message) => void; onPrint: (m: Message) => void; pcare: (m: Message) => PcareCopy[] }

// A tab names the kind of document (an AADI analysis whatever mode sent it); the head carries the document's own title.
const label = (m: Message) => hasAadiSource(m) ? "Analisis kasus" : modes.find((mode) => mode.id === m.mode)?.label ?? "Dokumen";

interface MenuItem { key: string; label: ReactNode; ariaLabel?: string; title?: string; onChoose: () => void }
function PaneMenu({ trigger, name, items }: { trigger: ReactNode; name: string; items: MenuItem[] }) {
  const { open, setOpen, root, trigger: button, move, leave, choose } = useMenu();
  return <div className="pane-menu" ref={root} onBlur={leave}>
    <button ref={button} type="button" className="text-button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{trigger}</button>
    {open && <div role="menu" aria-label={name} onKeyDown={move}>{items.map((item) => <button type="button" role="menuitem" key={item.key} title={item.title} aria-label={item.ariaLabel} onClick={() => choose(item.onChoose)}>{item.label}</button>)}</div>}
  </div>;
}

// Encounter overview beside the chat, with up to two document tabs before "Lainnya".
// drafts: unsaved edits by message id, kept by the workspace so a tab switch, collapse or closed sheet loses nothing.
export function DocumentPane({ encounter, activeId, onActive, overview, tools, onClose, dispatch, onToast, drafts, onDraft }: { encounter: Encounter; activeId: string | "overview"; onActive: (id: string | "overview") => void; overview: ReactNode; tools: PaneTools; onClose: () => void; dispatch: (a: WorkspaceAction) => void; onToast: (t: string, tone?: "error") => void; drafts: ReadonlyMap<string, string>; onDraft: (id: string, text: string | null) => void }) {
  const [panel, setPanel] = useState<"history" | "review" | null>(null);
  const documents = paneDocuments(encounter);
  const active = documents.find((message) => message.id === activeId);
  const isReport = Boolean(active && hasAadiSource(active));
  const tabs = documents.filter((message) => !hasAadiSource(message));
  // A tab chosen from the menu takes the second slot.
  const shown = active && tabs.indexOf(active) >= 2 ? [tabs[0], active] : tabs.slice(0, 2);
  const more = tabs.filter((message) => !shown.includes(message));
  const pcare = active ? tools.pcare(active) : [];
  const activeContent = active ? diagnosisContent(active) : "";
  const status = active?.reviewStatus ?? "draft";
  const isReviewComplete = active ? reviewComplete(active.reviewItems) : false;
  const ref = active && { encounterId: encounter.id, messageId: active.id };
  function select(id: string | "overview") { setPanel(null); onActive(id); }
  const tab = (id: string, label: string, at?: string) => <button type="button" role="tab" key={id} id={`pane-tab-${id}`} aria-selected={(active?.id ?? "overview") === id} aria-controls="pane-body" onClick={() => select(id)}><span>{label}</span>{at && <small>{at}</small>}</button>;
  return <section className="document-pane" aria-label="Panel dokumen">
    {isReport
      ? <div className="pane-tabs"><button type="button" className="text-button pane-report-back" onClick={() => select("overview")}><ArrowLeft size={15}/> Kembali ke Encounter aktif</button></div>
      : <div className="pane-tabs">
        <div role="tablist" aria-label="Dokumen encounter">{tab("overview", "Encounter aktif")}{shown.map((m) => tab(m.id, label(m), workspaceTime(m.createdAt)))}</div>
        {more.length > 0 && <PaneMenu trigger={`Lainnya +${more.length}`} name="Dokumen lainnya" items={more.map((m) => ({ key: m.id, label: <><span>{label(m)}</span> <small>{workspaceTime(m.createdAt)}</small></>, onChoose: () => select(m.id) }))}/>}
      </div>}
    <div className="pane-tools" role="toolbar" aria-label="Alat dokumen">
      {active && <>
        <button type="button" className="icon-button" aria-label="Riwayat versi" title="Riwayat versi" aria-pressed={panel === "history"} onClick={() => setPanel(panel === "history" ? null : "history")}><History size={15}/></button>
        <button type="button" className="icon-button" aria-label="Salin" title="Salin" onClick={() => tools.onCopy(active)}><Copy size={15}/></button>
        {pcare.length > 0 && <PaneMenu trigger={<><ClipboardCopy size={14}/>Salin ke P-Care</>} name="Salin ke P-Care" items={pcare.map((item) => ({ key: item.field + item.label, label: item.label, title: item.value, ariaLabel: item.name ? `Salin ${item.value} — ${item.name} ke ${item.field} P-Care (kandidat, belum terkonfirmasi)` : `Salin ${item.label} ke ${item.field} P-Care`, onChoose: () => void copyPaneText(() => item.value, item.done, onToast) }))}/>}
        <button type="button" className="icon-button" aria-label="Cetak" title="Cetak" onClick={() => tools.onPrint(active)}><Printer size={15}/></button>
        <button type="button" className="icon-button" aria-label="Unduh" title="Unduh" onClick={() => tools.onDownload(active)}><Download size={15}/></button>
      </>}
      <button type="button" className="icon-button pane-collapse" aria-label="Tutup panel dokumen" title="Tutup panel dokumen" onClick={onClose}><PanelRightClose size={15}/></button>
    </div>
    <div className="pane-body" role={isReport ? "region" : "tabpanel"} id="pane-body" aria-labelledby={isReport ? "pane-report-title" : `pane-tab-${active?.id ?? "overview"}`}>
      {active && ref ? <>
        <header className="document-head">
          <div><h2 id={isReport ? "pane-report-title" : undefined}>{documentDisplayTitle(activeContent) || label(active)}</h2><span>{workspaceDate(active.createdAt)}</span></div>
          <label className="review-control"><span>Status</span><select aria-label="Status dokumen" value={status} onChange={(event) => dispatch({ type: "message.review", ...ref, status: event.target.value as ReviewStatus })}><option value="draft">{reviewStatusLabel("draft")}</option><option value="reviewed" disabled={!isReviewComplete}>{reviewStatusLabel("reviewed")}</option><option value="final" disabled={status === "draft" || !isReviewComplete}>{reviewStatusLabel("final")}</option></select></label>
          <button type="button" className="text-button" aria-pressed={panel === "review"} onClick={() => setPanel(panel === "review" ? null : "review")}>Peninjauan</button>
        </header>
        {/* Ditinjau stays locked until the required review marks are ticked; say so instead of a silently disabled option (UI audit #6). */}
        {status === "draft" && !isReviewComplete && panel !== "review" && <p className="panel-caption review-hint">Centang semua item wajib di Peninjauan untuk menandai Ditinjau. <button type="button" className="text-button" onClick={() => setPanel("review")}>Buka Peninjauan</button></p>}
        {panel === "history" && <HistoryPanel message={active} encounterId={encounter.id} dispatch={dispatch}/>}
        {/* "Lihat bagian" goes to that section's heading in the body below. */}
        {panel === "review" && <ReviewPanel message={{ ...active, content: activeContent }} encounterId={encounter.id} dispatch={dispatch} onNavigate={(target) => { setPanel(null); requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>(".pane-body h3")].find((heading) => heading.textContent === target)?.scrollIntoView({ block: "start" })); }}/>}
        <DocumentStudio key={active.id} message={active} onEdit={(content) => dispatch({ type: "message.edit", ...ref, content })} draft={drafts.get(active.id)} onDraft={(text) => onDraft(active.id, text)}/>
      </> : overview}
    </div>
  </section>;
}
