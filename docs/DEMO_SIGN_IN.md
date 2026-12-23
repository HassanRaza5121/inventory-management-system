# Private role-based demonstration

Open the private preview and select **Sign in**. Choose a role to see its synthetic username and password and fill the form. Sign in to view that account's workspace. Use **Back to workspace** from module pages and **Sign out** before switching roles.

| Account                              | Walkthrough                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| Administrator                        | Full product walkthrough with multiple roles.                                               |
| Employee                             | View personal equipment, acknowledge handovers, submit supply requests or request a return. |
| New Hire                             | Follow Maya Tariq’s Client Services request and acknowledge her laptop.                     |
| HR                                   | Submit equipment onboarding and manage clearance for covered departments.                   |
| Department Manager (Client Services) | Review and decide equipment requests for Client Services.                                   |
| Department Manager (Design)          | Review and decide requests for Design and Communications, including the Employee profile.   |
| Stores                               | Manage stock, receive orders, fulfill approved requests, verify returns and print labels.   |
| IT Head                              | Review equipment, assign repair work, record warranties and propose purchases.              |
| Technician                           | Work on assigned repairs and update warranty records in that scope.                         |
| Procurement                          | Compare supplier quotations, issue approved orders and track deliveries.                    |
| Finance                              | Review budgets, spending and orders awaiting Finance sign-off.                              |
| Executive                            | Give independent approvals and review reports and audit records.                            |
| Super Administrator                  | Provision accounts, assign roles and configure policies.                                    |

Use the dedicated role profiles to demonstrate permission boundaries. The Administrator combines several roles for a guided walkthrough. Actions that require independent actors still need separate accounts. Start with the [handover guide](HANDOVER.md) for example journeys.

## Work in two Chrome tabs on Windows

Update the checkout, open Docker Desktop and start the app from Ubuntu with `bash deploy/windows-inventory-demo.sh`. Open [the first sign-in](http://localhost:3000/sign-in) and [the second sign-in](http://review.localhost:3000/sign-in) in separate tabs. Choose **Employee** in the first tab and **Department Manager** with **Design and Communications** in the second tab. The other Department Manager profile covers Client Services.

The tabs share the same inventory records. Each address has its own browser sign-in cookie, so signing in or out on one address does not switch the account on the other. Requests, fulfillment lines and purchase orders refresh every five seconds while the page is visible, and refresh when you return to the tab. For a hosted preview with one address, use separate Chrome profiles or a regular window plus an Incognito window for the two roles.

## Use the guided scenarios

Open **Walkthroughs** from the signed-in toolbar. The guide shows the account for each step, the application screen and the result to verify. It includes an Employee supply request, HR onboarding, IT sample evaluation, shortage purchasing, Excel receiving, returns, repairs, expiry tracking, preventive maintenance, blind counts, clearance and audit review.

For the employee example, use **Design workshop notebooks** and sign in as **Department Manager** under **Design and Communications** to approve it. The **Client Services** Department Manager handles Maya’s request. IT evaluates a required supplier sample and proposes purchases for shortages. Finance and Executive perform the separate purchase approvals where required.

## Walk through Client Services onboarding

1. Sign in as **HR** and open **Requests and purchasing → Equipment requests and approvals**. Find **Maya Tariq**, an incoming Client Services Coordinator. Her pending first-day request includes a Latitude 5440 laptop, notebook and badge lanyard. To show the form submission live, use **New onboarding request** and select Maya with the employee reference `DEMO-MAYA-TARIQ`. Use **Supply Room (STORE)** as the fulfillment location and agree on one request to approve for the walkthrough.
2. Switch to **Department Manager** and approve Maya’s request. The request moves out of the pending queue, with the decision and approver recorded.
3. Switch to **Stores**. From Maya’s approved request, select **View stock fulfillment**, then check availability and post fulfillment for each line. The laptop gets a tagged handover and the two supplies post to the stock ledger. Maya’s request stays open while her acknowledgment is outstanding.
4. Switch to **New Hire**. Open **Assets and handovers** and acknowledge receipt of the laptop. Switch back to HR to see the request marked **Fulfilled**.

The preview includes other Client Services cases so each role has something to show.

| Role                       | Example                                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HR and Department Manager  | Review Laila Raza’s completed field induction request and its recorded decision.                                                                                       |
| Stores                     | Open Naveed Ali’s approved desk setup. A USB-C dock and cable are ready to issue.                                                                                      |
| Procurement                | Compare the three supplier quotes behind Nida Hussain’s field-tablet order. After Finance and Executive approval, issue it to the supplier and add a delivery promise. |
| Finance                    | Open the Client Services budget and review Nida Hussain’s field-tablet order in the Finance sign-off queue.                                                            |
| Executive                  | Review the independent approval for Nida’s order after Finance signs off. Find Maya’s approval and handover in the audit trail as they happen.                         |
| IT Head and Technician     | Review the Client Services loan laptop that loses its USB-C dock connection during calls. IT can assign the work and the Technician sees the assigned repair.          |
| Super Administrator        | Review Maya’s directory entry, the New Hire account’s Employee role and the preview’s purchasing approval policy.                                                      |
| Administrator and Employee | Use the walkthrough account to review operational modules, or the original Employee account to show personal equipment and requests.                                   |

## Configure the preview

Use an isolated PostgreSQL database named `inventory_preview` on `127.0.0.1` with the application migrations and fictional departments and staff. The authenticated preview endpoint uses trusted HTTPS. Local-only development can use the loopback HTTP setting.

Set `DATABASE_URL` to the loopback preview database URL without query parameters. Set `AUTH_PUBLIC_ORIGIN` to the preview origin and `INVENTORY_DEMO_ACCOUNTS_FILE` to an absolute private path outside the Git repository. Run from the repository root.

```sh
npm run build -w backend
node backend/scripts/seed-demo-roles.mjs
npm run demo -w backend
```

The seed creates or reuses active synthetic staff for each role and sets department coverage for the HR profile if needed. It preserves existing demo credentials. The private JSON roster contains the persona, employee reference, login and a distinct password for each account. The demo intentionally shows those synthetic credentials to viewers. The ordinary API does not load the roster and uses the configured company identity provider.

Start the web app with its API origin pointing to the isolated demo listener. The API rechecks the staff account and expected role on every demo sign-in. A disabled employee, a disabled account, or a dedicated profile with unrelated roles cannot sign in through that profile.

With the fictional Client Services inventory and suppliers loaded, run `node backend/scripts/seed-onboarding-demo.mjs` from a second terminal. Set `INVENTORY_DEMO_URL` if the loopback listener differs from `http://localhost:3000` and use the same `AUTH_PUBLIC_ORIGIN` as the demo API. The seed uses the normal role-scoped API, publishes a preview Finance-sign-off policy if needed, and preserves earlier decisions, stock postings and handovers when rerun. If Maya’s request has already been completed, submit a fresh request through HR for another walkthrough.
