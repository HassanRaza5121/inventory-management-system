# Private role-based demonstration

Open the private preview and select **Sign in**. Choose a role to see its synthetic username and password and fill the form. Sign in to view that account's workspace. Use **Back to workspace** from module pages and **Sign out** before switching roles.

| Account             | Walkthrough                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------- |
| Administrator       | Full product walkthrough with multiple roles.                                               |
| Employee            | View personal equipment, acknowledge handovers, submit supply requests or request a return. |
| HR                  | Submit equipment onboarding and manage clearance for covered departments.                   |
| Department Manager  | Review and decide equipment requests in their department.                                   |
| Stores              | Manage stock, receive orders, fulfill approved requests, verify returns and print labels.   |
| IT Head             | Review equipment, assign repair work, record warranties and propose purchases.              |
| Technician          | Work on assigned repairs and update warranty records in that scope.                         |
| Procurement         | Compare supplier quotations, issue approved orders and track deliveries.                    |
| Finance             | Review budgets, spending and orders awaiting Finance sign-off.                              |
| Executive           | Give independent approvals and review reports and audit records.                            |
| Super Administrator | Provision accounts, assign roles and configure policies.                                    |

Use the dedicated role profiles to demonstrate permission boundaries. The Administrator combines several roles for a guided walkthrough. Actions that require independent actors still need separate accounts. Start with the [handover guide](HANDOVER.md) for example journeys.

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
