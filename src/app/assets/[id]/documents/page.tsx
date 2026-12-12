import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/auth";
import { AssetAppHeader } from "@/components/asset-app-header";
import { DocumentUploadPanel } from "@/components/document-upload-panel";
import { DocumentInboxProcessor } from "@/components/document-inbox-processor";
import { DocumentUrlImportForm } from "@/components/document-url-import-form";
import { GoogleDriveInboxPanel } from "@/components/google-drive-inbox-panel";
import { getAsset } from "@/data/assets";
import { getDocumentsForAsset } from "@/data/documents";
import { googleDriveConfigured } from "@/data/google-drive";

export const dynamic = "force-dynamic";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function status(document: Awaited<ReturnType<typeof getDocumentsForAsset>>[number]) {
  if (document.extractionError) return "Needs attention · extraction failed";
  if (document.extractedAt) return `Ready · ${document.pageCount ?? 0} pages`;
  return "Needs processing";
}

export default async function DocumentsPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; view?: string; q?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  const asset = await getAsset(id, session.user.id);
  if (!asset) notFound();
  const all = await getDocumentsForAsset(id, session.user.id);
  const term = typeof query.q === "string" ? query.q.trim().toLowerCase() : "";
  const documents = all.filter(doc => [doc.title, doc.originalFilename].some(value => value?.toLowerCase().includes(term)));
  const upload = query.view === "upload";
  const inbox = documents.filter((document) => !document.extractedAt || document.extractionError);
  const ready = documents.filter((document) => document.extractedAt && !document.extractionError);

  return (
    <div className="app-shell">
      <AssetAppHeader assetId={id} assetName={asset.name} email={session.user.email} />
      <main className="page-wrap detail-wrap">
        <h1>{upload ? "Upload PDF" : "Documents"}</h1>
        <nav className="task-tabs" aria-label="Documents">
          <Link href={`/assets/${id}/documents`} aria-current={!upload ? "page" : undefined}>Find a document</Link>
          <Link href={`/assets/${id}/documents?view=upload`} aria-current={upload ? "page" : undefined}>Upload PDF</Link>
        </nav>
        {upload ? <DocumentUploadPanel assetId={id} /> :
          <form className="vault-find" key={term} method="get">
            <input type="search" aria-label="Title or filename" placeholder="Title or filename" name="q" defaultValue={query.q} />
            <button className="primary-button" type="submit">Find</button>
          </form>}
        {term && <p>{documents.length} matches · <Link href={`/assets/${id}/documents`}>Clear search</Link></p>}
        <p className="muted">After uploading, choose Review and process, then Extract text. Once indexed, the manual is searchable in ChatGPT with Far Better Manuals enabled.</p>
        {query.saved === "deleted" ? <p className="write-result success">✓ Document deleted. The vault and search index have been updated.</p> : null}

        {upload && <details className="editor-card"><summary>Import from Google Drive or a web link</summary>
        <section className="editor-card add-system">
          <div className="section-heading">
            <p className="eyebrow">Recommended capture workflow</p>
            <h2>Scan to Google Drive</h2>
            <p>Use your phone’s document scanner and save complete documents as PDFs in a Google Drive folder named <strong>Ernest Inbox</strong>. Accept Google’s suggested filename if it is useful—there is no need to rename or organize files for Ernest.</p>
          </div>
          <ol>
            <li>Scan the complete document as one PDF.</li>
            <li>Save it to <strong>Google Drive → Ernest Inbox</strong>.</li>
            <li>Keep Google’s suggested filename or use your own.</li>
            <li>Use <strong>Import new documents</strong> here once Drive is connected.</li>
          </ol>
          <p className="asset-summary">Drive is the intake tray, not Ernest’s filing cabinet. Imported originals are preserved in Ernest’s private storage; Ernest will catalog and retrieve them without requiring a folder hierarchy.</p>
          <GoogleDriveInboxPanel assetId={id} configured={googleDriveConfigured()} />
        </section>

          <DocumentUrlImportForm assetId={id} />
        </details>}
        {!term && inbox.length > 0 && (
        <section className="editor-card add-system">
          <DocumentInboxProcessor assetId={id} waiting={inbox.filter((document) => !document.extractionError).length} />
        </section>

        )}
        <section className="systems-section">
          <div className="section-heading"><p className="eyebrow">Inbox</p><h2>Needs processing or review</h2><p>{inbox.length ? `${inbox.length} document${inbox.length === 1 ? "" : "s"} waiting.` : "Nothing is waiting."}</p></div>
          {inbox.length === 0 ? <p className="empty-log">No pending documents.</p> : <div className="log-list">
            {inbox.map((document) => <article className="log-entry vault-inbox-entry" key={document.id}>
              <div className="log-entry-meta"><span>{document.extractionError ? "NEEDS ATTENTION" : "NEW · NEEDS PROCESSING"}</span><time dateTime={document.createdAt.toISOString()}>{document.createdAt.toLocaleString()}</time></div>
              <h3><Link href={`/assets/${id}/documents/${document.id}`}>{document.title}</Link></h3>
              <p>{document.originalFilename}</p>
              <small>{formatBytes(document.sizeBytes)} · {status(document)}</small>
              <p><a href={`/assets/${id}/documents/${document.id}/original`} target="_blank" rel="noreferrer">Open preserved original ↗</a></p>
              <Link className="edit-asset-link" href={`/assets/${id}/documents/${document.id}`}>{document.extractionError ? "Review problem →" : "Process document →"}</Link>
            </article>)}
          </div>}
        </section>

        <section className="systems-section">
          <div className="section-heading"><p className="eyebrow">Searchable on this site</p><h2>Processed documents</h2><p>{ready.length} searchable source{ready.length === 1 ? "" : "s"}.</p></div>
          {ready.length === 0 ? <p className="empty-log">No processed documents to show.</p> : <div className="log-list">
            {ready.map((document) => <article className="log-entry" key={document.id}>
              <div className="log-entry-meta"><span>{document.sourceType === "url" ? "URL" : document.sourceType === "google_drive" ? "DRIVE" : "UPLOAD"}</span><time dateTime={document.createdAt.toISOString()}>{document.createdAt.toLocaleString()}</time></div>
              <h3><Link href={`/assets/${id}/documents/${document.id}`}>{document.title}</Link></h3>
              <p>{document.originalFilename}</p>
              <small>{formatBytes(document.sizeBytes)} · {status(document)}</small>
              <p><a href={`/assets/${id}/documents/${document.id}/original`} target="_blank" rel="noreferrer">Open original PDF ↗</a>{document.sourceUrl ? <> · <a href={document.sourceUrl} target="_blank" rel="noreferrer">Original web source ↗</a></> : null}</p>
              <Link className="edit-asset-link" href={`/assets/${id}/documents/${document.id}`}>Manage document →</Link>
            </article>)}
          </div>}
        </section>
      </main>
    </div>
  );
}
