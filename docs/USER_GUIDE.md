# User guide

One short page per role. Everyone signs in the same way.

## Signing in (everyone)

1. Ask an administrator to create your account with your email, password, and role.
2. Open the app and enter your email and password, then click **Sign in**.

No email code is needed. If you cannot sign in, ask an administrator to check
that your account is active and that you have the correct credentials.

The app is installable: on a phone, use your browser's **Add to Home Screen**
(or **Install app** in the account menu on desktop).

## The one rule to remember

**Cash on hand + released vouchers = the fund amount.** The dashboard shows this
equation for the fund. Budget requests and their approval do not reduce cash;
only recording the actual cash release does.

## Request a budget (everyone)

All roles can request a budget, including users whose main role is **Requester**.

1. Open **Budget Requests → Request a budget**. Enter your name, amount, and
   purpose, then choose a fund. Its assigned custodians appear beside its name.
2. Submit. The request shows **Awaiting custodian review**. A custodian assigned
   to that fund or another admin can approve it or reject it with a reason.
3. After approval, a custodian prepares the linked PCV. Request approval itself
   does not hand out cash and does not replace the PCV's approval rules.
4. Open your request to track its status and linked voucher's cash release.
   Use **Print** or **Export CSV** on the detail page. The list exports its
   displayed page (20 records) and supports status and own-request filters.

You can cancel your submitted or approved request before a voucher is created.
Rejected requests are retained; submit a new request if the budget is still
needed. You cannot review or prepare a voucher for your own request.

Standalone requesters see their own requests and linked voucher summaries, not
fund balances or other employees' requests. Staff retain their main-role access.

## Large requests need an approver first

Each fund has an **approval limit** (default ₱3,000, set by the admin on the Funds
page) and a **per-transaction limit** (the most one request or voucher may be; a
request above it is refused when it is made).

Requests **below** the approval limit are approved by the custodian alone, and
their vouchers are released straight away and reviewed later. A request **at or
above** the approval limit takes one more step:

1. The custodian approves the request. It now shows **Awaiting approver**.
2. An independent approver (never the requester, and never the custodian who
   reviewed it) approves it, or rejects it with a reason. An administrator can do
   this step too. This holds even for a custodian's own request when the fund
   lets custodians approve their own.
3. Only then can the custodian create the voucher and **Release cash**. The voucher
   needs no second approval, because the approver already cleared the budget.
   A request an approver has approved can be made into a voucher for up to the approved
   amount, even above the per-transaction limit. The limit only stops a custodian
   from going over it without an approver.

A request that needs an approver can never be approved without one: the database refuses
it, whoever tries. Anything above the per-transaction limit needs an approver too. If an
administrator lowers a fund's limits, any waiting request that now needs an approver goes
back to **Awaiting approver** by itself, and the approver is notified in the app.

The custodian prepares the voucher for anyone's request. An approver prepares it only
for a custodian's own request in the funds they are assigned to.

Requests that were approved before this rule keep the old path: the approver
approves the voucher itself before release.

