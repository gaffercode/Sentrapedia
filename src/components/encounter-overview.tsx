"use client";

import { ArrowUpRight, FileText, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { hasAadiSource, storedCase, taskSuggestionsFrom } from "../lib/aadi/presentation";
import { contextFacts, encounterTimeline, workspaceDate } from "../lib/studio";
import { reviewStatusLabel } from "../lib/ui-labels";
import { newId, type Encounter, type Patient, type Workspace } from "../lib/workspace";
import { taskLimit, taskTextLimit, type WorkTask } from "../lib/workflow";
import { PatientAvatar } from "./patient-avatar";

const block = (title: string, children: ReactNode, action?: ReactNode) => <section className="overview-block" aria-label={title}>
  <div className="panel-section-heading"><h3>{title}</h3>{action}</div>{children}
</section>;

function latestTaskSuggestions(messages: Encounter["messages"]): string[] {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.role !== "assistant") continue;
    const analysis = storedCase(message);
    if (analysis) return taskSuggestionsFrom(analysis.result);
  }
  return [];
}

// Saved encounter tasks and suggestions from the latest valid analysis.
export function EncounterOverview({ state, encounter, patient, onContext, onPatient, onSelect, onTasksChange, syncState = "off" }: { state: Workspace; encounter: Encounter; patient?: Patient; onContext: () => void; onPatient: () => void; onSelect: (id: string) => void; onTasksChange: (tasks: WorkTask[]) => void; syncState?: "off" | "ready" }) {
  const timeline = encounterTimeline(state.encounters, encounter);
  const facts = contextFacts(encounter.context, patient?.notes ?? "").filter((fact) => fact.values.length);
  const tasks = encounter.tasks ?? [];
  const suggestions = [...new Set(latestTaskSuggestions(encounter.messages))].filter((suggestion) => !tasks.some((task) => task.text === suggestion));
  const openTasks = tasks.filter((task) => !task.done).length;
  const atCapacity = tasks.length >= taskLimit;
  const details = patient && [patient.age && `${patient.age} tahun`, patient.sex !== "Not specified" && patient.sex].filter(Boolean).join(" · ");
  return <div className="encounter-overview">
    {block("Perlu dilengkapi", <>
      {tasks.length > 0
        ? <ul className="task-draft">{tasks.map((task) => <li key={task.id}><label className="draft-task">
          <input type="checkbox" checked={task.done} onChange={(event) => onTasksChange(tasks.map((item) => item.id === task.id ? { ...item, done: event.target.checked } : item))}/>
          <span>{task.text}</span>
        </label></li>)}</ul>
        : <p className="panel-empty">Belum ada tugas.</p>}
      {suggestions.length > 0 && <>
        <h4 className="task-suggestions-heading">Saran AADI</h4>
        {atCapacity && <p className="panel-caption">Batas {taskLimit} tugas tercapai.</p>}
        <ul className="task-draft">{suggestions.map((suggestion) => <li className="task-suggestion" key={suggestion}>
          <span>{suggestion}</span>
          <button type="button" className="text-button" aria-label={`Tambahkan ${suggestion}`} disabled={atCapacity || suggestion.length > taskTextLimit} onClick={() => onTasksChange([...tasks, { id: newId(), text: suggestion, done: false }])}><Plus size={14}/> Tambah</button>
        </li>)}</ul>
      </>}
    </>, tasks.length > 0 ? <span className="panel-caption task-count">{openTasks} terbuka</span> : undefined)}
    {block("Timeline", <>
      <p className="panel-caption">{patient ? "Hanya Encounter Pasien ini." : "Encounter tanpa Pasien ditampilkan terpisah."} Waktu penyimpanan dalam WIB.</p>
      <ol className="encounter-timeline">{timeline.map((item) => { const documents = item.messages.filter((message) => message.role === "assistant" && !hasAadiSource(message)); return <li key={item.id} className={item.id === encounter.id ? "current" : ""}><button type="button" className="timeline-encounter" aria-current={item.id === encounter.id ? "true" : undefined} onClick={() => onSelect(item.id)}><small>{workspaceDate(item.createdAt)}</small><strong>{item.title}</strong><span>{documents.length} dokumen {item.id === encounter.id && "· Aktif"}</span></button>{documents.map((document) => <div className="timeline-document" key={document.id}><FileText size={13}/><div><span>{document.content.split("\n")[0].replace(/^#+\s*/, "")}</span><small>{workspaceDate(document.createdAt)} · {reviewStatusLabel(document.reviewStatus)}</small></div></div>)}</li>; })}</ol>
    </>)}
    {block("Ringkasan sumber", <>
      <p className="panel-caption">Dari label pada konteks dan catatan Pasien.</p>
      {facts.length ? <dl className="context-facts">{facts.map((fact) => <div key={fact.key}><dt>{fact.label}</dt><dd>{fact.values.map((value) => <div key={value.source}><p>{value.text}</p><small>{value.source}</small></div>)}</dd></div>)}</dl> : <p className="panel-empty">Belum ada konteks.</p>}
      {!!encounter.context && <details className="context-original"><summary>Konteks Encounter asli</summary><pre>{encounter.context}</pre></details>}
      {!!patient?.notes && <details className="context-original"><summary>Catatan Pasien asli</summary><pre>{patient.notes}</pre></details>}
    </>, <button type="button" className="text-button" onClick={onContext}>Edit konteks <ArrowUpRight size={13}/></button>)}
    {block("Pasien", patient
      ? <div className="patient-summary"><span className="patient-symbol"><PatientAvatar sex={patient.sex} size={22}/></span><div><strong>{patient.name}</strong>{details && <small>{details}</small>}</div></div>
      : <p className="panel-empty">Encounter ini belum terhubung dengan Pasien.</p>,
    <button type="button" className="text-button" onClick={onPatient}>{patient ? "Edit detail Pasien" : "Hubungkan Pasien"} <ArrowUpRight size={13}/></button>)}
    <footer className="panel-footnote"><span className="local-dot"/> Tersimpan di browser{syncState === "ready" && " · Sinkronisasi server aktif"}</footer>
  </div>;
}
