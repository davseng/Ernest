import assert from "node:assert/strict";
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const browser = await chromium.launch({
  executablePath: process.env.ERNEST_CHROMIUM_PATH || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
});
try {
  const page = await browser.newPage({viewport:{width:375,height:812}});
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", e=>errors.push(e.message));
  const widths = [];
  let offline = false;
  await page.route("https://gis.charttools.noaa.gov/**", route=>{
    const bbox = new URL(route.request().url()).searchParams.get("bbox").split(",").map(Number);
    widths.push(bbox[2]-bbox[0]);
    return offline ? route.abort() : route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><text y="50">Fixture</text></svg>'});
  });
  await page.route("https://geocode.arcgis.com/**",route=>route.fulfill({json:{candidates:[
    {address:"Test harbor",location:{x:-76,y:38}},
    {address:"Second harbor",location:{x:-77,y:39}}
  ]}}));
  await page.goto("http://127.0.0.1:3146/charts?lat=35&lon=-75&view=coast");
  await page.getByText("35.00000, -75.00000").waitFor();
  const ready = () => page.locator(".leaflet-image-layer.leaflet-zoom-animated, .leaflet-image-layer").first().waitFor();
  await ready();
  const coast = widths.at(-1);
  await page.getByRole("button",{name:/^harbor$/i}).click();
  await ready();
  assert.ok(widths.at(-1)<coast/50);
  await page.getByText("Share view").click();
  assert.match(await page.locator("input[readonly]").inputValue(),/lat=35.00000&lon=-75.00000&view=harbor/);
  await page.locator("input[name=place]").fill("Test");
  await page.getByText("Find",{exact:true}).click();
  await page.getByText("Second harbor").click();
  await page.getByText("39.00000, -77.00000").waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  offline=true;
  await page.getByRole("button",{name:/^approach$/i}).click();
  await page.getByText("Retry").waitFor();
  assert.equal(await page.locator(".leaflet-image-layer").count(),0);
  offline=false;
  await page.getByText("Retry").click();
  await ready();
  await page.setViewportSize({width:1024,height:768});
  await page.goto("http://127.0.0.1:3146/charts?lat=999&lon=1");
  await page.getByText(/Invalid link/).waitFor();
  assert.deepEqual(errors,[]);
  console.log("Chart UI passed with simulated NOAA and Esri responses");
} finally { await browser.close(); }