**Reimbursements.** When an approved liquidation shows the employee spent more than
the advance, the extra is a reimbursement. If the spending is at or above the
approval limit, or above the fund's per-transaction limit, an approver approves
the extra payment first. Any approver of the fund or an administrator can do it,
even if they approved the liquidation. Only the employee being paid cannot approve
their own reimbursement (except a custodian who is also the fund's approver, see below). Then the custodian records it as paid.

## What an approver can approve

An approver can approve anything in the funds they are assigned to, for anyone's
items except their own: budget requests, vouchers, liquidations (including the
Google Sheets approval), extra reimbursements, cash settlements, cancelling an
unused advance, and replenishments. An approver cannot act in funds they are not
assigned to. A fund with no assigned approver can be handled by any approver, so
nothing gets stuck. Administrators can act in every fund. Custodians keep their
own duties.

## A custodian who is also the approver

Some custodians are part of management. An administrator can make such a person the approver of a fund they hold:
**Fund assignments → the fund → Custodian and approver → Choose**. It is for that person in that fund only.

In that fund they approve, in the pages they already use:

- requests of any amount, in one tap, their own included;
- vouchers and extra reimbursements that need an approver, their own included;
- the replenishment they prepared, **after Accounting reviewed it**. The button is on the replenishment, and on Telegram
  if they linked it.

What stays the same: Accounting reviews every replenishment first and records the cash handover, and going below zero
still needs an administrator. A person in Accounting cannot be given this. Every approval of their own item is in the
audit log ("Approved their own"). It ends when an administrator turns it off or when the person is taken off the fund.
An approver who is also assigned to the fund can still act; remove them under **Assigned approver** if only the
custodian should.

## Your charts on the dashboard (requester, custodian, approver)

Under your cards the dashboard shows **Your activity**: a few numbers and charts of the last six months, for you only.

- **Requester:** the budget you asked for each month, how your requests ended (approved, waiting, rejected, cancelled), how long an answer takes, the cash you received against what you spent, and where your spending went by category.
- **Custodian:** the cash released each month in your funds, the liquidations you reviewed, where the money was spent by category, and your vouchers by stage.
- **Approver:** the vouchers and amounts you approved each month, how fast you approve, what is waiting for you by age, where the approved money went, and the budget requests you decided.

Point at a bar to see its exact amount. Each chart also has a plain table for screen readers. A chart with nothing to show says so instead of drawing an empty picture.

## The numbers beside the menu (everyone)

A number beside a page in the side menu (or a dot on the phone's bottom bar) tells you where to look.

- **Amber number: work for you.** Something is waiting for you to do, such as a request to review, a voucher to approve, a liquidation to finish or a cash settlement. It stays until the work is done, even if you open the page.
- **Blue number: news.** Something changed that you only need to see, such as a decision on your request. It goes away as soon as you open that page. Opening one record clears only the news about that record.

The numbers refresh when you move to another page, when you come back to the app, and every minute.

## Notifications: the bell and email (everyone)

The **bell** at the top of every page shows what needs you or changed on your
work, with a red number for unread items. Tap one to open it (it is then marked
read), or choose **See all notifications**. You can also turn emails on or off
there. The bell is always on; it keeps your notifications for 30 days after you
read them.

**Email** is only for things that need you or that you must know, for example:
a budget request or liquidation to review, a voucher to approve, corrections to
make, your cash being ready (your liquidation is then due within 48 hours), a
replenishment to review, and your account. Everything else (a voucher approved
or voided, a cash settlement recorded, and so on) is bell-only. Each morning at
8:00 you get one short summary, only if something is waiting on you.

Who is told follows the fund's rules: a custodian's own request goes to the
fund's assigned approver, or to nobody when the fund lets custodians approve
their own (administrators and accounting see that in their bell). You are never
notified about something you did yourself.

Under **Notifications** you can turn off the action emails and the morning
summary. Account emails are always sent. Admins can see every email the app
sent, and any that failed or were skipped, under **Admin → Notifications**.

---

## Liquidation and reimbursement (everyone)

After cash is handed over, the PCV shows **Liquidation pending**. Open the
released voucher through your Budget Request and choose **File liquidation**.
For a voucher created directly, its preparer files liquidation from the PCV page.

Liquidation is due within 48 hours of cash release. You can still ask for one
more budget while it is open, so two advances at most: the one to liquidate and
one request on its way to cash. A new request waits until you submit one of
them, and any liquidation past its 48 hours blocks new requests until it is
submitted.

1. Check your name and the amount received, then enter department and filing date.
2. Replace the initial voucher lines with what was actually spent. Each line has
   particulars, amount, category, and one receipt (JPEG/PNG/WebP/PDF, up to 5 MB),
   or a reason why no receipt is available. Images are compressed before upload.
   A long receipt, both sides of it or several photos can be added with **Add
   pictures** under the line (up to 5 more per line, several can be chosen at
   once). The first picture stays in the receipt box; the others are numbered
   Picture 2, 3 and so on, and the custodian sees all of them.
   The form saves itself as you type and keeps a copy on your device, so a page
   that reloads does not lose your work or your pictures.
   At the top of the form, **Plate number for all particulars** fills the plate
   on every particular at once. If one particular has a different plate, change
   it inside that particular and it keeps its own (tap "Use the plate above" to
   make it follow again). The **N/A** button next to it marks every particular's
   plate N/A in one tap. The custodian's receipt review has the same plate
   field, plus **Mark every empty field N/A** for supplier, TIN, plate and
   receipt number; it only fills fields that are still empty.
3. Save a draft or submit for custodian review. To report a completely unused
   advance, remove all expense lines and explain why nothing was spent.
4. A custodian assigned to the fund, or another administrator, approves or flags
   it with a reason. You cannot review your own liquidation. If flagged, correct
   it and resubmit; previous submissions and receipt references remain in history.

   Filed it by mistake? Choose **Withdraw liquidation** on its page and say why.
   It goes back to a draft with its expenses and pictures, and the custodian is
   told. This works only until the custodian starts: once they save a receipt
   review, approve or flag it, or prepare it for the Google Sheet, ask them to
   flag it instead. It is also not possible after you asked for another budget,
   because filing this liquidation is what allowed that request. On Telegram,
   use the ↩️ Undo button within 10 minutes instead.
5. The form calculates the cash return or reimbursement. Approval alone never
   changes cash. A custodian records the full exact difference only after money
   is actually returned or paid. Partial settlements are not supported yet.

If additional payment takes actual spending to the fund's approval threshold,
or above its per-transaction limit, an approver or admin must authorize it before
payment. Only the employee being paid cannot authorize their own extra payment.
Reimbursement cannot exceed the available cash, and cannot be paid while the
voucher is flagged. A return can still be recorded.

**Print** on the detail page prints the liquidation and all its receipts in one
go, on separate paper: the form first, then the receipts, up to 9 on a sheet.
Each receipt shows its line number and amount from the form. To change it, use
**Choose what to print**: leave out the form, the receipts or one receipt, make
the receipts larger (up to 4 on a sheet), or pick A4, short or long bond. The
next print includes everything again; only the paper size is remembered. PDF and
HEIC files cannot go on the receipt paper: the app lists them so you can open
and print each one. You can also export the saved form. Submitted/approved forms
are locked; only flagged forms can be corrected by their owner. A fully unused
advance closes when its entire cash return is recorded, without replenishment.

## Custodian

You hold the fund and hand out the cash.

**Review budget requests** — open **Budget Requests**, filter to requests
awaiting review, and inspect the name, fund, amount, and purpose. The queue
includes your own requests and those for funds assigned to you. You cannot
review your own request. Approve or reject with a reason. For an approved
request, **Create linked voucher** opens the existing voucher form with its
fund, requester, amount, and purpose prefilled. Choose categories and check
all lines. One request can produce one voucher; its total cannot exceed the
approved budget. Draft edits keep that ceiling too. A request at or above the
fund's approval limit also needs an approver before its voucher is prepared.

**Record an expense**
1. **Vouchers → New voucher**. Fill in date and payee, then add a line for each
   thing bought: particulars, amount, and category. Use **Add line** when one
   payee was paid for several items; the voucher total is the sum of the lines
   (up to 20) and can't exceed the per-transaction limit.
   Attach a photo of the signed paper voucher if available; enter the details
   manually. Paper voucher photos are saved with the voucher and can be copied
   to Google Drive when configured.
2. Attach a receipt photo (on a phone this opens the camera).
   No receipt? Give a reason instead.
   A draft can be corrected later: open it and tap **Edit** to change the payee,
   date or lines (the receipt and release stay on the voucher page). Once a
   voucher is submitted or released it is locked.
3. **Save draft** to finish later, or **Save and release cash** to hand over
   the money now. Releasing lowers your expected cash by that amount.

**Restore the fund** — when cash runs low, **Replenishments → New
replenishment**. It bundles up to 100 oldest vouchers whose liquidation is
approved and cash difference settled, excluding flagged vouchers. The total is
actual expenses, not the original advances. Check the receipts and totals, then
**Submit to accounting**.

You only see the funds an administrator has assigned to you. If you have none,
the dashboard says so; ask an administrator. When your funds change you get an
email.

A flagged voucher shows the approver's reason. Resolve the issue with the
approver. Cash stays counted, and replenishment is blocked until the flag is
resolved. Released money cannot be erased by voiding a voucher.

## Approver

Approvers can also **prepare their own vouchers** (Vouchers → New voucher), with the
same steps as a custodian: lines, receipt, edit a draft, release or submit for
approval. You can never approve a voucher you prepared; another approver or an
admin has to. Large ones submitted by you go to the other approvers and admins.


You review expenses after the cash is out.

1. **Approvals** lists released vouchers, oldest first.
2. Open one and check the receipt and details.
3. **Approve** if it's fine, or **Flag** with a reason if something is wrong.
   Flagging does not take cash back. Actual returns and additional payments are
   recorded through liquidation settlement.

You can't review a voucher you prepared yourself.

## Asking for a budget by Telegram

Requesters who find the website hard to use can ask for a budget with a **voice message** on Telegram.
An administrator links each person (**Administration -> Telegram -> Make link**) and sends them the link;
they tap it once.

1. The requester sends a voice message: the amount and what it is for (Filipino, English or both).
2. The bot replies with a summary: **amount, reason and fund**.
3. They check it. **Palitan ang halaga / dahilan / fund** corrects it, by voice or typing.
4. They tap **Submit**. It becomes a normal budget request, with the same limits and approvals as on the website.
5. When the custodian approves or rejects it, the bot tells the requester.

**Choosing the fund.** If only one fund can take requests, the bot uses it. With several, the bot lists each fund
**with its custodian** (the person to ask about it) as buttons in the same message. The fund the person used last is
first, marked ⭐. If they say a fund's name ("para sa DRYVE"), it is picked for them. Submit appears only after a
fund is chosen, and the summary shows the fund and who will review it.

Nothing is submitted without a tap on **Submit**. A request made this way says "sent by Telegram" on its page.

## Filing a liquidation by Telegram

The same bot files a liquidation for an advance you received.

1. Send a **photo of a receipt** (as a photo, not a file), or type `/liquidate`. With more than one advance the bot asks which one.
2. Put a few words in the caption, with the amount last: `gasolina 450`. Without a caption the bot asks what it was for, and reads the amount from the receipt. A plate number in the caption is never taken for the amount.
3. Send one photo per receipt. The bot shows the list, the total, and what you return or what is reimbursed.
4. **More pictures of one receipt** (a long receipt, or both sides): send the extra photo with the caption `+`, or tap **Ayusin ang linya** -> the receipt -> **Dagdag na larawan**. Up to 5 more per receipt.
   **One receipt with several particulars**: **Ayusin ang linya** -> the receipt -> **Hatiin ang resibo**, then type one part per line with its amount last (`bolt 120`, then `hose 300`). The parts must add up to the receipt amount.
5. Check the card. **Ayusin ang linya** changes, splits or removes a receipt; **Palitan ang department** changes the department (asked once, then remembered).
6. Tap **Submit**. It becomes your ordinary liquidation and the custodian reviews it as usual, so the custodian still enters the supplier, TIN, tag and plate.

A one-page guide in Filipino for staff is in `docs/TELEGRAM_GUIDE_FIL.md` (print it or send it in chat). After this update an administrator presses **Connect the bot to this site** once more on the Telegram page, so the chat shows a Menu button with Liquidate, Help and Cancel.

If the bot says the advance was started on the website or sent back by the custodian, finish it on the website. An unfinished Telegram liquidation is dropped after two days.

## Filing a liquidation for someone who cannot use the website

Only the person who received the cash can normally file their liquidation. When that person cannot use the
website (for example, they ask for budgets by Telegram), a **custodian of the fund**, or an administrator, can file it for them:

1. Open the voucher. Under **Liquidation** it says the liquidation is not filed, and a custodian sees
   **File liquidation for <name>**.
2. Fill in the actual expenses, attach the receipts you have, and choose **Submit for review**.
3. It is still **their** liquidation. Its page shows **Filed by <you> for <name>**, and the name is kept in its history.
4. The employee is told (in the app, by email, and on Telegram if they use it), so they can say if something is wrong.

**Who reviews it.**
- **A custodian of the fund who filed it may review and approve it herself.** Each decision is written to the audit
  log ("filed and reviewed by the same custodian"), and administrators and accounting get a notice in the bell.
- **An administrator who filed it may not review it.** Another custodian, the fund's approver or another
  administrator does. The system refuses it at every step.
- **An extra reimbursement** (spending above the cash received and above the fund's limits) is never approved by the
  person who filed the liquidation; the independent approver does that.
- **Replenishment** is still approved by accounting and then an approver, whoever filed the liquidations in it.
- A custodian who is no longer assigned to the fund can no longer edit or review what she filed.

If it is flagged for corrections, the person who filed it and the employee can both fix it.

## A fund that lives in the database only (no Google Sheet)

When an administrator creates a fund, **Keep this fund's ledger in the database only** makes it a fund with
no Google Sheet and no Grokbot. This is chosen when the fund is created and cannot be changed once it has vouchers.

- Everything is recorded in the app. The Excel file for the fund is made from the app (see below).
- The administrator types the fund's **expense tags**, one per line. The custodian picks one for each expense
  while reviewing receipts. Change the list later by editing the fund.
- After the custodian has saved the receipt review, they press **Approve liquidation**. Nothing is written to
  a sheet, and nothing waits for Grokbot.
- A replenishment of this fund has no sheet marker.
- Funds that write to a Google Sheet work exactly as before.

## Excel ledger export (a backup that does not depend on Google Sheets)

**Accounting → Excel ledger export** builds each fund's ledger as an Excel file from the
app's own records. The Google Sheet is not read, so the file is correct even when the sheet is not.

1. An administrator uploads each fund's own Excel ledger once (in Google Sheets: **File → Download →
   Microsoft Excel**). Every fund keeps its own layout, formulas and summary blocks. The export uses
   the first ledger tab (the current period) and leaves out the older tabs, so the file you download
   is one period only. A balance forwarded that used to follow an older tab keeps the value it had.
   Download the sheet again and use **Replace template** when a new period starts or the layout changes.
2. **Check first** shows how many rows were filled and whether the file closes at the balance the app
   expects. **Download Excel** saves the file.
3. The PCF number printed is the paper voucher number, the same as the sheet shows.
4. Amounts typed into the sheet by hand (input VAT, an additional fund) are not in the app. They stay as
   the template has them, and the check lists them.
5. A **PCF APP EXPORT** tab at the end of the file records when it was made and whether it matched.

## Accounting: where the figures come from

The Accounting page shows **the app's own records** by default: every approved liquidation, the moment it is
approved. Nothing waits for the Google Sheet, and a fund that keeps its ledger in the database only appears
too. Each entry opens its liquidation.

Use **Records from → Google Sheet copy** to see what Grokbot last brought back from the sheet instead. Comparing the two
shows what was typed into a sheet by hand, or what a sheet is behind on. The Worksheet filter exists only for the
sheet copy.

## Accounting

Use **Fund assignments** to assign one or more active custodians to each fund.
Fund amounts, limits, categories, and user accounts remain administrator settings.
Assignments take effect immediately and are recorded in the audit trail.


You review replenishment requests and watch the numbers. **Budget Requests**
also lets you inspect every request and its linked voucher. Budget-request review
and voucher preparation belong to custodians/admins.

1. **Replenishments** shows released vouchers and why each is ready or excluded.
   Open a submitted request and follow each liquidation link to review receipts,
   reasons, versions, actual expenses, and cash settlement. Category totals use
   liquidation expenses.
2. **Approve**, or **Reject** with a note (the vouchers go back to the pool so
   the custodian can bundle them again).
3. After approving, **Mark as replenished and close** once the cash has been
   actually received into the fund. Approval alone does not restore cash. The
   batch is rechecked on submission, approval, and closing. A later voucher flag
   blocks closing; reject the batch and rebuild after resolving it. Rejected
   batches retain their original voucher/expense snapshots.

Also yours: voucher CSV export and the **Audit Trail** (every change, with who
and when). Vouchers and replenishment forms can be printed.

## The sheet queue (custodians and administrators)

**Sheet queue** (in the menu) shows every approved liquidation and replenishment on its way to the Google Sheet, for your funds. An administrator sees all funds.

- Everything the bot writes into the sheet as text (names, particulars, suppliers, plates, receipt numbers) is in **capital letters**, whatever was typed in the app. This applies to liquidations approved from now on. Rows already in the sheet are not changed.
- **Waiting** has a number: your place in line. The bots take **one job at a time, oldest first**, across every fund, so a busy day never overloads them.
- **Sending** means a bot has the job. It usually takes a few minutes.
- **Written** means the bot wrote it and reported back to the app. A second label under it says whether the app has read the sheet yet.
- **Not reported back yet** (under Sending) means the bot has the job, and the sheet may already show the entry, but the app cannot show it until the bot tells the app. If this takes more than about 10 minutes the job is sent again by itself.
- **Reported back, reading the sheet** means the bot has told the app. The app is reading the sheet, and the balance updates shortly.
- **Reported back, app updated** means the app has read the sheet after this entry, so the balance matches.
- **Reported back, sheet not read** means the app could not read the sheet. Ask Accounting to press **Read the sheet now**.
- **Waiting to retry** means the bot did not start the job. It is put back in the queue and tried again after a wait that grows each time. After three tries it needs a person.
- **Needs attention** shows the reason in plain words. Nothing was written. Press **Retry** to send it again.
- **Needs attention, "started but has not finished for N minutes"** means a bot took the job and then went quiet for 15 minutes, usually because its Google connection expired. Reconnect Google in the bot first, then press **Retry**. The bot checks the sheet before it writes, so nothing is written twice.

At the top, a yellow box **The sheet and the app do not agree** lists what the last read of the sheet found: a voucher number in the sheet that the app does not know (a typo, an old number, or a row typed by hand, with the number it probably should be), a voucher that Grokbot wrote but whose number is no longer in the sheet, or an amount that matches nothing. Fix the sheet (or tell Accounting); each line clears by itself at the next read once the sheet and the app agree. Accounting sees the same lines on the Accounting page.

The page refreshes by itself while something is moving. After a job is written, the app reads the sheet back, but only once the last waiting job for that sheet is done, so the bot is not asked to read a sheet that is about to change again.

## Correcting a liquidation filed wrongly (administrators)

Open the liquidation. An administrator sees **Administrator correction** with **Send back or delete…**.

1. The window first checks the liquidation and says what stops it, if anything: a recorded cash return or
   reimbursement, a replenishment that includes it, or Grokbot writing it right now. Fix that first.
2. Choose **Send back as a draft** (the owner keeps her lines and pictures, fixes them and submits again) or
   **Delete it** (everything is removed and she starts a new liquidation of the same advance).
3. Write the reason and type **your own password**. Nothing happens without both. The correction is logged with your
   name, the time and the reason.
4. If it had been written to the Google Sheet, the app says so. Grokbot clears those rows with a one-off message
   (see `docs/ops/phase68-admin-correction-rollout.md`), then press **Read the sheet now** on the workbook card.

## When accounting changes something in the Google Sheet

Grokbot reads the sheet back after every approved liquidation, and an
administrator or accounting can ask for a read at any time (**Read the sheet now**
on the workbook card of the Accounting page, and on the workbook's settings card).
Each workbook card shows when the sheet was last read. After two days without a
read it turns amber ("Read 5 days ago. Edits made by hand in the sheet since then
are not in the app yet"), and the **Accounting** menu entry shows an amber number,
because a hand edit (a changed tag, for example) only reaches the app when the sheet
is next read. Press **Read the sheet now**, and the app takes the change in a few minutes. Whatever it reads is always kept; a problem in the
sheet is shown as a warning on the workbook, never a reason to lose the read.
The app then compares the sheet with its own records by voucher number, amount
and particulars. A tag changed by hand in the sheet (for example NCE - MEALS
to NCE - REPRESENTATION) is copied into the app and listed on the Accounting
page under **Changes from the Google Sheet**. An amount that matches nothing,
or a tag the sheet does not list, is listed under **To check** and clears when
the sheet and the app agree again. Amounts are never changed from the sheet.

## Reading a replenishment report

A replenishment report holds only the vouchers that were bundled into it when it
was prepared. The box **What this report covers** at the top says how many
expenses and vouchers that is, their numbers and dates, the day it was
prepared, and the amount it replaces. Expenses recorded after that are not in
it; the box shows how many are waiting for the next replenishment. The Google
Sheet and the Accounting page count everything on the ledger, so their totals
can be higher than the report. The same box is printed on the paper copy.

## The summary of accounts per replenishment

Every fund keeps one Google Sheet tab, and the SUMMARY OF ACCOUNTS in the sheet adds up that whole tab. The app shows
the same summary for a part of it: open **Replenishments**, then **Summary of accounts**, choose the fund if you see
more than one, and pick:

- **Current fund**: the expenses after the last green marker, so what is not replenished yet.
- **#15** (or another number): the expenses replenishment #15 paid back, and whether their total is the same as the
  amount of its green marker.
- **Whole tab**: every expense in the tab.

Custodians see their own fund; Accounting and administrators see every fund. The choice is only yours: nobody else's
screen changes, and nothing is written in the Google Sheet. **Print** and **Export CSV** give the summary on screen. A
replenishment's own page has a **Summary of accounts** button once its green marker has a number.

The figures come from the app's last read of the sheet, and the page says when that was. The sheet is read after every
approved liquidation and replenishment; Accounting and administrators can press **Read the sheet now** after a hand
correction. Replenishments of older tabs are not listed.

## The replenishment timeline and the cash handover

Every replenishment page has a **Timeline**: prepared, Accounting approved,
approver approved, the sheet marker (with its number, for example
REPLENISHMENT #13), cash handed to the custodian, and the fund's budget
restored in the app, each with who did it and when. When Accounting presses
**Confirm cash handed to custodian** she enters the **day the cash really
changed hands** (today by default; choose an earlier day if the cash went out
before the approvals were recorded) and the **amount handed over** (the approved
amount by default). If the amount is different, a note explaining why is
required. Both are kept and shown in the timeline and on the paper copy. The
page also shows **Where is the money?**: the fund, minus what was spent, minus
cash still out, so the app's expected cash and the sheet's balance can be
compared.

The Requests, Vouchers and Liquidations lists show a short line under the
status, such as "Liquidation: Awaiting custodian review" or "Settlement: Cash to
return ₱129.50": where that item stands in the whole trail.

## "A new version of the app is ready"

When the app is updated while a page is open, a blue notice appears at the
bottom: **A new version of the app is ready.** Finish what you are typing, then
press **Reload now** (or **Later** to hide it for a few minutes). Without a
reload, a page left open across an update can fail with "Could not submit the
request". Liquidation drafts save themselves, so a reload loses nothing there.

## Who gets notified

A notification goes to the people involved with that fund and that record: the
fund's custodians and approvers, the person who made it, and accounting for
replenishments. It never goes to everyone with a role. An administrator is told
only when nobody else is assigned to act (for example a fund with no approver),
and for the self-approval audit alerts. The daily summary email counts only a
custodian's or approver's own funds; accounting and administrators see all.

## Following a request from start to finish

The request, voucher and liquidation pages show a **trail** at the very top:
Budget request, Voucher, Liquidation, Settlement. Each step says where it
stands (done, waiting, stopped or not yet) and every step that already exists
is a tap away, so you can jump between a request, its voucher and its
liquidation without searching. Settlement opens the settlement section of the
liquidation. On a phone the trail is one line, "Trail · step 3 of 4", that you
tap to open the list.

## Administrator

You can do everything above, plus set the system up.

- **Admin → Users**: create a user with their email, password, and role, change roles, deactivate people who
  leave. For a custodian, the **Funds** column shows what they hold; click
  **Assign** or **Change** and tick the funds they should have. A custodian can
  hold many funds, and a fund can have several custodians; ticking a fund never
  takes it from another custodian. Before you deactivate a custodian or change
  their role, take them off their funds.
  When you create a user or reset a password you type it twice; the eye button
  shows or hides both boxes, and **Generate a strong one** fills both with a
  password you can copy and send. **Remove** deletes a person completely (their
  login too), but only someone who never did anything in the system: a person
  who made requests, vouchers or liquidations, still holds a fund, or is an
  assigned approver cannot be removed. Deactivate them instead, which keeps the
  history. You cannot remove your own account.
- **Admin → Funds**: create the fund, set its amount, per-transaction limit,
  low-balance warning level, and its custodians (tick as many as you need; each
  can prepare and release their own vouchers and request
  replenishments for it). Changing the fund amount changes the equation, so
  you're warned first.
- **Admin → Categories**: add, rename, or deactivate (never delete) categories.
- **Voiding**: only unreleased vouchers can be voided, with a reason. Released
  advances must be resolved through liquidation and actual cash settlement.
  Financial records and audit history are retained.


### Receipt backup

**Administration > Receipt backup** has a **Download all receipts (ZIP)** button: no Google setup, every receipt
picture in one ZIP sorted by fund, month and voucher number. Unzip it, drag the folder into Google Drive, and share it.
It also copies every receipt picture to a Google Drive folder you can share (see
`docs/GOOGLE_DRIVE.md` for the one-time Google setup). Press **Copy all receipts to Google Drive**; it shows its
progress and can be pressed again at any time without making duplicates. New receipts are copied by themselves when
a liquidation is approved.

### Data deletion center

Open **Administration → Data deletion**. Choose a deletion type and optional
fund, custodian, date range, or test-fund filter, then select **Preview deletion**.
Review the counts in the confirmation dialog and type the requested phrase
exactly to enable deletion. **Cancel** closes the preview without deleting data.
Accounts, Google workbook contents, and the audit trail are retained. A full
reset clears fund assignments and disables sheet automation until reassigned.
Use **Retry pending file cleanup** if a prior removal was interrupted.


## Requester expenses and custodian receipt review

1. The requester submits a budget request. The custodian reviews it and creates
   a voucher. The existing fund limit determines whether an Approver must approve
   before cash release.
2. Voucher creation contains the date, payee, and particulars with amounts.
   The voucher number is made by the app: the fund's letters and a number
   counted for that fund, such as `B-0039` (Buying), `D-0020` (DRYVE) or
   `OPR-0002` (Operations Parts & Repairs). It is never typed, never reused,
   and it is the same number written on the paper voucher and in the Google
   Sheet, so Accounting sees one number everywhere. A voucher made before this
   change keeps its old number in the search (type the old `PCV-2026-0019` and
   it is found).
3. After spending, the requester files liquidation with their locked account name
   and filing date, department, particulars, amounts, and optional plate numbers.
   Every expense needs a receipt picture. Received cash comes from the voucher.
   Spent, return due, and reimbursement due are calculated automatically.
4. The custodian verifies the physical receipts and completes separate receipt
   entries. Entries may split or combine receipt amounts, but their sum must match
   the requester total. Enter the supplier, TIN or NON VAT, exact CE/NCE workbook
   tag, transaction or liquidation date, plate, and optional invoice number.
5. The review is one card per expense, with the numbers up top and a bar showing
   **how many entries are ready**. An entry turns green ("Ready") when it can be saved; until
   then it says what is missing ("To do: tag, your check"). Entries that are not ready are
   open, ready ones fold up (click the heading to open or close any entry).
   In each entry: **Add receipt photo** (or leave it empty if there is no receipt), then the
   **Supplier**, the **TIN or NON VAT**, and the **tag** (and the **company** where the sheet has
   one). **N/A** sits inside the supplier and TIN fields. Everything else, the description, amount,
   date, plate and receipt number, is under **More details**, already filled in from the request.
   Tick the check box at the bottom of the entry once you compared it with the physical receipt.
   **Read supplier and TIN** (also done by itself when a photo is attached) fills in
   only the **supplier and TIN** from the picture. It never changes the amount, the date, the
   tag, the plate or the receipt number, so a misread picture cannot change what was spent.
   **Extract all receipts** (top of the card) reads every attached photo in one go. The photos are read **one at a time with a short pause between them**, so the reading service is never overloaded. A bar shows where it is ("Reading receipt 2 of 5") and every entry shows its own state. If the service asks for a pause, the screen counts it down and goes on by itself. Press **Stop** to end it after the receipt being read. It fills in **only the supplier and TIN that are still empty**: anything you typed, the amount and the date are never changed. Keep the page open while it runs.
   **Shortcuts** (folded, under the bar) holds **one plate for all entries** and **Mark every empty field N/A**.
   The bar at the bottom stays in view with the reviewed total and **Save receipt review**. The Google Sheets preview is available after saving.
   Confirming approval queues the reviewed receipt entries for the assigned
   workbook. Input VAT remains excluded.

## Replenishment approvals and actual cash handover

The custodian bundles approved, settled voucher expenses and submits the request.
Accounting reviews the request and vouchers, then sends it to an independent
Approver. Every replenishment requires this approval. Accounting records the
actual cash handover only after approval. This restores the corresponding cash
and requests the next numbered Google worksheet. Approval alone does not move
cash. Existing open accounting approvals also require the new Approver stage.
