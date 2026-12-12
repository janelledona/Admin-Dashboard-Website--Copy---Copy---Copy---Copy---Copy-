export function KpiSkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl p-5 animate-pulse"
          style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
        >
          <div className="h-3 w-24 rounded bg-white/10 mb-4" />
          <div className="h-8 w-32 rounded-lg bg-white/15 mb-3" />
          <div className="h-3 w-28 rounded bg-white/10" />
        </div>
      ))}
    </div>
  );
}

export function ChartsSkeletonRow() {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      <div
        className="xl:col-span-2 rounded-2xl p-5 animate-pulse"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="h-4 w-48 rounded bg-white/15 mb-5" />
        <div className="h-[200px] w-full rounded-xl bg-white/5" />
      </div>
      <div
        className="rounded-2xl p-5 animate-pulse"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="h-4 w-40 rounded bg-white/15 mb-5" />
        <div className="h-[200px] w-full rounded-xl bg-white/5" />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      className="rounded-2xl p-5 animate-pulse"
      style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
    >
      <div className="h-4 w-40 rounded bg-white/15 mb-5" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="grid grid-cols-6 gap-4 py-3"
            style={{ borderBottom: "1px solid #2e2e4a33" }}
          >
            <div className="h-4 rounded bg-white/10 col-span-2" />
            <div className="h-4 rounded bg-white/10" />
            <div className="h-4 rounded bg-white/10" />
            <div className="h-4 rounded bg-white/10" />
            <div className="h-4 rounded bg-white/10" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function OrgCardsSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {Array.from({ length: 3 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl p-5 animate-pulse"
          style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="space-y-2">
              <div className="h-4 w-28 rounded bg-white/15" />
              <div className="h-3 w-36 rounded bg-white/10" />
            </div>
            <div className="h-6 w-16 rounded-xl bg-white/10" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="h-16 rounded-xl bg-white/5" />
            <div className="h-16 rounded-xl bg-white/5" />
            <div className="h-16 rounded-xl bg-white/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
