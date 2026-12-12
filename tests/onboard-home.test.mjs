import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTypeScript } from "./helpers/load-typescript.mjs";

const asset = { id: "boat", name: "Test boat", type: "Boat" };
const procedures = [
  { id: "arrival", title: "Pre-Dock", procedureType: "checklist", steps: [{}] },
  { id: "leave", title: "Pre-Departure", procedureType: "checklist", steps: [{}, {}] },
  { id: "urgent", title: "Emergency drill", procedureType: "emergency", steps: [{}] },
];
const stubs = {
  "@/auth": { auth: async () => ({user: { id: "owner" }}), signOut() {} },
  "@/data/assets": { getAssets: async () => [asset], getAsset: async () => asset },
  "@/data/procedures": {
    getProcedures: async (id, owner) => {
      assert.deepEqual([id, owner], ["boat", "owner"]);
      return procedures;
    },
    getProcedureCandidates: assert.fail,
  },
  "@/data/documents": { getDocumentsForAsset: assert.fail },
  "@/components/ernest-chat": { ErnestChat: ({ initialConversationId }) => initialConversationId ?? "New conversation" },
};
test("Home opens the selected boat without loading chat history", async () => {
  const { default: Home } = await loadTypeScript("src/app/page.tsx", {
    ...stubs, "@/data/conversations": { listConversations: assert.fail, getConversationMessages: assert.fail },
  });
  const html = renderToStaticMarkup(await Home({}));
  assert.match(html, /boat\/procedures\?view=emergency/);
  assert.match(html, /boat\/documents\?view=upload/);
  assert.match(html, /href="https:\/\/chatgpt\.com\/"/);
  assert.match(html, /leave\/run.*arrival\/run/);
  assert.doesNotMatch(html, /urgent\/run/);
});

test("saved web chat links still open the conversation", async () => {
  const { default: Home } = await loadTypeScript("src/app/page.tsx", {
    ...stubs, "@/data/conversations": {
      listConversations: async () => [{ id: "saved-thread", updatedAt: new Date() }],
      getConversationMessages: async () => [],
    },
  });
  const html = renderToStaticMarkup(await Home({ searchParams: Promise.resolve({ asset: "boat", chat: "saved-thread" }) }));
  assert.match(html, /saved-thread/);
  assert.doesNotMatch(html, /Quick start/);
});

test("emergency view opens runs directly without loading management data", async () => {
  const { default: Page } = await loadTypeScript("src/app/assets/[id]/procedures/page.tsx", {
    ...stubs, "./actions": { addProcedure(){}, approveProcedure(){}, editProcedure(){}, rejectProcedure(){}, removeProcedure(){}, scanDocumentForProcedures(){} },
  });
  const html = renderToStaticMarkup(await Page({params: Promise.resolve(asset), searchParams: Promise.resolve({view:"emergency"})}));
  assert.match(html, /urgent\/run/);
  assert.doesNotMatch(html, /leave\/run|Edit procedure|Review candidates/);
});

test("document search includes filenames and upload is a separate view", async () => {
  const { default: Page } = await loadTypeScript("src/app/assets/[id]/documents/page.tsx", {
    ...stubs,
    "@/components/document-upload-panel": { DocumentUploadPanel: () => "PDF picker" },
    "@/components/document-inbox-processor": { DocumentInboxProcessor: () => null },
    "@/components/document-url-import-form": { DocumentUrlImportForm: () => null },
    "@/components/google-drive-inbox-panel": { GoogleDriveInboxPanel: () => null },
    "@/data/google-drive": { googleDriveConfigured: () => false },
    "@/data/documents": { getDocumentsForAsset: async () => [
      {id: "a", title: "Manual", originalFilename: "Pump.PDF", createdAt: new Date(), sizeBytes: 10},
      {id: "b", title: "Other record", originalFilename: "test.pdf", createdAt: new Date(), sizeBytes: 10},
    ] },
  });
  const render = async query => renderToStaticMarkup(await Page({
    params: Promise.resolve(asset), searchParams: Promise.resolve(query),
  }));
  const found = await render({q: "pump"});
  assert.match(found, /documents\/a\/original/);
  assert.doesNotMatch(found, /Other record|PDF picker/);
  assert.match(await render({view:"upload"}), /PDF picker/);
});

test("More keeps legacy records in Advanced and links to the boat guide", async () => {
  const { AssetAppHeader } = await loadTypeScript("src/components/asset-app-header.tsx", stubs);
  const html = renderToStaticMarkup(AssetAppHeader({assetId: asset.id, assetName: asset.name}));
  const [main, advanced] = html.split('<summary>Advanced</summary>');
  assert.match(main, /boat\/guide/);
  assert.doesNotMatch(main, /Inventory|Website chat|Checklists|Voyages/);
  assert.match(advanced, /Inventory/);
  assert.match(advanced, /chat=new/);
});

test("guide scopes action links to the authenticated boat and rejects missing records", async () => {
  const { default: Guide } = await loadTypeScript("src/app/assets/[id]/guide/page.tsx", {
    ...stubs,
    "@/data/assets": { getAsset: async (id, owner) => id === asset.id && owner === "owner" ? asset : null },
    "next/navigation": { redirect: assert.fail, notFound: () => { throw Error("missing boat"); } },
  });
  const html = renderToStaticMarkup(await Guide({params: Promise.resolve(asset)}));
  for (const path of ["procedures?view=emergency", "procedures?view=checklists", "documents?view=upload"]) {
    assert.ok(html.includes("/assets/boat/" + path));
  }
  assert.match(html, /chatgpt\.com/);
  assert.ok(html.includes("https://far-better-manuals.olivetrillium3.chatgpt.site/"));
  assert.match(html, /Extract text/);
  assert.doesNotMatch(html, /library-key/);
  assert.match(html, /sail\/manage/);
  await assert.rejects(Guide({params: Promise.resolve({id:"other"})}), /missing boat/);
});
