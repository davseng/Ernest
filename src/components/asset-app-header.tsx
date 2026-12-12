import Link from "next/link";

import { AccountMenu } from "@/components/account-menu";
import { AssetSwitcher } from "@/components/asset-switcher";

export function AssetAppHeader({ assetId, assetName, email, assets }: {
  assetId: string;
  assetName: string;
  email?: string | null;
  assets?: { id: string; name: string; type: string }[];
}) {
  const homeHref = `/?asset=${assetId}`;
  return (
    <header className="site-header asset-app-header">
      <div className="asset-app-header-left">
        <Link className="brand" href={homeHref} aria-label={`Ernest home for ${assetName}`}>
          <span className="brand-mark" aria-hidden="true">E</span>
          <span className="brand-word">Ernest</span>
        </Link>
        {assets?.length ? <AssetSwitcher assets={assets} selectedAssetId={assetId} /> : <span className="asset-context" title={assetName}>{assetName}</span>}
      </div>
      <nav className="asset-app-actions" aria-label={`${assetName} navigation`}>
        <Link className="chat-return" href={homeHref}>Home</Link>
        <details className="manage-menu">
          <summary aria-label={`More for ${assetName}`} title="More">More</summary>
          <div className="manage-menu-panel">
            <p>{assetName}</p>
            <Link href={`/assets/${assetId}/guide`}>How to use Ernest</Link>
            <Link href="/charts">NOAA charts</Link>
            <Link href={`/assets/${assetId}/reviews`}>Updates &amp; reviews</Link>
            <Link href={`/assets/${assetId}`}>Boat settings</Link>
            <a href={`/assets/${assetId}/export`}>Download backup</a>
            <details className="advanced-records">
              <summary>Advanced</summary>
              <p>Website records</p>
              <Link href={`/assets/${assetId}/summary`}>Boat knowledge</Link>
              <Link href={`/assets/${assetId}/history`}>Maintenance history</Link>
              <Link href={`/assets/${assetId}/survey`}>Survey A/B status</Link>
              <Link href={`/assets/${assetId}/knowledge`}>Equipment</Link>
              <Link href={`/assets/${assetId}/inventory`}>Inventory</Link>
              <Link href={`/assets/${assetId}/evidence`}>Evidence</Link>
              <Link href={`${homeHref}&chat=new`}>Website chat &amp; history</Link>
              {process.env.VERCEL_ENV === "preview" ? <>
                <a href={`/assets/${assetId}/offline-export`}>Offline POC package</a>
                <a href="/offline-poc.html">Offline retrieval test</a>
                <a href="/offline-runtime-preview.html">Boat runtime preview</a>
              </> : null}
            </details>
          </div>
        </details>
        <AccountMenu email={email} compact />
      </nav>
    </header>
  );
}
