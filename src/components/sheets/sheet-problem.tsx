import { Callout } from "@/components/shared/callout";
import { sheets as en } from "@/i18n/en/sheets";
import { sheetProblem } from "@/lib/sheets/book-status";

// The last read of a sheet, in words: amber when the read was kept and the sheet needs a look, red when nothing arrived.
// Without words it is English, as on the printed report.
export function SheetProblem({ syncError, w = en.problem }: { syncError: string | null; w?: typeof en.problem }) {
  const problem = sheetProblem(syncError);
  return problem ? <Callout tone={problem.kind === "warning" ? "warning" : "danger"} title={w[problem.kind]}>{problem.text}</Callout> : null;
}
