export function chartUrl(bbox, width, height, paper = false) {
  const service = paper ? "NOAAChartDisplay" : "ENCOnline";
  const query = new URLSearchParams({
    SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetMap",
    LAYERS: "0,1,2,3,4,5,6,7,8,9,10,11,12", STYLES: "",
    FORMAT: "image/png", TRANSPARENT: "FALSE", CRS: "EPSG:3857",
    WIDTH: String(width), HEIGHT: String(height), BBOX: bbox.join(","),
  });
  return "https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/" + service +
    "/MapServer/exts/MaritimeChartService/WMSServer?" + query;
}
