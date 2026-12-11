"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import {
  completeDirectUpload,
  prepareDirectUpload,
} from "@/app/assets/[id]/document-actions";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_BATCH_FILES = 12;

type UploadStatus = {
  name: string;
  state: "waiting" | "uploading" | "done" | "error";
  message?: string;
  documentId?: string;
};

export function DocumentUploadPanel({ assetId }: { assetId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [uploads, setUploads] = useState<UploadStatus[]>([]);
  const [summary, setSummary] = useState<string>();

  function patchStatus(index: number, patch: Partial<UploadStatus>) {
    setUploads((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError(undefined);
    setSummary(undefined);
    const form = new FormData(formElement);
    const selected = form.getAll("files").filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (selected.length === 0) {
      setError("Choose one or more PDFs to upload.");
      return;
    }
    if (selected.length > MAX_BATCH_FILES) {
      setError(`Upload up to ${MAX_BATCH_FILES} PDFs at a time.`);
      return;
    }

    setBusy(true);
    setUploads(selected.map((file) => ({ name: file.name, state: "waiting" })));
    let completed = 0;

    for (let index = 0; index < selected.length; index += 1) {
      const file = selected[index];
      if (file.size > MAX_FILE_BYTES || (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf")) {
        patchStatus(index, { state: "error", message: file.size > MAX_FILE_BYTES ? "Larger than 20 MB" : "Choose a PDF" });
        continue;
      }
      try {
        patchStatus(index, { state: "uploading", message: "Preparing secure upload…" });
        // Use one canonical content type for signed R2 PUTs. Safari/iPad and desktop
        // browsers can report PDF MIME types differently; signing and sending the
        // same value also keeps the CORS preflight deterministic.
        const prepared = await prepareDirectUpload(assetId, {
          filename: file.name,
          contentType: "application/pdf",
          sizeBytes: file.size,
        });

        patchStatus(index, { state: "uploading", message: "Uploading to private storage…" });
        let response: Response;
        try {
          response = await fetch(prepared.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": prepared.contentType },
            body: file,
          });
        } catch (networkError) {
          console.error(networkError);
          throw new Error("Browser could not reach private storage. This is usually an R2 CORS/origin issue for this Preview.");
        }
        if (!response.ok) throw new Error(`Private storage rejected the upload (${response.status}).`);

        patchStatus(index, { state: "uploading", message: "Saving document record…" });
        const saved = await completeDirectUpload(assetId, {
          storageKey: prepared.storageKey,
          title: prepared.title,
          filename: file.name,
          contentType: prepared.contentType,
          expectedSizeBytes: file.size,
        });
        completed += 1;
        patchStatus(index, { state: "done", documentId: saved.documentId, message: `✓ Original saved as “${prepared.title}” · needs processing` });
      } catch (uploadError) {
        console.error(uploadError);
        patchStatus(index, {
          state: "error",
          message: uploadError instanceof Error ? uploadError.message : "Upload failed.",
        });
      }
    }

    setBusy(false);
    if (completed > 0) {
      setSummary(`✓ ${completed} of ${selected.length} ${selected.length === 1 ? "document" : "documents"} saved.${completed < selected.length ? " Select only failed files to retry." : ""}`);
      formElement.reset();
      router.refresh();
    } else {
      setError("No documents were added. Check the individual file errors and try again.");
    }
  }

  return (
    <details className="editor-card add-system" open>
      <summary>Choose PDFs</summary>
      <div className="document-ingest-grid">
        <form className="compact-form" onSubmit={upload}>

          <label>PDFs<input disabled={busy} name="files" type="file" accept="application/pdf,.pdf" multiple required /></label>
          <p>Select up to {MAX_BATCH_FILES} PDFs at once · 20 MB maximum per file. Ernest uses each filename as the starting title, preserves the original privately, and puts new files into the processing inbox.</p>
          {error ? <p className="error-notice">{error}</p> : null}
          {summary ? <p className="write-result success">{summary}</p> : null}
          {uploads.length ? <div className="vault-upload-list" aria-live="polite">{uploads.map((item, index) => (
            <div className={`vault-upload-item ${item.state}`} key={`${item.name}-${index}`}>
              <strong>{item.name}</strong>
              <span>{item.message ?? (item.state === "waiting" ? "Waiting…" : item.state)}</span>
              {item.documentId && <span>
                <a target="_blank" rel="noreferrer" href={`/assets/${assetId}/documents/${item.documentId}/original`}>Open original ↗</a>
                {" · "}<a href={`/assets/${assetId}/documents/${item.documentId}`} target="_blank" rel="noreferrer">Review and process ↗</a>
              </span>}
            </div>
          ))}</div> : null}
          <button className="primary-button" type="submit" disabled={busy}>{busy ? "Adding documents…" : "Upload PDFs"}</button>
        </form>
      </div>
    </details>
  );
}
