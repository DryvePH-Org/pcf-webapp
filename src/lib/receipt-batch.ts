// "Extract all receipts": the custodian's pictures are read one at a time, with a pause between them, so the reading
// service (Groq) is never hit with a burst. When it asks us to slow down, the queue waits as long as it says and
// goes on by itself. Only the supplier and the TIN are ever filled in, and only where they are still empty: the
// amount, the date and everything already typed stay exactly as they are.

export const BATCH_GAP_SECONDS = 6;
export const BATCH_MAX_WAITS = 3;
export const BATCH_MAX_WAIT_SECONDS = 90;

export type BatchLine = { id: string; path: string; supplier: string; tin: string };

export type ExtractResult =
  | { ok: true; suggestion: { supplier?: string; tin?: string }; warnings: string[] }
  | { ok: false; error: string; retryAfter?: number };

export type LineStatus = "waiting" | "reading" | "paused" | "filled" | "unclear" | "failed" | "skipped" | "stopped";

export type BatchEvent =
  | { type: "status"; id: string; status: LineStatus; error?: string }
  | { type: "fill"; id: string; patch: { supplier?: string; tin?: string }; warnings: string[] }
  | { type: "pause"; seconds: number; reason: "limit" | "gap" };

export type BatchSummary = {
  filled: number;
  unclear: number;
  failed: number;
  skipped: number;
  stopped: number;
  warnings: string[];
  firstError: string | null;
};

const empty = (value: string) => value.trim() === "" || value.trim().toUpperCase() === "N/A";

// A line is read when it has a picture and still lacks its supplier or its TIN ("N/A" counts as not filled in).
export function needsExtraction(line: BatchLine): boolean {
  return line.path !== "" && (empty(line.supplier) || empty(line.tin));
}

// What may be written from a reading: the supplier and the TIN, and only into a field that is still empty.
export function fillablePatch(line: BatchLine, suggestion: { supplier?: string; tin?: string }) {
  const patch: { supplier?: string; tin?: string } = {};
  if (empty(line.supplier) && suggestion.supplier?.trim()) patch.supplier = suggestion.supplier.trim();
  if (empty(line.tin) && suggestion.tin?.trim()) patch.tin = suggestion.tin.trim();
  return patch;
}

export type BatchDeps = {
  extract: (line: BatchLine) => Promise<ExtractResult>;
  onEvent: (event: BatchEvent) => void;
  sleep: (ms: number) => Promise<void>;
  shouldStop: () => boolean;
  gapSeconds?: number;
};

// Counts down in whole seconds so the screen can show it; gives up at once when asked to stop.
async function pause(seconds: number, reason: "limit" | "gap", deps: BatchDeps) {
  for (let left = Math.ceil(seconds); left > 0; left--) {
    if (deps.shouldStop()) return;
    deps.onEvent({ type: "pause", seconds: left, reason });
    await deps.sleep(1000);
  }
  deps.onEvent({ type: "pause", seconds: 0, reason });
}

export async function runExtractionQueue(lines: BatchLine[], deps: BatchDeps): Promise<BatchSummary> {
  const summary: BatchSummary = { filled: 0, unclear: 0, failed: 0, skipped: 0, stopped: 0, warnings: [], firstError: null };
  const queue = lines.filter(needsExtraction);
  for (const line of lines) {
    if (!needsExtraction(line)) {
      summary.skipped++;
      deps.onEvent({ type: "status", id: line.id, status: "skipped" });
    } else deps.onEvent({ type: "status", id: line.id, status: "waiting" });
  }

  for (let index = 0; index < queue.length; index++) {
    const line = queue[index];
    if (deps.shouldStop()) {
      for (const rest of queue.slice(index)) {
        summary.stopped++;
        deps.onEvent({ type: "status", id: rest.id, status: "stopped" });
      }
      return summary;
    }
    deps.onEvent({ type: "status", id: line.id, status: "reading" });

    let result: ExtractResult = { ok: false, error: "The receipt could not be read." };
    for (let waits = 0; ; waits++) {
      try {
        result = await deps.extract(line);
      } catch {
        result = { ok: false, error: "Extraction interrupted. Enter the details yourself or try again." };
      }
      if (result.ok || !result.retryAfter || waits >= BATCH_MAX_WAITS || deps.shouldStop()) break;
      deps.onEvent({ type: "status", id: line.id, status: "paused" });
      await pause(Math.min(result.retryAfter + 1, BATCH_MAX_WAIT_SECONDS), "limit", deps);
      if (deps.shouldStop()) break;
      deps.onEvent({ type: "status", id: line.id, status: "reading" });
    }

    if (!result.ok) {
      if (deps.shouldStop() && result.retryAfter) {
        summary.stopped++;
        deps.onEvent({ type: "status", id: line.id, status: "stopped" });
      } else {
        summary.failed++;
        summary.firstError ??= result.error;
        deps.onEvent({ type: "status", id: line.id, status: "failed", error: result.error });
      }
    } else {
      const patch = fillablePatch(line, result.suggestion);
      summary.warnings.push(...result.warnings);
      if (Object.keys(patch).length === 0) {
        summary.unclear++;
        deps.onEvent({ type: "status", id: line.id, status: "unclear" });
      } else {
        summary.filled++;
        deps.onEvent({ type: "fill", id: line.id, patch, warnings: result.warnings });
        deps.onEvent({ type: "status", id: line.id, status: "filled" });
      }
    }

    if (index < queue.length - 1 && !deps.shouldStop()) await pause(deps.gapSeconds ?? BATCH_GAP_SECONDS, "gap", deps);
  }
  summary.warnings = [...new Set(summary.warnings)];
  return summary;
}
