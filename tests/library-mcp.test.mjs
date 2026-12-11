import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { PDFDocument, loadImage, createCanvas } from "@napi-rs/canvas";
import { testDatabase, owners, OWNER, OTHER } from "./helpers/database.mjs";
import { loadTypeScript } from "./helpers/load-typescript.mjs";

const { libraryRequest } = await loadTypeScript("src/data/library-mcp.ts");
const key = randomBytes(32).toString("hex");
const env = {
  VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "preview",
  SAIL_PROJECT_OWNER_ID: OWNER, SAIL_PROJECT_ASSET_ID: "test-vessel",
  ERNEST_LIBRARY_KEY_SHA256: createHash("sha256").update(key).digest("hex"),
};
function rpc(method, params, token = key, origin = "https://chatgpt.com") {
  return new Request("https://preview.ernest.sailfarbetter.com/api/library/mcp", {
    method: "POST", headers: { authorization: "Bearer " + token, origin,
      "content-type":"application/json", accept:"application/json, text/event-stream" },
    body: JSON.stringify({jsonrpc:"2.0",id:1,method,params}),
  });
}
test("library fails closed before store creation on invalid configuration or auth", async () => {
  for (const [request, config, expected] of [
    [rpc("tools/list",{},"wrong"),env,401],
    [rpc("tools/list",{},key,"https://wrong.invalid"),env,403],
    [rpc("tools/list"),{...env,VERCEL_GIT_COMMIT_REF:"feature"},503],
    [rpc("tools/list"),{...env,ERNEST_LIBRARY_KEY_SHA256:undefined},503],
    [rpc("tools/list"),{...env,SAIL_PROJECT_KEY_SHA256:env.ERNEST_LIBRARY_KEY_SHA256},503],
  ]) {
    const response = await libraryRequest(request,config,assert.fail);
    assert.equal(response.status,expected);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
  }
});

test("MCP lists only reads, scopes live searches, cites pages and renders the original", async () => {
  const {db,sql} = await testDatabase();
  const old = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://synthetic.invalid";
  try {
    await owners(db);
    await db.exec("ALTER TABLE documents ADD storage_key text, ADD extracted_at timestamptz, ADD page_count int, ADD extraction_error text");
    await db.exec(`
      CREATE TABLE systems(id text,asset_id text);
      CREATE TABLE components(id text,system_id text,name text,manufacturer text,model text);
      CREATE TABLE component_documents(document_id uuid,asset_id text,owner_id uuid,component_id text);
      INSERT INTO systems VALUES ('water','test-vessel');
      INSERT INTO components VALUES ('pump','water','Pump','Example','P-234');`);
    const id=randomUUID(), other=randomUUID(), mismatch=randomUUID(), pending=randomUUID();
    for (const [doc,boat,owner,title] of [
      [id,"test-vessel",OWNER,"Pump manual"],[other,"other-vessel",OTHER,"Secret"],
      [mismatch,"test-vessel",OTHER,"Secret"],[pending,"test-vessel",OWNER,"New file"],
    ]) {
      await db.query("INSERT INTO documents VALUES ($1,$2,$3,$4,$5,$6,$7,2)",
        [doc,boat,owner,title,title+".pdf","private/"+doc,doc===pending?null:new Date()]);
      await db.query("INSERT INTO document_pages VALUES ($1,2,$2)",[doc,"Pressure 30 psi "+title]);
    }
    await db.query("INSERT INTO component_documents VALUES ($1,'test-vessel',$2,'pump')",[id,OWNER]);
    await db.query("INSERT INTO document_visual_pages(document_id,page_number,interpretation,model) VALUES ($1,2,'diagram label','test')",[id]);
    let reads=0;
    // The test loader runs modules from data URLs, which cannot resolve a dynamic package import.
    globalThis.pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    const {libraryStore}=await loadTypeScript("src/data/library-store.ts",{
      postgres:{default:()=>sql},
      "@/data/document-storage":{async readStoredUpload(storageKey) {
        reads++;
        assert.equal(storageKey,"private/"+id);
        const pdf = new PDFDocument();
        for (const color of ["red","blue"]) {
          const ctx=pdf.beginPage(240,120);
          ctx.fillStyle=color;
          ctx.fillRect(0,0,240,120);
          pdf.endPage();
        }
        return pdf.close();
      }},
    });
    async function send(method,params) {
      const res=await libraryRequest(rpc(method,params),env,libraryStore);
      assert.equal(res.status,200);
      const payload=await res.json();
      assert.doesNotMatch(JSON.stringify(payload),/private\/|Secret|postgres:|storage_key/);
      assert.ok(payload.result, JSON.stringify(payload.error));
      return payload.result;
    }
    const call=(name,args)=>send("tools/call",{name,arguments:args});
    const search=args=>call("search_ernest_library",args);
    const page=args=>call("read_ernest_page",args);
    const data=r=>JSON.parse(r.content[0].text);
    const init=await send("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"test",version:"1"}});
    assert.equal(init.serverInfo.name,"ernest-library");
    const {tools}=await send("tools/list",{});
    assert.equal(tools.length,2);
    assert.ok(tools.every(tool=>tool.annotations.readOnlyHint));
    assert.equal(data(await search({})).results.length,2);
    assert.equal(data(await search({query:"manual.PDF"})).results[0].id,id);
    assert.equal(data(await search({query:"p-234"})).results[0].id,id);
    assert.equal(data(await search({query:"diagram"})).results[0].evidence,"unverified_visual_hint");
    const matches=data(await search({query:"pressure"})).results;
    assert.equal(matches.length,1);
    assert.equal(matches[0].page,2);
    assert.equal(data(await search({query:"%"})).results.length,0);
    assert.equal((await search({ownerId:OTHER})).isError,true);
    for (const documentId of [other,mismatch]) {
      assert.equal((await page({documentId,page:2,format:"image"})).isError,true);
    }
    assert.equal(reads,0);
    const source=data(await page({documentId:id,page:2}));
    assert.match(source.text,/30 psi/);
    assert.equal(source.original,`https://preview.ernest.sailfarbetter.com/assets/test-vessel/documents/${id}/original`);
    const image=await page({documentId:id,page:2,format:"image"});
    assert.equal(image.content[1]?.mimeType,"image/jpeg",image.content[0].text);
    const decoded=await loadImage(Buffer.from(image.content[1].data,"base64"));
    const ctx=createCanvas(1,1).getContext("2d");
    ctx.drawImage(decoded,0,0,1,1);
    assert.ok(ctx.getImageData(0,0,1,1).data[2]>240);
    assert.equal(reads,1);
  } finally {
    delete globalThis.pdfjsWorker;
    await db.close();
    if (old===undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL=old;
  }
});
