import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/auth";
import { AssetAppHeader } from "@/components/asset-app-header";
import { OpenChatGPT } from "@/components/open-chatgpt";
import { getAsset } from "@/data/assets";

export const metadata = { title: "How to use Ernest" };

export default async function Guide({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  const { id } = await params;
  const asset = await getAsset(id, session.user.id);
  if (!asset) notFound();
  const base = `/assets/${asset.id}`;

  return <div className="app-shell">
    <AssetAppHeader assetId={asset.id} assetName={asset.name} email={session.user.email} />
    <main className="onboard usage-guide">
      <p className="eyebrow">{asset.name}</p>
      <h1>How to use Ernest</h1>
      <p>Ask Ernest in ChatGPT. Come here to follow steps, read a manual or upload a PDF.</p>
      <Link className="distress-link" href={`${base}/procedures?view=emergency`}>Emergency procedures <span aria-hidden="true">›</span></Link>

      <section>
        <h2>Ask or record something in ChatGPT</h2>
        <p>Open your Ernest conversation. Use voice, text or a photo to troubleshoot equipment, check spare parts or record maintenance.</p>
        <blockquote>“I replaced both filters. Please update the maintenance log and spare count, then show me where you saved each change.”</blockquote>
        <div className="onboard-links"><OpenChatGPT /></div>
      </section>

      <section>
        <h2>Follow steps on the Ernest website</h2>
        <p>Start a checklist before departure or arrival. For a specific task, open a procedure. Leaving a run clears your checkmarks. Completing it leaves the master unchanged and creates no maintenance entry.</p>
        <div className="task-tabs">
          <Link href={`${base}/procedures?view=checklists`}>Checklists</Link>
          <Link href={`${base}/procedures?view=routine`}>Procedures</Link>
          <Link href={`${base}/procedures?view=manage`}>Edit or review steps</Link>
        </div>
      </section>

      <section>
        <h2>Find or add a manual here</h2>
        <p>Search by title or filename to open the original. After uploading a PDF, select <strong>Review and process</strong> to make its text searchable on this site.</p>
        <p>With Ernest Library connected in ChatGPT, ask Ernest to find the manual and cite the PDF page. For a diagram, ask to inspect the page image. If the connection is unavailable, attach the relevant page in chat.</p>
        <div className="task-tabs">
          <Link href={`${base}/documents`}>Find a document</Link>
          <Link href={`${base}/documents?view=upload`}>Upload PDF</Link>
          <a href="/library-key" target="_blank" rel="noreferrer">Set up Ernest Library</a>
        </div>
      </section>

      <section>
        <h2>Plan a trip with Sail Far Better</h2>
        <p>Ask Ernest in ChatGPT who’s confirmed or how many spaces remain. Open Sail Far Better to see the crew table and manage invitations.</p>
        <div className="task-tabs"><Link href="/sail/manage">Sail Far Better</Link></div>
      </section>

      <aside>
        <h2>Where did my update go?</h2>
        <p>ChatGPT Space and the website can hold different versions of a record. Ask Ernest for the saved entry before entering it again. To compare, open <strong>More → Advanced</strong> for website records or <strong>Updates &amp; reviews</strong> for pending website changes.</p>
      </aside>
    </main>
  </div>;
}
