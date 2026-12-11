import Link from "next/link";
import type { ProcedureRecord } from "@/data/procedures";

const actions = [
  ["Checklists", "procedures?view=checklists", "M3 6l2 2 4-5M3 16l2 2 4-5M12 6h9M12 16h9"],
  ["Procedures", "procedures?view=routine", "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"],
  ["Documents", "documents", "M3 6h7l2 2h9v12H3zM3 12h18"],
  ["Upload PDF", "documents?view=upload", "M12 15V3m-6 6 6-6 6 6M3 15v5h18v-5"],
];

export function RunList({ assetId, items }: { assetId: string; items: ProcedureRecord[] }) {
  return <div className="run-list">{items.map(item =>
    <Link key={item.id} href={`/assets/${assetId}/procedures/${item.id}/run`}>
      <span>{item.title}<small>{item.steps.length} {item.steps.length === 1 ? "step" : "steps"}</small></span>
      <strong>{item.procedureType === "checklist" ? "Start" : "Open"} ›</strong>
    </Link>
  )}</div>;
}

export function OnboardHome({ assetId, name, procedures }: { assetId: string; name: string; procedures: ProcedureRecord[] }) {
  const base = `/assets/${assetId}`;
  const lists = procedures.filter(item => item.procedureType === "checklist");
  const priority = [/pre.departure/i, /pre.dock/i, /post.passage/i, /leaving the boat/i];
  const rank = (item: ProcedureRecord) => priority.findIndex(pattern => pattern.test(item.title));
  const shortcuts = lists.filter(item => rank(item) >= 0).sort((a,b) => rank(a) - rank(b)).slice(0,4);
  return <main className="onboard">
    <h1>{name}</h1>
    <Link className="distress-link" href={`${base}/procedures?view=emergency`}>Emergency procedures <span aria-hidden="true">›</span></Link>
    <nav className="onboard-grid" aria-label="Onboard tasks">
      {actions.map(([label, path, icon]) => <Link key={path} href={`${base}/${path}`}>
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d={icon}/></svg>
        {label}
      </Link>)}
    </nav>
    {lists.length > 0 && <section>
      <h2>Quick start</h2>
      <RunList assetId={assetId} items={shortcuts.length ? shortcuts : lists.slice(0,4)} />
    </section>}
    <nav className="onboard-links" aria-label="Planning and conversation">
      <a href="https://chatgpt.com/" target="_blank" rel="noreferrer">Open ChatGPT ›</a>
      <Link href="/sail/manage">Sail Far Better ›</Link>
    </nav>
  </main>;
}
