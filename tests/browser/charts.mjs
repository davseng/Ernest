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
  let expected = 2;
  let offline = false;
  let empty = false;
  await page.route("https://gis.charttools.noaa.gov/**", route=>{
    const url = new URL(route.request().url());
    const q = url.searchParams;
    assert.ok(url.pathname.endsWith("/NOAAChartDisplay/MapServer/exts/MaritimeChartService/MapServer/export"));
    assert.equal(q.get("bboxSR"),"3857");
    assert.deepEqual(JSON.parse(q.get("display_params")).ECDISParameters.DynamicParameters.Parameter,[{name:"DisplayDepthUnits",value:expected}]);
    const [width,height] = q.get("size").split(",");
    const bbox = q.get("bbox").split(",").map(Number);
    widths.push(bbox[2]-bbox[0]);
    const detail = empty ? "" : '<rect width="50%" height="100%" fill="teal"/>';
    return offline ? route.abort() : route.fulfill({headers:{"Access-Control-Allow-Origin":"*"},contentType:"image/svg+xml",body:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${detail}</svg>`});
  });
  await page.route("https://geocode.arcgis.com/**",route=>route.fulfill({json:{candidates:[
    {address:"Test harbor",location:{x:-76,y:38}},
    {address:"Second harbor",location:{x:-77,y:39}}
  ]}}));
  await page.goto("http://127.0.0.1:3146/charts?lat=35&lon=-75&view=coast");
  await page.getByText("35.00000, -75.00000").waitFor();
  const ready = () => page.locator(".chartFrame").getByText("NOAA Chart Display").waitFor();
  await ready();
  await page.getByText("Bridge units unverified").waitFor();
  await page.getByText(/Check chart units/).click();
  await page.getByLabel("Confirmed meters").fill("3.048");
  await page.getByText("10.00 ft (rounded)").waitFor();
  await page.getByText(/Check chart units/).click();
  expected = 1;
  await page.getByText("Depths requested in ft · Compare m").click();
  await page.getByText("Depths requested in m · Compare ft").waitFor();
  expected = 2;
  await page.getByText("Depths requested in m · Compare ft").click();
  await ready();
  const coast = widths.at(-1);
  await page.getByRole("button",{name:/^harbor$/i}).click();
  await ready();
  assert.ok(Math.abs(coast / widths.at(-1) - 32) < 0.01);
  await page.getByText(/[0-9] NM$/).waitFor();
  const full = page.getByRole("button",{name:"Full screen",exact:true});
  const exit = page.getByRole("button",{name:"Exit full screen"});
  await page.evaluate(()=>Object.defineProperty(document,"fullscreenEnabled",{value:false,configurable:true}));
  await full.click();
  await exit.waitFor();
  await page.waitForFunction(()=>document.querySelector(".leaflet-container").clientHeight > 620);
  await page.setViewportSize({width:812,height:375});
  await page.waitForFunction(()=>document.querySelector(".leaflet-container").clientWidth > 800);
  await ready();
  await exit.click();
  await page.setViewportSize({width:375,height:812});
  await ready();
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
  empty=true;
  await page.getByText("Retry").click();
  await page.getByText("Retry").waitFor();
  assert.equal(await page.locator(".leaflet-image-layer").count(),0);
  empty=false;
  await page.getByText("Retry").click();
  await ready();
  await page.setViewportSize({width:1024,height:768});
  await page.evaluate(()=>Reflect.deleteProperty(document,"fullscreenEnabled"));
  await full.click();
  await page.waitForFunction(()=>document.fullscreenElement !== null);
  await ready();
  await page.evaluate(()=>document.exitFullscreen());
  await full.waitFor();
  await page.goto("http://127.0.0.1:3146/charts?lat=999&lon=1");
  await page.getByText(/Invalid link/).waitFor();
  assert.deepEqual(errors,[]);
  console.log("Chart UI passed with simulated NOAA and Esri responses");
} finally { await browser.close(); }
