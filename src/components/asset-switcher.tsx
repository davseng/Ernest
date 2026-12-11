import Link from "next/link";

export function AssetSwitcher({
  assets,
  selectedAssetId,
}: {
  assets: { id: string; name: string; type: string }[];
  selectedAssetId: string;
}) {
  const selected = assets.find((asset) => asset.id === selectedAssetId) ?? assets[0];

  if (assets.length < 2) return <span className="asset-context">{selected?.name}</span>;
  const others = assets.filter(asset => asset.id !== selected.id);

  return (
    <details className="asset-switcher">
      <summary>
        <span className="asset-switcher-label">{selected?.name ?? "Choose asset"}</span>
        <span aria-hidden="true">⌄</span>
      </summary>
      <div className="asset-switcher-menu">
        <p className="asset-switcher-heading">Current asset</p>
        <div className="asset-switcher-item active">
          <span>{selected.name}</span>
          <small>{selected.type}</small>
        </div>
        <details key={selected.id}>
          <summary>Other assets ({others.length})</summary>
          {others.map(asset => (
            <Link className="asset-switcher-item" key={asset.id}
              href={`/?asset=${encodeURIComponent(asset.id)}`}>
              <span>{asset.name}</span>
              <small>{asset.type}</small>
            </Link>
          ))}
        </details>
      </div>
    </details>
  );
}
