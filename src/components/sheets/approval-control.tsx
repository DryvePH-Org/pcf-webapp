'use client';
import { toast } from 'sonner';
import { celebrate } from "@/components/chewy/celebrate";
import { useState } from 'react';
import { usePending } from '@/lib/use-single-flight';
import { useRouter } from 'next/navigation';
import { previewSheetApproval,confirmSheetApproval } from '@/actions/sheet-approval';
import { ResponsiveDialog } from '@/components/shared/responsive-dialog';
import { Button } from '@/components/ui/button';
import { MoneyText } from '@/components/shared/money-text';
type Preview=Extract<Awaited<ReturnType<typeof previewSheetApproval>>,{ok:true}>;
export function SheetApprovalControl({id,retry=false}:{id:string;retry?:boolean}){
 const router=useRouter();const [preview,setPreview]=useState<Preview|null>(null);const [pending,setPending,isBusy]=usePending();const [message,setMessage]=useState('');
 async function prepare(){if(isBusy())return;setMessage("");setPending(true);try{const result=await previewSheetApproval(id);if(result.ok)setPreview(result);else setMessage(result.error);}catch{setMessage('Could not load the sheet preview.');}finally{setPending(false);}}
 return <div className="space-y-2 print:hidden"><Button className="h-auto min-h-11 max-w-full whitespace-normal" disabled={pending} onClick={()=>void prepare()}>{pending?'Preparing…':retry?'Review sheet update and retry':'Review and approve liquidation'}</Button><p role="status" className="text-sm">{message}</p><ResponsiveDialog open={Boolean(preview)} onOpenChange={open=>{if(!open&&!pending)setPreview(null);}} title="Confirm Google Sheets update" description="Review the destination and every expense before confirming.">
 {preview?<div className="min-w-0 space-y-4 break-words">{message ? <p role="alert" className="rounded-lg border border-destructive p-3 text-destructive">{message}</p> : null}<p><strong>{preview.summary.workbook}</strong><br/>{preview.summary.worksheet}</p><a className="tap-link underline" href={preview.summary.url} target="_blank" rel="noreferrer">Open this tab in Google Sheets</a><div className="space-y-3">{preview.summary.expenses.map(item=><div key={item.id} className="rounded border p-3 text-sm"><p>{item.expense_date} · {item.category}</p><p>{item.particulars}</p><p>{item.person} · {item.supplier} · {item.plate}</p><p>Voucher: {item.voucher} · Company: {item.company}</p><p>Receipt: {item.receipt_number||"Not supplied"} · TIN: {item.tin||"Not supplied"}</p><p>Supplier address: {item.address||"Not supplied"}</p><strong><MoneyText value={item.amount}/></strong></div>)}</div>{preview.summary.warning?<p className="rounded border p-3 text-sm">{preview.summary.warning}</p>:null}<p>{preview.summary.expenses.length} expense rows · Total <MoneyText value={preview.summary.total}/></p><p className="text-xs text-muted-foreground">If Google is unavailable, approval remains recorded with a pending update. Retry checks prevent duplicate entries.</p><Button className="h-auto min-h-11 w-full whitespace-normal" disabled={pending} onClick={async()=>{if(isBusy())return;setPending(true);try{const result=await confirmSheetApproval(preview.id);if(!result.ok)setMessage(result.error??'Could not confirm.');else{if(result.status==='synced')celebrate(result.message);else toast.warning(result.message);setMessage(result.message??'Update recorded.');setPreview(null);router.refresh();}}catch{setMessage('Connection interrupted. Refresh to check the saved status before retrying.');}finally{setPending(false);}}}>{pending?'Updating…':preview.retry?'Confirm sheet retry':'Approve and update Google Sheets'}</Button></div>:null}
 </ResponsiveDialog></div>;
}
