"use client";

import { useRef, useState } from "react";
import { OpenChatGPT } from "@/components/open-chatgpt";

const references = [
  ["U.S. Chart No. 1", "https://nauticalcharts.noaa.gov/publications/us-chart-1.html", "NOAA · Symbols, abbreviations and chart conventions"],
  ["U.S. Coast Pilot", "https://nauticalcharts.noaa.gov/publications/coast-pilot/index.html", "NOAA · Local descriptions, channels and bridge spans"],
  ["Light List", "https://www.navcen.uscg.gov/light-list-annual-publication", "USCG · Individual aids, positions and light characteristics"],
  ["Navigation Rules", "https://www.navcen.uscg.gov/navigation-rules-amalgamated", "USCG · Steering, lights, shapes and sound signals"],
  ["Electronic navigational charts", "https://nauticalcharts.noaa.gov/charts/noaa-enc.html", "NOAA · Coverage, products and updates"],
  ["Local Notices to Mariners", "https://www.navcen.uscg.gov/local-notices-to-mariners-by-cg-district", "USCG · Recent changes by district"],
] as const;

const topics = [
  ["Depths and contours", "I", "31", "A sounding gives a depth at one point. A thin depth contour joins points of equal depth. Blue often marks shallower water. Check the units and sounding datum before comparing values. A sounding is not a live depth reading."],
  ["Rocks, wrecks and obstructions", "K", "Wk · Obstn", "Wk means wreck and Obstn means obstruction. A dotted danger line can enclose a hazard. A blue patch or dotted circle alone cannot identify it. Check the enclosed symbol, any least depth and nearby notes."],
  ["Buoys and beacons", "Q", "G “93”", "G indicates green and 93 identifies the aid. A buoy floats. A beacon is fixed. Match the shape, color, number and position with the Light List."],
  ["Lights and fog signals", "P, R", "Fl G 4s", "A flashing green light repeats every four seconds. Fl R means flashing red. F means fixed. The period covers the full cycle. A magenta flare indicates a light. Check nearby arcs against the fog signal symbols in section R."],
  ["Bridges and overhead clearances", "D", "clr 181ft", "The label gives 181 feet of vertical clearance for the indicated span. A nearby clr 57ft can refer to a different span. Verify the printed unit, opening position and height datum. Water level affects available clearance. The depth setting does not establish bridge units."],
  ["Channels and traffic routes", "M", "TSS", "TSS means traffic separation scheme. Arrows can indicate traffic direction. Read the line pattern, arrows and labels together. A magenta line alone does not identify a channel edge."],
  ["Restricted and special areas", "N", "Anchorage", "An anchor can identify an anchorage. A boundary with additional marks can indicate limits or restrictions. Check the chart note and Coast Pilot for the activities, dates and area covered."],
  ["Seabed and bottom types", "J", "S · M · R", "In a bottom description, S means sand, M means mud and R means rock. The same letters can mean something different in a light description."],
  ["Colors and abbreviations", "A, B, P", "NM · ft · m", "NM means nautical miles, ft means feet and m means meters in a measurement. Magenta can identify lights, routing or limits. Match the entire symbol and its context in Chart No. 1."],
] as const;

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g,"");
}

export function Legend({ context }: {context: () => string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [filter,setFilter] = useState("");
  const [prompt,setPrompt] = useState("");
  const [feedback,setFeedback] = useState("");
  const query = normalize(filter);
  const matches = topics.filter(row => normalize(row.join(" ")).includes(query));

  function resetPanels() {
    dialog.current?.querySelectorAll("details[open]").forEach(el=>el.removeAttribute("open"));
    if (field.current) field.current.scrollTop = 0;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setFeedback("Copied. Paste into ChatGPT and add your question.");
    } catch {
      field.current?.focus();
      field.current?.select();
      setFeedback("Select the text and choose Copy.");
    }
  }

  return <>
    <button className="legendTrigger" aria-haspopup="dialog" onClick={()=>{
      resetPanels();
      setFilter("");
      setPrompt(context());
      setFeedback("");
      dialog.current?.showModal();
    }}>Legend</button>
    <dialog className="chartLegend" ref={dialog} aria-labelledby="legendTitle">
      <div className="legendTop">
        <h2 id="legendTitle">Chart legend</h2>
        <button onClick={()=>dialog.current?.close()}>Close</button>
      </div>
      <div className="legendBody">
        <input type="search" aria-label="Search chart symbols" placeholder="Try Fl G 4s, bridge or dotted" value={filter} onChange={e=>{resetPanels(); setFilter(e.target.value);}} />
        <details className="legendAction">
          <summary>Ask Ernest about this view</summary>
          <p>Copy this into ChatGPT. Attach a screenshot for a specific symbol. The text includes location and scale only when a chart is loaded. No image is sent automatically.</p>
          <textarea aria-label="Chart context" ref={field} readOnly value={prompt} onFocus={e=>e.currentTarget.select()} />
          <button onClick={copy}>Copy context</button> <OpenChatGPT />
          <div role="status">{feedback}</div>
        </details>
        <details className="legendAction">
          <summary>Official reference library</summary>
          <p>Open the publisher’s site to check the current edition and corrections.</p>
          {references.map(([name,url,note])=><p key={name}><a href={url} target="_blank" rel="noreferrer">{name} ↗</a><br/><small>{note}</small></p>)}
          <p>If a Coast Guard link fails, search by publication name at <a href="https://www.navcen.uscg.gov/" target="_blank" rel="noreferrer">USCG Navigation Center ↗</a>.</p>
        </details>
        <p>Examples for review. Section letters refer to U.S. Chart No. 1.</p>
        {!matches.length && <p>No match. Try one word or check <a href={references[0][1]} target="_blank" rel="noreferrer">Chart No. 1 ↗</a>.</p>}
        {matches.map(([title,section,example,description])=>
          <details key={title + filter} open={query ? true : undefined}>
            <summary>{title}</summary>
            <b>{example}</b>
            <p>{description}</p>
            <a href={references[0][1]} target="_blank" rel="noreferrer">Chart No. 1 · {section} ↗</a>
          </details>)}
      </div>
    </dialog>
  </>;
}
