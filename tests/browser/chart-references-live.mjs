// Optional live check. Keep publication availability out of normal builds.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const code = readFileSync(new URL("../../src/app/charts/legend.tsx",import.meta.url),"utf8");
const urls = code.match(/https:\/\/(?:nauticalcharts\.noaa\.gov|www\.navcen\.uscg\.gov)\/[^"]+/g);
assert.equal(urls?.length,6);
await Promise.all(urls.filter(url=>url.includes("noaa.gov")).map(async url=>{
  const response = await fetch(url,{signal:AbortSignal.timeout(15000)});
  assert.ok(response.ok,url);
  const html = await response.text();
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  console.log(url,title.trim());
  assert.ok(title && !/denied|not found|404|error|blocked/i.test(title),url);
}));
