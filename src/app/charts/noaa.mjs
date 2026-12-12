// Maritime Chart Service export accepts display_params. The projection alone
// says nothing about the units of the labels rendered into the PNG.
export function chartUrl(bbox, width, height, paper = false, depth = "ft") {
  const service = paper ? "NOAAChartDisplay" : "ENCOnline";
  const query = new URLSearchParams({
    f: "image", format: "png32", transparent: "false",
    bboxSR: "3857", imageSR: "3857", size: [width,height].join(","), bbox: bbox.join(","),
    display_params: JSON.stringify({ ECDISParameters: {
      version: "10.9.1",
      DynamicParameters: { Parameter: [{ name: "DisplayDepthUnits", value: depth === "ft" ? 2 : 1 }] },
    }}),
  });
  return "https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/" + service +
    "/MapServer/exts/MaritimeChartService/MapServer/export?" + query;
}
