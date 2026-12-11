import { chromium } from "playwright";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { loadTypeScript } from "../helpers/load-typescript.mjs";

const { GET } = await loadTypeScript("src/app/library-key/route.ts", {
  "@/auth": { auth: async () => ({user:{id:"synthetic"}}) },
});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  for (const blocked of [true,false]) {
    const page = await browser.newPage({viewport:{width:375,height:810},hasTouch:true});
    await page.route("https://example.test/library-key", async route => {
      const response=await GET();
      await route.fulfill({headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    await page.goto("https://example.test/library-key");
    await page.evaluate(blocked => {
      Object.defineProperty(navigator,"clipboard",{value:{async writeText(value) {
        if(blocked) throw Error("disabled");
        window.lastCopy=value;
      }}});
    },blocked);
    await page.tap("#generate");
    await page.waitForSelector("#digest");
    const key=await page.inputValue("#secret");
    assert.equal(/^[0-9a-f]{64}$/.test(key),true);
    assert.equal(createHash("sha256").update(key).digest("hex")===await page.inputValue("#digest"),true);
    assert.equal(await page.isVisible("#secret"),false);
    for(const id of ["secret","digest"]) {
      await page.tap('[data-copy="'+id+'"]');
      if(blocked) {
        if(id==="secret") {
          assert.equal(await page.isVisible("#secret"),false);
          await page.tap("#reveal");
        }
        assert.equal(await page.locator("#"+id).evaluate(e=>e.selectionEnd-e.selectionStart),64);
        if(id==="secret")await page.tap("#reveal");
      } else {
        assert.ok(await page.evaluate(id=>window.lastCopy===document.getElementById(id).value,id));
      }
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.tap("#clear");
    assert.equal(await page.evaluate(()=>document.querySelector("#secret").value.length),0);
    await page.close();
    console.log(blocked?"Manual selection passed":"Clipboard buttons passed");
  }
} finally { await browser.close(); }
