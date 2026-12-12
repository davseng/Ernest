// Optional network smoke test using a fixed public Charleston example only.
import sharp from "sharp";
import { chartUrl } from "../../src/app/charts/noaa.mjs";

const radius = 6378137;
const x = -79.88 * Math.PI / 180 * radius;
const y = radius * Math.asinh(Math.tan(32.755 * Math.PI / 180));
async function check(zoom, width, height) {
  const halfPixel = Math.PI * radius / (256 * 2 ** zoom);
  const dx = width * halfPixel, dy = height * halfPixel;
  for (const paper of [false,true]) {
    try {
      const url = chartUrl([x-dx,y-dy,x+dx,y+dy],width,height,paper);
      const response = await fetch(url,{signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw Error(String(response.status));
      const image = sharp(Buffer.from(await response.arrayBuffer()));
      const meta = await image.metadata();
      if (meta.width !== width || meta.height !== height || meta.format !== "png") throw Error("Unexpected image");
      const pixels = await image.flatten().greyscale().raw().toBuffer();
      if (new Set(pixels).size < 24) throw Error("Insufficient image variation");
      console.log("NOAA image received",zoom,width,height,paper);
      return;
    } catch (error) { console.warn(String(error)); }
  }
  throw Error("No usable Charleston image at zoom " + zoom);
}
await Promise.all([check(9,800,450),check(12,352,463),check(14,1920,1000)]);

// Compare rendered pixels, not file metadata. A different picture confirms a
// response to the setting, not the meaning of individual labels or clearances.
const half = Math.PI * radius / (256 * 2 ** 15);
const box = [x-800*half,y-600*half,x+800*half,y+600*half];
for (const paper of [false,true]) {
  const [feet, meters] = await Promise.all(["ft","m"].map(async unit => {
    const res = await fetch(chartUrl(box,800,600,paper,unit), {signal:AbortSignal.timeout(15000)});
    if (!res.ok) throw Error(String(res.status));
    const image = sharp(Buffer.from(await res.arrayBuffer()));
    const meta = await image.metadata();
    if (meta.width !== 800 || meta.height !== 600 || meta.format !== "png") throw Error("Unexpected chart");
    return image.flatten().greyscale().raw().toBuffer();
  }));
  let differences = 0;
  for (let i=0;i<feet.length;i++) if (Math.abs(feet[i]-meters[i]) > 20) differences++;
  if (differences < 100) throw Error("Depth unit comparison inconclusive");
}
