import { findLedgerBoundary } from './grid';
import { z } from 'zod';
import type { Cell, SheetExpense } from './types';
const cellText=(c?:Cell)=>String(c?.effectiveValue?.stringValue??c?.userEnteredValue?.stringValue??c?.formattedValue??c?.effectiveValue?.numberValue??c?.userEnteredValue?.numberValue??'').trim();
const numeric=(c?:Cell)=>c?.effectiveValue?.numberValue??c?.userEnteredValue?.numberValue;
// A sheet with no voucher column (MAD Selling) carries the number at the start of PARTICULARS, as "[SEL-0001] ...".
const LEADING_VOUCHER=/^\[([A-Z][A-Z0-9]{0,3}-\d{4,})\]/;
export function parseExpenseRows(book:string,sheetId:number,title:string,rows:Cell[][]): SheetExpense[] {
 const header=rows.findIndex(r=>r.some(c=>cellText(c).toUpperCase()==='DATE')&&r.some(c=>cellText(c).toUpperCase()==='OUT'));
 if(header<0)return [];
 const names=rows[header].map(c=>cellText(c).toUpperCase());
 const col=(...labels:string[])=>names.findIndex(n=>labels.includes(n));
 const date=col('DATE'), out=col('OUT'), particulars=col('PARTICULAR','PARTICULARS'),category=col('TAG','EXPENSE TYPE');
 if(particulars<0||out<0||category<0)return [];
 const boundary=findLedgerBoundary(rows,header,out);
 const value=(r:Cell[],...labels:string[])=>cellText(r[col(...labels)]);
 return rows.flatMap((r,index)=>{
  if(index<=header||(boundary>=0&&index>=boundary))return [];
  const amount=numeric(r[out]),detail=cellText(r[particulars]),tag=cellText(r[category]);
  if(amount===undefined||!Number.isFinite(amount)||amount<=0||!detail)return [];
  const serial=numeric(r[date]); let expenseDate:string|null=null;
  if(serial!==undefined&&serial>30000&&serial<80000)expenseDate=new Date(Date.UTC(1899,11,30)+Math.floor(serial)*86400000).toISOString().slice(0,10);
  if(expenseDate===null){const iso=cellText(r[date]);if(z.iso.date().safeParse(iso).success)expenseDate=iso;}
  return [{book_id:book,sheet_id:sheetId,sheet_name:title,source_row:index+1,expense_date:expenseDate,amount:Math.round(amount*100)/100,particulars:detail,category:tag,
   voucher:col('PCF#','PCF VOUCHER #')>=0?value(r,'PCF#','PCF VOUCHER #'):(detail.match(LEADING_VOUCHER)?.[1]??''),person:value(r,'POINT PERSON'),supplier:value(r,'COMPANY / PAYEE','PAYEE/COMPANY'),plate:value(r,'PLATE','PLATE#'),receipt_number:value(r,'SI/OR#','SI#'),tin:value(r,'TIN NUMBER','TIN'),address:value(r,'ADDRESS'),company:value(r,'COMPANY')|| (book==='dryve'?'DRYVE':'MAD')}];
 });
}
