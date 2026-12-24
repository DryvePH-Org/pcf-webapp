import { formatPHP } from "@/lib/money";
import { fileKind, PRINT_MARGIN_MM, PRINT_PAPERS, receiptGrid, receiptSheets, type PrintPaper, type PrintPicture, type ReceiptSize } from "@/lib/receipt-print";

export type LoadedPicture = PrintPicture & { url: string; ratio: number };

// The receipt paper: up to nine receipts on a sheet, each with its line number and amount from the form.
export function ReceiptPrintSheets({ pcv, name, pictures, separate, paper, size, afterForm }: {
  pcv: string;
  name: string;
  pictures: LoadedPicture[];
  // PDF and HEIC files, which are printed by themselves
  separate: PrintPicture[];
  paper: PrintPaper;
  size: ReceiptSize;
  // the form is printed first, so the receipts start on a new sheet
  afterForm: boolean;
}) {
  const sheets = receiptSheets(pictures, size);
  return sheets.map((sheet, index) => {
    const { columns, rows } = receiptGrid(sheet.map((picture) => picture.ratio), paper);
    return (
      <section
        key={sheet[0].path}
        data-receipt-sheet
        className="mb-0 hidden break-inside-avoid flex-col overflow-hidden text-[10px] leading-tight text-black print:flex"
        style={{
          // a little short of the page, so rounding never pushes out an empty sheet
          height: `${PRINT_PAPERS[paper].height - 2 * PRINT_MARGIN_MM - 1}mm`,
          breakBefore: index > 0 || afterForm ? "page" : "auto",
        }}
      >
        <header className="mb-[2mm] flex shrink-0 items-end justify-between gap-3 border-b border-black pb-[1mm]">
          <p className="min-w-0 truncate"><b className="text-xs">Receipts · <span className="font-mono">{pcv}</span></b> · {name}</p>
          <p className="shrink-0">Receipt sheet {index + 1} of {sheets.length}</p>
        </header>
        {index === 0 && separate.length ? (
          <p className="mb-[2mm] shrink-0">Printed separately: {separate.map((file) => `${file.line ?? file.particulars} (${fileKind(file.path)})`).join(", ")}</p>
        ) : null}
        <div
          className="grid min-h-0 flex-1 gap-[4mm]"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
        >
          {sheet.map((picture) => (
            <figure key={picture.path} className="flex min-h-0 min-w-0 flex-col">
              <figcaption className="mb-[1mm] shrink-0">
                <p className="flex justify-between gap-2 font-bold">
                  <span className="min-w-0 truncate">{picture.line ?? "Custodian"}{picture.pictures > 1 ? ` (${picture.picture} of ${picture.pictures})` : ""}</span>
                  <span className="shrink-0 tabular-nums">{formatPHP(picture.amount)}</span>
                </p>
                <p className="truncate">{picture.particulars}</p>
              </figcaption>
              <div className="relative min-h-0 flex-1">
                {/* eslint-disable-next-line @next/next/no-img-element -- a private signed link, printed at its full size */}
                <img src={picture.url} alt={`Receipt ${picture.line ?? ""}`} className="absolute inset-0 size-full object-contain object-top" />
              </div>
            </figure>
          ))}
        </div>
      </section>
    );
  });
}
