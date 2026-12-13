import Link from "next/link";
import { Suspense } from "react";
import Chart from "./chart";
import "leaflet/dist/leaflet.css";
import "./charts.css";

export const metadata = { title: "NOAA chart review · Ernest", robots: { index: false }, referrer: "no-referrer" as const };

export default function Page() {
  return <main className="chartReview">
    <header><Link href="/" prefetch={false}>← Ernest</Link><span>For review only · Not for navigation</span></header>
    <h1>NOAA chart review</h1>
    <Suspense fallback={<p>Opening chart…</p>}><Chart /></Suspense>
    <footer>
      <a href="https://nauticalcharts.noaa.gov/enconline/enconline.html">NOAA ENC Online ↗</a>
      <a href="https://nauticalcharts.noaa.gov/charts/noaa-custom-charts.html">Create a PDF ↗</a>
      <a href="https://nauticalcharts.noaa.gov/publications/coast-pilot/index.html">Coast Pilot ↗</a>
    </footer>
    <small>Place searches go to Esri. Map extents go to NOAA. Shared links include the chart center. Zoom changes the area shown. Chart coverage and detail vary.</small>
  </main>;
}
