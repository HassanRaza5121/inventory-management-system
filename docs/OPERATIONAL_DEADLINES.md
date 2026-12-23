# Operational deadlines and reminders

Dates use the office calendar in Asia/Karachi. **Due soon and overdue** appears on the signed-in workspace when the account has a matching record. It shows up to five items per type, ordered by due date. Asset returns, deliveries, clearance and count schedules appear from seven days before the due date. Software renewals appear from 30 days before renewal. Overdue items remain visible while the obligation is open. These reminders appear in the app.

| Workflow                  | Who can update it                                                                                                             | When the reminder clears                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Expected asset return     | Stores can set the date at issue or change it on the open handover. The date follows a transfer.                              | The asset is returned or the obligation is discharged.                                                 |
| Supplier delivery         | Procurement can record a promised date and an optional supplier or carrier reference on an approved or issued order.          | All ordered units have been accepted or the order is cancelled. A partial receipt leaves the rest due. |
| Employee clearance        | HR can set or change the date for an open case in its covered departments. IT sees cases waiting for its access-removal step. | The case closes. The IT reminder clears when access removal is confirmed.                              |
| Software renewal          | IT updates the existing renewal record. The current license scope controls visibility.                                        | The renewal date moves outside the reminder window.                                                    |
| Scheduled inventory count | IT or Executive creates the schedule, assigns an eligible Stores counter and starts a due occurrence.                         | The occurrence starts or the schedule is cancelled.                                                    |

## Workspace notifications

Open **Notifications** in the signed-in toolbar to see the reminders and actionable queues available to your account. The unread count tracks the entries in this menu. Open an entry to mark it as read and go to its workspace, or select **Mark all as read**. Read status is stored per account in the current browser. The menu refreshes while the workspace is open and when you return to the tab. An active blind count restricts the counter to their count work.

Use the **Theme** selector to choose Light, Dark or System. The workspace uses the same setting across modules. The browser remembers the choice independently of the signed-in account. The welcome and sign-in screens retain their own colors.

## Track supplier deliveries

Open **Requests and purchasing → Orders**. Select **Update supplier delivery** on an approved or issued order to record the promised date and the reference from your supplier or carrier. The order shows whether it is awaiting delivery, partially received or fully received. **Overdue deliveries** filters issued orders with a past promised date and a remaining quantity. Receipt posting continues to determine accepted quantities and inventory balances. Tracking references are recorded manually.

## Schedule cycle counts

Open **Inventory counts → Scheduled counts → Schedule a count**. Select an eligible counter, location, optional category, and first due date. Leave the repeat field blank for a one-time count or enter a repeat interval in days. The assigned counter can see their schedule.

An authorized reviewer starts the occurrence when it is due. The system captures the current stock and assets at that point and starts the normal blind workflow. Recurring schedules advance to the next future occurrence based on their original cadence. If several intervals elapse, opening the overdue occurrence advances past the missed intervals. Repeating the same start request returns the same count. Use **Cancel schedule** to stop future occurrences. A count already opened uses the normal count cancellation process.
