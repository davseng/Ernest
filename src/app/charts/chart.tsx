"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Ask, type Snapshot } from "./ask";
import { Legend } from "./legend";
import { chartUrl } from "./noaa.mjs";
import type { Map } from "leaflet";

const views = { coast: 9, approach: 12, harbor: 14 };
function blank(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(image, 0, 0, 128, 128);
  const pixels = ctx.getImageData(0, 0, 128, 128).data;
  return pixels.every((value, index) => value === pixels[index % 4]);
}
type Place = { address: string; location: { x: number; y: number } };
function valid(lat: number, lon: number) {
  return Math.abs(lat) <= 85 && Math.abs(lon) <= 180;
}
function coordinate(value: string | null) {
  return value && /^[+-]?\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
}

export default function Chart() {
  const params = useSearchParams();
  const lat = coordinate(params.get("lat")), lon = coordinate(params.get("lon"));
  const view = params.get("view");
  const customZoom = Number(params.get("zoom"));
  const zoom = Number.isInteger(customZoom) && customZoom >= 5 && customZoom <= 17 ? customZoom : view === "coast" || view === "harbor" ? views[view] : views.approach;
  const target = useRef<HTMLDivElement>(null);
  const map = useRef<Map | null>(null);
  const [center, setCenter] = useState("");
  const [level, setLevel] = useState(zoom as number);
  const retry = useRef(0);
  const depth = useRef<"ft" | "m">("ft");
  const [displayDepth, setDisplayDepth] = useState<"ft" | "m">("ft");
  const [meters, setMeters] = useState("");
  const [snapshot,setSnapshot] = useState<Snapshot>();
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("");
  const [message, setMessage] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [link, setLink] = useState("");
  const [origin, setOrigin] = useState("");
  const searchId = useRef(0);
  const bad = !valid(lat, lon) && (params.has("lat") || params.has("lon"));

  const panel = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [scale, setScale] = useState({ nm: 0, width: 0 });

  function toggleScreen() {
    if (expanded) {
      if (document.fullscreenElement === panel.current) void document.exitFullscreen();
      setExpanded(false);
      return;
    }
    setExpanded(true);
    // iPhone browsers can fill the visible tab even without native fullscreen.
    if (document.fullscreenEnabled && panel.current?.requestFullscreen) {
      void panel.current.requestFullscreen().catch(() => {});
    }
  }

  useEffect(() => {
    const sync = () => setExpanded(document.fullscreenElement === panel.current);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement && !panel.current?.querySelector("dialog[open]")) setExpanded(false);
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    let cleanup = () => {};
    import("leaflet").then(L => {
      if (stopped || !target.current) return;
      const m = L.map(target.current, { minZoom: 5, maxZoom: 17, trackResize: false, attributionControl: false });
      map.current = m;
      setOrigin(window.location.origin);
      m.setView(valid(lat,lon) ? [lat,lon] : [32.755,-79.88], zoom);
      let layer: ReturnType<typeof L.imageOverlay> | undefined;
      let timer: ReturnType<typeof setTimeout>;
      let generation = 0;
      function clear() {
        generation++;
        clearTimeout(timer);
        layer?.remove();
      }
      function draw() {
        clear();
        const id = generation;
        const c = m.getCenter().wrap();
        setCenter(c.lat.toFixed(5) + ", " + c.lng.toFixed(5));
        setLevel(m.getZoom());
        setLink("");
        setStatus("Loading NOAA chart…");
        const bounds = m.getBounds();
        const sw = L.CRS.EPSG3857.project(bounds.getSouthWest());
        const ne = L.CRS.EPSG3857.project(bounds.getNorthEast());
        const size = m.getSize();
        const mid = size.y / 2;
        const span = m.distance(m.containerPointToLatLng([0,mid]), m.containerPointToLatLng([120,mid])) / 1852;
        const unit = 10 ** Math.floor(Math.log10(span));
        const nm = Number(((span >= unit*5 ? 5 : span >= unit*2 ? 2 : 1) * unit).toPrecision(2));
        setScale({nm, width: Math.round(120 * nm / span)});
        const requested = depth.current;
        const bbox = [sw.x,sw.y,ne.x,ne.y];
        const refresh = retry.current ? "&_retry=" + retry.current : "";
        retry.current = 0;
        function load(cors = true) {
          const url = chartUrl(bbox, size.x, size.y, requested) + refresh;
          function fail() {
            if (generation !== id) return;
            clearTimeout(timer);
            layer?.remove();
            generation++;
            setStatus("Chart unavailable. Try again or open NOAA ENC Online below.");
          }
          const image = L.imageOverlay(url, bounds, { crossOrigin: cors ? "anonymous" : false, alt:"NOAA electronic navigational chart" });
          // Keep an incoming chart hidden until its unit label is ready.
          image.setOpacity(0);
          layer = image;
          image.once("load", () => {
            if (generation !== id || image !== layer) return;
            clearTimeout(timer);
            const el = image.getElement();
            if (!el || el.naturalWidth !== size.x || el.naturalHeight !== size.y || (cors && blank(el))) {
              fail();
              return;
            }
            setDisplayDepth(requested);
            setSource("NOAA Chart Display");
            setStatus("");
            image.setOpacity(1);
          });
          image.once("error", () => {
            if (image !== layer || generation !== id) return;
            // Some chart hosts permit display but disallow canvas access.
            if (!cors) return fail();
            clearTimeout(timer);
            image.remove();
            load(false);
          });
          timer = setTimeout(fail, 10000);
          image.addTo(m);
        }
        load();
      }
      m.on("moveend", draw);
      const observer = new ResizeObserver(() => {
        const el = m.getContainer();
        const size = m.getSize();
        if (!el.clientWidth || !el.clientHeight || (el.clientWidth === size.x && el.clientHeight === size.y)) return;
        // Reset the pixel origin to avoid rounding the center on each resize.
        const center = m.getCenter();
        const options = { animate: false, reset: true };
        m.off("moveend", draw);
        m.invalidateSize({pan:false});
        m.on("moveend", draw);
        m.setView(center, m.getZoom(), options);
      });
      observer.observe(target.current);
      draw();
      cleanup = () => { clear(); observer.disconnect(); m.remove(); map.current = null; };
    });
    return () => { stopped = true; cleanup(); };
  }, [lat, lon, zoom]);

  function go(y: number, x: number) {
    setPlaces([]);
    setMessage("");
    map.current?.setView([y,x],zoom,{ animate:false });
  }
  async function search(term: string) {
    const id = ++searchId.current;
    setPlaces([]);
    if (!term) return;
    if (/^[\d.,+\s-]+$/.test(term)) {
      const coords = term.split(/\s*,\s*|\s+/).map(coordinate);
      if (coords.length === 2 && valid(coords[0],coords[1])) go(coords[0],coords[1]);
      else setMessage("Use decimal latitude, longitude. Example 32.755, -79.88");
      return;
    }
    setMessage("Searching…");
    try {
      const query = new URLSearchParams({ SingleLine:term, f:"json", maxLocations:"5", outSR:"4326" });
      const res = await fetch("https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?" + query, {signal:AbortSignal.timeout(10000)});
      const data = await res.json();
      const results = data.candidates.filter((p: Place) => valid(p.location.y,p.location.x));
      if (id !== searchId.current) return;
      setPlaces(results);
      setMessage(results.length ? "Choose a place · Esri" : "No matches. Try adding a state or enter coordinates.");
    } catch {
      if (id === searchId.current) setMessage("Place search unavailable. Enter decimal coordinates instead.");
    }
  }
  function ask() {
    const m = map.current;
    const image = target.current?.querySelector<HTMLImageElement>(".leaflet-image-layer");
    if (!m || status || !source || !image?.naturalWidth) return;
    const bounds = m.getBounds();
    const corners = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].map(n=>n.toFixed(5));
    const context = [
      "Center " + center + " (latitude, longitude) · Zoom " + level,
      "Bounds (west, south, east, north) " + corners.join(", "),
      "Distance NM · Depths requested in " + displayDepth + " · Verify bridge units separately."
    ].join(" · ");
    setSnapshot({image,context});
  }
  function share() {
    const c = map.current?.getCenter().wrap();
    if (!c) return;
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("lat",c.lat.toFixed(5));
    url.searchParams.set("lon",c.lng.toFixed(5));
    url.searchParams.set("view",level < 11 ? "coast" : level < 14 ? "approach" : "harbor");
    if (!Object.values(views).some(z => z === level)) url.searchParams.set("zoom", String(level));
    setLink(url.href);
  }
  return <>
    <form onSubmit={e=>{e.preventDefault(); void search(String(new FormData(e.currentTarget).get("place")).trim());}}>
      <input required name="place" aria-label="Place or coordinates" placeholder="Harbor, town or lat, lon" maxLength={150} onChange={()=>{searchId.current++;setMessage("");setPlaces([]);}} />
      <button disabled={!center}>Find</button>
    </form>
    <div role="status">{message}</div>
    {places.map((p,i)=><button className="match" key={i} onClick={()=>go(p.location.y,p.location.x)}>{p.address}</button>)}
    {!valid(lat,lon) && !center && bad && <p>Invalid chart coordinates.</p>}
    <div ref={panel} className={expanded ? "chartPanel expanded" : "chartPanel"}>
    <nav aria-label="Chart view">{Object.entries(views).map(([name,z])=>
      <button key={name} aria-pressed={level===z} onClick={()=>map.current?.setZoom(z,{animate:false})}>{name}</button>)}
      <button className="expandChart" onClick={toggleScreen} aria-label={expanded ? "Exit full screen" : "Full screen"} title={expanded ? "Exit full screen" : "Full screen"}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d={expanded ? "M3 9H9V3 M15 3V9H21 M21 15H15V21 M9 21V15H3" : "M3 9V3H9 M15 3H21V9 M21 15V21H15 M9 21H3V15"}/>
        </svg>
        <span>{expanded ? "Exit" : "Full screen"}</span>
      </button>
    </nav>
    <div className="chartFrame">
      <div ref={target} aria-label="Interactive NOAA chart" />
      <div className="chartActions">
        <Legend ask={status || !source ? undefined : ask} />
        <button disabled={!!status || !source} onClick={ask} aria-haspopup="dialog">Ask Ernest</button>
      </div>
      {snapshot && <Ask snapshot={snapshot} close={()=>setSnapshot(undefined)} />}
      {status && <div className="notice" role="status">{status}
        {status.startsWith("Chart unavailable") && <button onClick={()=>{ retry.current = Date.now(); map.current?.fire("moveend"); }}>Retry</button>}
      </div>}
      {!status && source && <span>{source}</span>}
      {!status && scale.nm > 0 && <div className="nauticalScale" style={{width:scale.width}}>{scale.nm} NM</div>}
    </div>
    <div className="chartUnits">
      <span>Distance <b>NM</b></span>
      <button disabled={!!status || !source} onClick={() => {
        depth.current = displayDepth === "ft" ? "m" : "ft";
        map.current?.fire("moveend");
      }}>{status || !source ? "Depths —" : "Depths requested in " + displayDepth + " · Compare " + (displayDepth === "ft" ? "m" : "ft")}</button>
      <strong>Bridge units unverified</strong>
    </div>
    {expanded && <div className="reviewStrip"><span>{center}</span><span>Not for navigation</span></div>}
    </div>
    <div className="center"><div>{center === "32.75500, -79.88000" && <strong>{bad ? "Invalid link. " : ""}Example · Charleston Harbor<br/></strong>}{center}</div>
      <button onClick={share}>Share view</button></div>
    {link && <label>Chart link · Select to copy<input readOnly value={link} onFocus={e=>e.target.select()} /></label>}
    <details><summary>Check chart units and convert meters to feet</summary>
      <p>NM means nautical miles. Each visit starts with a request for depths in feet. Compare the same soundings in meters at the same zoom. Chart labels are part of NOAA’s image. If the values do not change as expected, treat the units as unknown.</p>
      <p>Check the specific bridge span, opening position, units and vertical datum in the Coast Pilot and current chart notes. Charted clearance varies with water level. Only enter values independently confirmed in meters.</p>
      <label>Confirmed meters <input type="number" min="0" step="any" inputMode="decimal" value={meters} onChange={e=>setMeters(e.target.value)} /></label>
      <output>{meters && Number.isFinite(Number(meters)) && Number(meters) >= 0 ? (Number(meters)/0.3048).toFixed(2) + " ft (rounded)" : ""}</output>
    </details>
    <details><summary>Open a chart from ChatGPT</summary>
      <p>Select the text below and copy it into your conversation and name a place or use the location you just discussed.</p>
      <blockquote>Give me a clickable Ernest chart link for this place. Verify the approximate center from a reliable source. Replace LAT and LON with signed decimal degrees in {origin}/charts?lat=LAT&amp;lon=LON&amp;view=approach . Use coast, approach or harbor for the view. Ask if the location is ambiguous. Leave chart interpretation to me.</blockquote>
    </details>
  </>;
}
