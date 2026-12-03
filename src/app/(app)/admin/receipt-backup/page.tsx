import { ReceiptBackup } from "@/components/admin/receipt-backup";
import { PageHeader } from "@/components/layout/page-header";
import { requireUser } from "@/lib/auth";
import { driveConfigured } from "@/lib/google-drive";

export default async function ReceiptBackupPage() {
  await requireUser("/admin/receipt-backup");
  return (
    <div className="space-y-6">
      <PageHeader title="Receipt backup" description="A copy of every receipt picture in Google Drive, ready to share." />
      <ReceiptBackup configured={driveConfigured()} />
      <div className="space-y-2 rounded-lg border p-4 text-sm">
        <p className="font-medium">One-time setup (about 10 minutes, with the Google account that should own the folder)</p>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>Follow the steps in <code>docs/GOOGLE_DRIVE.md</code> (Google Cloud project, Drive API, OAuth client, then <code>node scripts/google-drive-auth.mjs</code>).</li>
          <li>Put <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> and <code>GOOGLE_REFRESH_TOKEN</code> in the app&apos;s private settings on the server and restart the app.</li>
          <li>Come back here and press <strong>Copy all receipts to Google Drive</strong>. Then open <strong>Petty Cash Receipts</strong> in your Drive and share the folder.</li>
        </ol>
      </div>
    </div>
  );
}
