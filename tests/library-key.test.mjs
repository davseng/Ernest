import test from "node:test";
import assert from "node:assert/strict";
import { loadTypeScript } from "./helpers/load-typescript.mjs";

test("library key setup requires sign-in and serves a standalone no-network generator", async () => {
  let session = null;
  const { GET } = await loadTypeScript("src/app/library-key/route.ts", {
    "@/auth": { auth: async () => session },
  });
  const denied = await GET();
  assert.equal(denied.status,303);
  assert.equal(denied.headers.get("location"),"/sign-in");
  session = { user: {id:"test"} };
  const response = await GET();
  assert.equal(response.status,200);
  assert.match(response.headers.get("cache-control"),/no-store/);
  assert.match(response.headers.get("content-security-policy"),/default-src 'none'/);
  const html = await response.text();
  assert.match(html,/Show key/);
  assert.doesNotMatch(html,/localStorage|sessionStorage|fetch\(|<script src/);
});
