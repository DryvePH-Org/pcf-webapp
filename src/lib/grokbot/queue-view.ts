// What a custodian sees for each job in the sheet queue, in plain words.

import { sheets as en } from "@/i18n/en/sheets";

import { isStuck } from "./recovery";

export type QueueStateKey = "waiting" | "retry_wait" | "sending" | "written" | "attention";

export type QueueOp = {
  status: string;
  runner_id: string | null;
  not_before: string | null;
  error: string | null;
  updated_at?: string | null;
};

export type QueueWords = typeof en.queue;

// What the bot left behind is English; the ones the app knows are said in the reader's language.
export function friendlyError(error: string | null, w: QueueWords = en.queue): string {
  const text = (error ?? "").trim();
  if (!text) return w.details.unfinished;
  if (/operation_id/i.test(text) && /match/i.test(text)) return w.details.wrongJob;
  if (/did not start this job after three tries/i.test(text)) return w.details.notStarted;
  return text.length > 220 ? `${text.slice(0, 217)}…` : text;
}

export function queueState(op: QueueOp, now = Date.now(), w: QueueWords = en.queue): { key: QueueStateKey; label: string; detail: string } {
  const say = (key: QueueStateKey, detail: string) => ({ key, label: w.states[key], detail });
  if (op.status === "completed") return say("written", w.details.written);
  if (op.status === "blocked" || op.status === "failed") return say("attention", friendlyError(op.error, w));
  if (isStuck(op, now)) return say("attention", w.details.stuck(Math.floor((now - Date.parse(op.updated_at as string)) / 60000)));
  if (op.status === "running") return say("sending", op.runner_id ? w.details.writing : w.details.sent);
  if (op.not_before && Date.parse(op.not_before) > now)
    return say("retry_wait", !op.error || /^The Grokbot did not start this job\./.test(op.error) ? w.details.retry_wait : op.error);
  return say("waiting", w.details.waiting);
}

// Place in line for the jobs still waiting to be handed to a bot (oldest first), starting at 1.
export function positionsInLine<T extends { id: string; status: string; created_at: string }>(ops: T[]): Map<string, number> {
  const waiting = ops.filter((op) => op.status === "queued").sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  return new Map(waiting.map((op, index) => [op.id, index + 1]));
}

// Whether the bot has told the app about the write. Until it does, the app cannot show the entry, even when the
// sheet already has it. After it does, the app reads the sheet back before its balance is up to date.
export type ReportKey = "not_reported" | "reading" | "synced" | "read_failed";

export type ReportOp = { status: string; runner_id: string | null; started_at: string | null; updated_at: string };
export type ReportBook = { last_synced_at: string | null; sync_error: string | null } | undefined;

export function reportStatus(op: ReportOp, book: ReportBook, now = Date.now(), w: QueueWords = en.queue): { key: ReportKey; label: string; detail: string } | null {
  const say = (key: ReportKey, detail = w.reports[key][1]) => ({ key, label: w.reports[key][0], detail });
  if (op.status === "running") {
    const minutes = op.started_at ? Math.floor((now - Date.parse(op.started_at)) / 60000) : 0;
    return say("not_reported", minutes >= 3 ? w.reportLate(minutes) : undefined);
  }
  if (op.status !== "completed") return null;
  if (book?.sync_error && book.last_synced_at && Date.parse(book.last_synced_at) < Date.parse(op.updated_at)) return say("read_failed");
  if (book?.last_synced_at && Date.parse(book.last_synced_at) >= Date.parse(op.updated_at)) return say("synced");
  return say("reading");
}
