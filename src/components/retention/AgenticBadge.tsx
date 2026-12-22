interface AgenticBadgeProps {
  /** Completed agentic workflows today (from the daily retention stats). */
  count: number;
}

/**
 * Retention loop — agentic milestone badge, rendered next to the chat input.
 * Pure display: the count comes from the daily stats snapshot; crossing the
 * BYOK-early-trigger threshold is decided by ByokPrompt itself.
 */
export function AgenticBadge({ count }: AgenticBadgeProps) {
  if (!count) return null;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300"
      title={`${count} agentic workflow${count === 1 ? "" : "s"} completed today`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
      {count} agentic {count === 1 ? "run" : "runs"} today
    </span>
  );
}

export default AgenticBadge;
