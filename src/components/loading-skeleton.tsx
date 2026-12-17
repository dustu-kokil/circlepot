type Layout = "page" | "grid" | "rows" | "form" | "field";

export function LoadingSkeleton({ label, layout = "page" }: { label: string; layout?: Layout }) {
  return (
    <div className={`loading-skeleton loading-skeleton-${layout}`} role="status">
      <span className="loading-label">{label}</span>
      <span className="skeleton-shapes" aria-hidden="true">
        <span /><span /><span />
      </span>
    </div>
  );
}
