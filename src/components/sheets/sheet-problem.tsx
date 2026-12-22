import { Callout } from "@/components/shared/callout";
import { sheetProblem } from "@/lib/sheets/book-status";

// The last read of a sheet, in words: amber when the read was kept and the sheet needs a look, red when nothing arrived.
export function SheetProblem({ syncError }: { syncError: string | null }) {
  const problem = sheetProblem(syncError);
  if (!problem) return null;
  return problem.kind === "warning" ? (
    <Callout tone="warning" title="The sheet was read, but please check this in Google Sheets">{problem.text}</Callout>
  ) : (
    <Callout tone="danger" title="The app could not read the sheet">{problem.text}</Callout>
  );
}
