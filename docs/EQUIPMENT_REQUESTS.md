# Equipment requests, onboarding and department approval

Open **Requests and purchasing → Equipment requests and approvals** to track new requests. Employee self-service requests and HR onboarding use the same approval step. Each approved line uses the existing stock, sourcing, purchase and receipt workflows.

| Role                               | Responsibility and scope                                                                                                                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Super Admin                        | Maintain the staff directory, assign `HR` and `DEPARTMENT_HEAD`, and configure active HR department coverage. An administrator receives operational permissions only through the applicable role.                     |
| Employee                           | Request equipment in their own name and view requests submitted by or for them. The submitter can withdraw a pending request.                                                                                         |
| HR                                 | Start onboarding for an active employee in an explicitly covered department, including a new hire without a sign-in account. HR can review covered onboarding requests and withdraw a pending request they submitted. |
| Department Manager                 | Review requests in the department of their active directory record. A team resolves to its active parent department. A manager cannot approve or reject a request they submitted or one where they are the recipient. |
| Stores                             | Check availability and issue approved request lines in full or in part. Asset issues go to the named beneficiary and create the normal handover. Consumables post on the stock ledger.                                |
| IT Head, Procurement and Executive | Continue to use existing sourcing, PO proposal, independent approval, issue and receiving responsibilities. Department approval does not authorize spending or replace purchase approval.                             |

## Onboard a new employee

1. Find or create the active employee in the staff directory and assign their department. The employee can be registered before an Entra sign-in is provisioned.
2. As HR, choose **New onboarding request**. Select a recipient using their employee reference. Enter a receiving location, due date, purpose, and up to ten distinct item lines with quantities in base units.
3. As a Department Manager in the recipient's department, approve or reject the whole request. Rejection needs a reason and decisions are recorded in the audit history.
4. As Stores, open **View stock fulfillment** on the approved request. Check each line, issue available quantities and leave the remaining quantity pending. IT and Procurement follow the existing shortfall and purchase process for items that need buying. Receiving increases inventory and Stores then issues it to the recipient.
5. The employee acknowledges tagged equipment from **Assets and handovers** after receiving it. Consumables are complete when issued. The equipment request is fulfilled after all lines are issued and all tagged handovers are acknowledged. Check disputed or outstanding handovers in the asset module.

## Operating rules

- New requests start pending and may be approved, rejected or withdrawn while pending. Stock checks, sourcing and fulfillment require approval. Department decisions apply to the whole request.
- A department assignment is captured at submission. If the recipient moves to a different department before approval or fulfillment, create a request in their new department. Stock is checked at the point of use.
- Existing requests created before this feature continue under their original workflow. Existing purchase approval thresholds and the separation between issuer and receiver still apply.
- The current role matrix uses the built-in roles and a manager's own department. Administrators assign roles to staff. Assign an independent active manager in each department using the workflow. Delegation and custom approval templates remain policy decisions.
