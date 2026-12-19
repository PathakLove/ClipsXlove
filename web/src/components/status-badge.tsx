const TONE: Record<string, string> = {
  queued: "bg-slate-500/20 text-slate-200",
  running: "bg-blue-500/20 text-blue-200",
  done: "bg-emerald-500/20 text-emerald-200",
  failed: "bg-red-500/20 text-red-200",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${TONE[status] ?? TONE.queued}`}>
      {status}
    </span>
  );
}
