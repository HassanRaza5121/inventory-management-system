# Private role-based demonstration

Open the private preview, select **Sign in**, and choose **Administrator**, **Employee**, or **HR** on its sign-in page. The selected credentials appear under **Demo credentials** and fill the form. Submit to open the workspace assigned to that account. Use **Back to workspace** on any module page to return to your role home without signing out. Sign out from the workspace before switching accounts.

| Account       | Walkthrough                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Administrator | Open account administration, the inventory catalog, reports and audit review.                                                                                                    |
| Employee      | Open personal handovers and supply requests. Other employees' handovers, administration and clearance are outside this account's scope.                                          |
| HR            | Open employee clearance for the assigned department and the staff reports available to HR. Procurement budgets, the stock ledger and account administration require other roles. |

## Start an isolated preview

Use an isolated PostgreSQL database named `inventory_preview` on `127.0.0.1` with the application's migrations and fictional staff records. Create three active staff accounts in that database and assign the corresponding roles. Give HR coverage for a fictional department. Use a private preview endpoint with trusted HTTPS, or use the existing loopback development HTTP setting on the same computer.

Create a private JSON file containing exactly three objects. Each object has `persona` (one of `Administrator`, `Employee` or `HR`), `employeeRef` (matching the synthetic staff account), `login` (the demo username) and `password` (a distinct demo password of at least 12 characters). The preview intentionally displays these synthetic credentials to its audience. Keep the file outside version control and use it only with fictional records.

Set `DATABASE_URL` to the loopback preview database URL without query parameters, `AUTH_PUBLIC_ORIGIN` to the preview origin, and `INVENTORY_DEMO_ACCOUNTS_FILE` to the private file. Build the API and start it with `npm run demo -w backend`. Start the usual web app with its API origin pointing at the demo listener. The regular API command and production service continue to use their Entra and emergency configuration.
