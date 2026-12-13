"use client";

import { useEffect, useRef, useState } from "react";
import { OpenChatGPT } from "@/components/open-chatgpt";

export type Snapshot = { image: HTMLImageElement; context: string };
const starter = "Which symbols and labels stand out here? Explain them using U.S. Chart No. 1. Separate what you can see from assumptions.";
const label = "NOAA Chart Display · For review only · Not for navigation";

// Render captions outside the image so no soundings or notices are hidden.
// A single PNG survives targets that discard text when sharing a file.
function compose(snapshot: Snapshot, question: string) {
  const canvas = document.createElement("canvas");
  const {image, context} = snapshot;
  const width = Math.max(720, image.naturalWidth);
  const height = Math.round(image.naturalHeight * width / image.naturalWidth);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  const size = Math.max(20, Math.round(width / 48));
  const font = "600 " + size + "px sans-serif";
  const small = "400 " + Math.round(size * 0.85) + "px sans-serif";
  const lines: {text:string; font:string}[] = [];
  function wrap(text:string, style:string) {
    ctx!.font = style;
    let line = "";
    for (const word of text.split(/\s+/)) {
      if (line && ctx!.measureText(line + " " + word).width > width - 48) {
        lines.push({ text:line, font:style });
        line = "";
      }
      line += (line ? " " : "") + word;
    }
    lines.push({ text:line, font:style });
  }
  wrap(question,font);
  wrap(label,small);
  wrap(context,small);
  const step = Math.ceil(size * 1.36);
  const top = lines.length * step + 32;
  canvas.width = width;
  canvas.height = top + height;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0,0,width,canvas.height);
  ctx.fillStyle = "#143943";
  lines.forEach((line,i)=>{
    ctx.font = line.font;
    ctx.fillText(line.text,24,12+(i+1)*step,width-48);
  });
  ctx.drawImage(image,0,top,width,height);
  return canvas;
}

export function Ask({snapshot, close}: {snapshot: Snapshot; close: ()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [input,setInput] = useState(starter);
  const question = input.trim() || starter;
  const [bundle,setBundle] = useState<{question:string; file:File; url:string; share:boolean}>();
  const [failed,setFailed] = useState(false);
  const [feedback,setFeedback] = useState("");
  const ready = bundle?.question === question ? bundle : undefined;
  useEffect(()=>{
    dialog.current?.showModal();
  },[]);
  useEffect(()=>{
    let active = true;
    let url = "";
    const timer = window.setTimeout(()=>{
      try {
        compose(snapshot,question).toBlob(blob=>{
          if (!active) return;
          if (!blob) { setFailed(true); return; }
          const file = new File([blob],"Ernest-chart.png",{type:"image/png"});
          url = URL.createObjectURL(file);
          setBundle({question,file,url,share:navigator.canShare?.({files:[file]}) ?? false});
        },"image/png");
      } catch { setFailed(true); }
    },150);
    return ()=>{ active = false; clearTimeout(timer); if (url) URL.revokeObjectURL(url); };
  },[question,snapshot]);

  async function copy() {
    if (!ready) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({"image/png":ready.file})]);
      setFeedback("Copied. Paste once in ChatGPT and send.");
    } catch { setFeedback("Clipboard unavailable. Save the image and attach it in ChatGPT."); }
  }

  async function share() {
    if (!ready) return;
    try { await navigator.share({files:[ready.file]}); }
    catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setFeedback("Sharing unavailable. Try Copy image or Save image.");
    }
  }

  return <dialog ref={dialog} className="chartLegend chartAsk" aria-labelledby="askTitle" onClose={close}>
    <div className="legendTop">
      <h2 id="askTitle">Ask Ernest</h2>
      <button onClick={()=>dialog.current?.close()}>Close</button>
    </div>
    <div className="legendBody">
      <label>Your question<textarea rows={4} maxLength={360} placeholder={starter} value={input} onFocus={e=>{if(input===starter)e.target.select();}} onChange={e=>{setInput(e.target.value);setFeedback("");}} /></label>
      {failed ? <>
        <p>This browser couldn’t export the NOAA image. Take a screenshot and paste this combined text with it.</p>
        <textarea aria-label="Question and chart context" readOnly value={[question,label,snapshot.context].join("\n")} onFocus={e=>e.target.select()} />
      </> : <>
        <p>One image includes your question, chart, coordinates and units. {ready?.share ? "Choose ChatGPT in the share menu if listed, or copy and paste once." : "Copy and paste once into ChatGPT."}</p>
        {ready?.share && <button onClick={share}>Share image</button>}
        <button disabled={!ready} onClick={copy}>Copy image</button>
        <div role="status">{feedback}</div>
      </>}
      <div className="askLinks"><OpenChatGPT />{ready && <a href={ready.url} download="Ernest-chart.png">Save image</a>}</div>
      {ready && <div className="askPreview" role="img" aria-label="Preview of chart with question" style={{backgroundImage:"url("+ready.url+")",aspectRatio:Math.max(720,snapshot.image.naturalWidth)/Math.max(1,snapshot.image.naturalHeight+280)}}/>}
    </div>
  </dialog>;
}
