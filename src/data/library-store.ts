import "server-only";

import postgres from "postgres";
import { readStoredUpload } from "@/data/document-storage";
import { renderLibraryPage } from "@/data/library-image";

let pool: ReturnType<typeof postgres> | undefined;
function database() {
  if (!process.env.DATABASE_URL) throw new Error("Missing database");
  return pool ??= postgres(process.env.DATABASE_URL, { max: 3 });
}

export type LibraryScope = { ownerId: string; assetId: string; origin: string };

export function libraryStore({ ownerId, assetId, origin }: LibraryScope) {
  const link = (id: string) => `${origin}/assets/${encodeURIComponent(assetId)}/documents/${id}`;
  return {
    async search(query: string, offset: number, documentId?: string) {
      const rows = await database()<{
        id: string; title: string; filename: string; pages: number | null;
        status: string; evidence: string; page: number | null; excerpt: string | null;
      }[]>`
        WITH request AS (
          SELECT lower(${query}::text) AS term, ${documentId ?? null}::uuid AS selected
        ), owned AS (
          SELECT d.id, d.title, d.original_filename AS filename, d.page_count AS pages,
            CASE WHEN d.extraction_error IS NOT NULL THEN 'processing_error'
              WHEN d.extracted_at IS NULL THEN 'unprocessed' ELSE 'processed' END AS status
          FROM documents d JOIN assets a ON a.id=d.asset_id CROSS JOIN request r
          WHERE d.owner_id=${ownerId} AND a.owner_id=${ownerId} AND d.asset_id=${assetId}
            AND (r.selected IS NULL OR d.id=r.selected)
        ), matches AS (
          SELECT d.*, 'catalog' AS evidence, NULL::int AS page, NULL::text AS excerpt
          FROM owned d CROSS JOIN request r
          WHERE r.term='' OR strpos(lower(d.title || ' ' || d.filename),r.term)>0
            OR EXISTS (
              SELECT 1 FROM component_documents cd
              JOIN components c ON c.id=cd.component_id
              JOIN systems s ON s.id=c.system_id AND s.asset_id=cd.asset_id
              WHERE cd.document_id=d.id AND cd.owner_id=${ownerId} AND cd.asset_id=${assetId}
                AND strpos(lower(c.name || ' ' || c.manufacturer || ' ' || c.model),r.term)>0
            )
          UNION ALL
          SELECT d.*, 'extracted_text', p.page_number,
            substring(p.text_content FROM greatest(1, strpos(lower(p.text_content), r.term)-130) FOR 520)
          FROM owned d JOIN document_pages p ON p.document_id=d.id CROSS JOIN request r
          WHERE r.term<>'' AND d.status='processed' AND strpos(lower(p.text_content),r.term)>0
          UNION ALL
          SELECT d.*, 'unverified_visual_hint', v.page_number,
            substring(v.interpretation FROM greatest(1, strpos(lower(v.interpretation), r.term)-130) FOR 520)
          FROM owned d JOIN document_visual_pages v ON v.document_id=d.id CROSS JOIN request r
          WHERE r.term<>'' AND d.status='processed' AND strpos(lower(v.interpretation),r.term)>0
        )
        SELECT * FROM matches ORDER BY evidence, lower(title), id, page
        LIMIT 11 OFFSET ${offset}`;
      return {
        results: rows.slice(0, 10).map(row => ({ ...row, url: link(row.id) })),
        nextOffset: rows.length > 10 ? offset + 10 : null,
      };
    },

    async page(id: string, number: number, offset: number, image: boolean) {
      const [row] = await database()<{
        title: string; storage_key: string; page_count: number | null; text_content: string | null;
      }[]>`
        SELECT d.title,d.storage_key,d.page_count,p.text_content
        FROM documents d JOIN assets a ON a.id=d.asset_id
        LEFT JOIN document_pages p ON p.document_id=d.id AND p.page_number=${number}
          AND d.extracted_at IS NOT NULL AND d.extraction_error IS NULL
        WHERE d.id=${id} AND d.asset_id=${assetId} AND d.owner_id=${ownerId} AND a.owner_id=${ownerId}`;
      if (!row) return null;
      const source = { id, title: row.title, page: number, url: link(id), original: link(id) + "/original" };
      if (image) {
        const bytes = await readStoredUpload(row.storage_key, 20 * 1024 * 1024);
        const rendered = await renderLibraryPage(bytes, number);
        if (!rendered) return null;
        return { source: { ...source, pages: rendered.pages }, image: rendered.data };
      }
      if (!row.text_content?.trim() || offset >= row.text_content.length) return null;
      const end = offset + 10000;
      return { source: { ...source, pages: row.page_count, text: row.text_content.slice(offset, end),
        nextOffset: end < row.text_content.length ? end : null } };
    },
  };
}
