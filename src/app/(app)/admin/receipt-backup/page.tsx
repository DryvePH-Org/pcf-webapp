import { ReceiptBackup } from "@/components/admin/receipt-backup";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { driveConfigured } from "@/lib/google-drive";

export default async function ReceiptBackupPage() {
  await requireUser("/admin/receipt-backup");
  return (
    <div className="space-y-6">
      <PageHeader title="Receipt backup" description="A copy of every receipt picture in Google Drive, ready to share." />
      <div className="space-y-3 rounded-lg border p-4">
        <p className="font-medium">Fastest: download everything as one ZIP</p>
        <p className="text-sm text-muted-foreground">
          No Google setup needed. The ZIP holds every receipt picture in the folder <strong>Petty Cash Receipts</strong>, sorted by fund, month and voucher number. Unzip it, drag the folder into <a className="underline underline-offset-4" href="https://drive.google.com" target="_blank" rel="noreferrer">Google Drive</a>, then press Share. It can take about a minute to prepare.
        </p>
        <Button nativeButton={false} className="min-h-11" render={<a href="/api/receipts-zip" download />}>
          Download all receipts (ZIP)
        </Button>
      </div>
      <ReceiptBackup configured={driveConfigured()} />
      <div className="space-y-2 rounded-lg border p-4 text-sm">
        <p className="font-medium">Automatic copying: one-time Google setup (about 10 minutes, with the Google account that should own the folder)</p>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>Follow the steps in <code>docs/GOOGLE_DRIVE.md</code> (Google Cloud project, Drive API, OAuth client, then <code>node scripts/google-drive-auth.mjs</code>).</li>
          <li>Put <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> and <code>GOOGLE_REFRESH_TOKEN</code> in the app&apos;s private settings on the server and restart the app.</li>
          <li>Come back here and press <strong>Copy all receipts to Google Drive</strong>. Then open <strong>Petty Cash Receipts</strong> in your Drive and share the folder.</li>
        </ol>
      </div>
    </div>
  );
}
