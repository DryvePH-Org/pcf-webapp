import { Download, FileArchive, Settings2 } from "lucide-react";

import { ReceiptBackup } from "@/components/admin/receipt-backup";
import { PageHeader } from "@/components/layout/page-header";
import { Fold, GlanceCard, GlanceGrid, mainButton } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { driveConfigured } from "@/lib/google-drive";
import { cn } from "@/lib/utils";

export default async function ReceiptBackupPage() {
  await requireUser("/admin/receipt-backup");
  const w = (await getMessages()).settings.backup;
  const configured = driveConfigured();
  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} />
      <GlanceGrid early>
        <GlanceCard icon={FileArchive} title={w.zip} hint={w.zipHint} width="split">
          <p className="text-[15px] leading-snug">{w.zipSay}</p>
          <p className="text-[13px] leading-snug text-muted-foreground">{w.zipDrive} <a className="font-semibold text-brand-text underline underline-offset-4" href="https://drive.google.com" target="_blank" rel="noreferrer">Google Drive</a>, {w.zipDriveEnd}</p>
          <Button nativeButton={false} className={cn(mainButton, "mt-auto sm:self-start")} render={<a href="/api/receipts-zip" download />}><Download />{w.zipButton}</Button>
        </GlanceCard>
        <ReceiptBackup configured={configured} />
      </GlanceGrid>
      {/* for the person who looks after the server: file names and settings stay as they are written there */}
      <Fold icon={Settings2} title={w.setup} hint={w.setupHint}>
        <ol className="max-w-[70ch] list-decimal space-y-2 pl-5 text-sm leading-relaxed [overflow-wrap:anywhere]">
          <li>Follow the steps in <code>docs/GOOGLE_DRIVE.md</code> (Google Cloud project, Drive API, OAuth client, then <code>node scripts/google-drive-auth.mjs</code>).</li>
          <li>Put <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> and <code>GOOGLE_REFRESH_TOKEN</code> in the app&apos;s private settings on the server and restart the app.</li>
          <li>Come back here and press <strong>{w.driveButton}</strong>. Then open <strong>Petty Cash Receipts</strong> in your Drive and share the folder.</li>
        </ol>
      </Fold>
    </div>
  );
}
