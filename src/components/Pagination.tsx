export default function Pagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 text-xs"
      style={{ borderTop: "1px solid #2e2e4a", color: "#8888aa" }}
    >
      <div className="flex items-center gap-3">
        <span>
          Showing <strong className="text-white">{start}–{end}</strong> of{" "}
          <strong className="text-white">{totalItems.toLocaleString()}</strong>
        </span>
        <select
          value={pageSize}
          onChange={(e) => {
            onPageSizeChange(Number(e.target.value));
            onPageChange(1);
          }}
          className="px-2 py-1 rounded-lg text-xs text-white outline-none"
          style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
        >
          <option value={25}>25 / page</option>
          <option value={50}>50 / page</option>
          <option value={100}>100 / page</option>
        </select>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="px-3 py-1.5 rounded-lg font-medium disabled:opacity-40 hover:bg-white/5"
          style={{ background: "#13131f", border: "1px solid #2e2e4a", color: "#e8e8f0" }}
        >
          ← Prev
        </button>
        <span className="px-2.5 text-white font-medium">
          Page {safePage} / {totalPages}
        </span>
        <button
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="px-3 py-1.5 rounded-lg font-medium disabled:opacity-40 hover:bg-white/5"
          style={{ background: "#13131f", border: "1px solid #2e2e4a", color: "#e8e8f0" }}
        >
          Next →
        </button>
      </div>
    </div>
  );
}
