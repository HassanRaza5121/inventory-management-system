export type Step = {
  role: string;
  module: string;
  href: string;
  action: string;
};

export type Scenario = {
  id: string;
  group: "Requests" | "Stock and custody" | "Oversight";
  title: string;
  summary: string;
  setup: string;
  steps: Step[];
  result: string;
};

export const scenarios: Scenario[] = [
  {
    id: "employee-supplies",
    group: "Requests",
    title: "Employee requests office supplies",
    summary:
      "An employee requests notebooks, a manager approves, and Stores issues them.",
    setup:
      "Use the queued Design workshop notebooks request or start a fresh request. The seeded Employee belongs to Design and Communications.",
    steps: [
      {
        role: "Employee",
        module: "Requests and purchasing",
        href: "/purchasing?item=NOTEBOOK&location=STORE",
        action:
          "Under My supply request lines, open New request. Enter 3 units of NOTEBOOK at STORE and a future needed-by date. Use a purpose you can search later. If you use the seeded request, look for Design workshop notebooks.",
      },
      {
        role: "Department Manager (Design)",
        module: "Equipment requests and approvals",
        href: "/purchasing#equipment-requests",
        action:
          "Find the exact purpose, confirm the beneficiary is the Employee, and choose Approve request. For the rejection branch, submit a separate request and choose Reject request with a reason.",
      },
      {
        role: "Stores",
        module: "Stock fulfillment",
        href: "/purchasing#equipment-requests",
        action:
          "Open View stock fulfillment on the approved request, check availability, and issue the requested notebooks from STORE.",
      },
      {
        role: "Employee",
        module: "Requests and purchasing",
        href: "/purchasing#equipment-requests",
        action:
          "Refresh the request and confirm that it shows Fulfilled and the full quantity issued.",
      },
    ],
    result:
      "The request shows 3 of 3 issued and the STORE balance decreases by 3. The movement history records the issue.",
  },
  {
    id: "onboarding",
    group: "Requests",
    title: "Prepare a new hire’s equipment",
    summary:
      "HR requests a laptop and supplies. The hire acknowledges the tagged laptop.",
    setup:
      "Search for Maya Tariq’s first-day request. Use the existing request at its current stage, or submit a new onboarding request for DEMO-MAYA-TARIQ.",
    steps: [
      {
        role: "HR",
        module: "Equipment requests and approvals",
        href: "/purchasing#equipment-requests",
        action:
          "Open New onboarding request. Choose Maya Tariq and STORE. Add LAT5440, NOTEBOOK, and LANYARD, one of each.",
      },
      {
        role: "Department Manager",
        module: "Equipment requests and approvals",
        href: "/purchasing#equipment-requests",
        action:
          "Find Maya’s request by name and purpose. Approve it as the Client Services manager.",
      },
      {
        role: "Stores",
        module: "Stock fulfillment",
        href: "/purchasing#equipment-requests",
        action:
          "Issue the notebook and lanyard, then select an available laptop tag and create the handover for Maya.",
      },
      {
        role: "New Hire",
        module: "Assets and handovers",
        href: "/assets",
        action:
          "Open My handovers and acknowledge the laptop’s receipt. Reopen the request to view its final status.",
      },
    ],
    result:
      "The laptop is assigned to Maya. If all supplies have been issued, acknowledging the laptop completes the request.",
  },
  {
    id: "shortage",
    group: "Requests",
    title: "Buy a stock shortage",
    summary:
      "Compare supplier offers, move through approval, and receive against the purchase order.",
    setup:
      "Find Nida Hussain’s field-tablet request at ANNEX-STOCK. The seed includes three vendor quotes and a Finance sign-off queue example. Begin at the current stage.",
    steps: [
      {
        role: "Stores",
        module: "Stock fulfillment",
        href: "/purchasing#equipment-requests",
        action:
          "Find Nida’s approved request, open View stock fulfillment, and check availability for TABLET at ANNEX-STOCK.",
      },
      {
        role: "Procurement",
        module: "Requests and purchasing",
        href: "/purchasing",
        action:
          "Open supplier sourcing on the request line. Compare the NORTH, ORBIT and METRO quotations, including total cost and delivery time.",
      },
      {
        role: "IT Head",
        module: "Requests and purchasing",
        href: "/purchasing",
        action:
          "Review the shortage and selected quote. If the order has not been proposed, submit the purchase proposal for the shortage.",
      },
      {
        role: "Finance",
        module: "Awaiting Finance sign-off",
        href: "/purchasing?queue=finance",
        action:
          "Review budget and landed cost, then record Finance sign-off if the order is waiting for it.",
      },
      {
        role: "Executive",
        module: "Requests and purchasing",
        href: "/purchasing",
        action:
          "Open Orders, find the pending tablet order and approve as the independent reviewer. If a second approval is required, use a second eligible Executive account.",
      },
      {
        role: "Procurement",
        module: "Requests and purchasing",
        href: "/purchasing",
        action:
          "Open Orders, issue the approved order, and record the promised delivery date and supplier tracking reference.",
      },
      {
        role: "Stores",
        module: "Outstanding deliveries",
        href: "/purchasing?queue=receiving",
        action:
          "Receive the accepted tablet on the issued order. Confirm its tag in Assets and handovers, then fulfill the original approved request.",
      },
    ],
    result:
      "The accepted tablet has an asset tag, the order quantity due reflects what Stores received, and the request retains its fulfillment and handover records.",
  },
  {
    id: "supplier-sample",
    group: "Requests",
    title: "IT approves a supplier sample",
    summary:
      "An IT evaluation determines whether a quotation can be used for a purchase proposal.",
    setup:
      "Use a fresh TABLET request for ANNEX-STOCK while the location has a shortage. Ask Employee to submit it and the Design department’s manager to approve it.",
    steps: [
      {
        role: "Procurement",
        module: "Requests and purchasing",
        href: "/purchasing",
        action:
          "Open Compare supplier quotations on the approved shortage line. Enter quotes, including one with a required sample date. When the sample arrives, confirm its physical receipt.",
      },
      {
        role: "IT Head",
        module: "Requests and purchasing",
        href: "/purchasing",
        action:
          "Open the quote, record the evaluation and supporting notes, and mark the sample passed if it meets the spec. Try a separate failed sample to see how it is excluded.",
      },
      {
        role: "IT Head",
        module: "Requests and purchasing",
        href: "/purchasing",
        action:
          "Select an eligible quote and propose the purchase. Continue through the Finance, Executive, Procurement and Stores steps in Buy a stock shortage.",
      },
    ],
    result:
      "The quotation only becomes eligible once a required sample passes IT evaluation. Purchase approval and supplier receipt remain visible in their own records.",
  },
  {
    id: "excel-receipt",
    group: "Stock and custody",
    title: "Receive supplies from Excel",
    summary:
      "Review and post one spreadsheet, then verify the balances and audit trail.",
    setup:
      "Download the receipt template. Add NOTEBOOK (10 unit) and USB-C-1M (5 unit), both at STORE, with a fresh reference such as DELIVERY-DEMO-01.",
    steps: [
      {
        role: "Stores",
        module: "Stock ledger",
        href: "/stock",
        action:
          "Open Upload receipts, select the .xlsx file and choose Review spreadsheet. Confirm both quantities and the destination, then post both lines.",
      },
      {
        role: "Stores",
        module: "Stock ledger",
        href: "/stock",
        action:
          "Open Balances and Movement history. Verify that the notebooks increased by 10 and the cables by 5. Uploading the same file again should show the existing posting.",
      },
      {
        role: "Executive",
        module: "Audit review",
        href: "/audit",
        action:
          "Filter by action prefix stock.receipt_batch_posted and open the event to see the linked movement IDs.",
      },
    ],
    result:
      "The app posts both movements together. The stock increases once and the batch audit identifies both receipts.",
  },
  {
    id: "return",
    group: "Stock and custody",
    title: "Request and verify an asset return",
    summary:
      "An employee requests a return and Stores verifies the physical handback.",
    setup:
      "Use the laptop from Maya’s completed onboarding scenario, or another acknowledged handover on the signed-in account.",
    steps: [
      {
        role: "New Hire",
        module: "Assets and handovers",
        href: "/assets",
        action:
          "Open My handovers, select the acknowledged laptop, and request a return. Confirm the handover still shows the asset assigned.",
      },
      {
        role: "Stores",
        module: "Assets and handovers",
        href: "/assets",
        action:
          "Find the laptop tag and open the requested return. Enter the verified serial, condition and accessories, then record the physical return to STORE.",
      },
      {
        role: "New Hire",
        module: "Assets and handovers",
        href: "/assets",
        action:
          "Refresh My handovers and review the completed return in the handover history.",
      },
    ],
    result:
      "The system keeps the original handover and records who verified the return. A usable asset is available at the receiving location.",
  },
  {
    id: "repair",
    group: "Stock and custody",
    title: "Assign and complete an equipment repair",
    summary:
      "IT assigns a job, the technician records the repair, and IT authorizes release.",
    setup:
      "Find the Client Services loan laptop incident about dock disconnections. The demo seed assigns the incident to Demo Technician.",
    steps: [
      {
        role: "IT Head",
        module: "Asset maintenance",
        href: "/maintenance",
        action:
          "Find the loan laptop incident. Confirm the technician assignment or assign Demo Technician if the job is still unassigned.",
      },
      {
        role: "Technician",
        module: "Asset maintenance",
        href: "/maintenance",
        action:
          "Open the assigned job. Start inspection, record the repair, then mark it repaired with findings.",
      },
      {
        role: "IT Head",
        module: "Asset maintenance",
        href: "/maintenance",
        action:
          "Review the recorded work and use Release inspected asset. Select the eligible custodian or return the equipment to Stores, as appropriate.",
      },
    ],
    result:
      "The incident records the assigned technician, inspection and repair findings, and the authorized release.",
  },
  {
    id: "expiry",
    group: "Stock and custody",
    title: "Track a batch and its expiry date",
    summary: "Receive tracked consumables and find their expiry by location.",
    setup:
      "Use an existing consumable such as USB-C-1M to simulate a tracked stock item. Pick a fresh lot code and an expiry within the next 30 days.",
    steps: [
      {
        role: "Stores",
        module: "Stock ledger",
        href: "/stock",
        action:
          "Open Post movement. Select Receipt, enter USB-C-1M, STORE, 2 units, a delivery reference and a lot code. Enter the expiry date, then post.",
      },
      {
        role: "Stores",
        module: "Lots and expiry",
        href: "/stock?view=lots",
        action:
          "Find the lot and verify its quantity and expiry. Open Notifications to see the scope-specific expiry alert.",
      },
    ],
    result:
      "The specific lot has its own balance and expiry date. Its movement remains visible in history, and the expiry appears in the scoped reminder window.",
  },
  {
    id: "preventive",
    group: "Stock and custody",
    title: "Schedule preventive maintenance",
    summary:
      "IT schedules a recurring service, records completion, and verifies the next due date.",
    setup: "Choose an active demo laptop tag from Assets and handovers.",
    steps: [
      {
        role: "IT Head",
        module: "Preventive maintenance",
        href: "/maintenance#preventive",
        action:
          "Create a plan for the tag with the task Quarterly laptop inspection, today's office date and a 90-day interval.",
      },
      {
        role: "IT Head",
        module: "Preventive maintenance",
        href: "/maintenance#preventive",
        action:
          "Record completion with service notes, then check the service history and next date. Open Equipment warranties to record warranty coverage if needed.",
      },
      {
        role: "Executive",
        module: "Asset maintenance",
        href: "/maintenance#preventive",
        action: "Review the plan and its completion history.",
      },
    ],
    result:
      "The system preserves the service log and advances the next occurrence on the original schedule.",
  },
  {
    id: "count",
    group: "Oversight",
    title: "Schedule and reconcile a blind count",
    summary:
      "The counter records what's on the shelf. A separate reviewer decides variances.",
    setup:
      "Use STORE, category STATIONERY and counter reference CB-NADIA. Choose the current office date for a one-time spot check.",
    steps: [
      {
        role: "Executive",
        module: "Scheduled counts",
        href: "/counts#count-schedules",
        action:
          "Schedule the spot check with Demo Stores as the counter. Save it, then use Start scheduled count when due.",
      },
      {
        role: "Stores",
        module: "Inventory counts",
        href: "/counts",
        action:
          "Open the assigned count. Enter the observed quantities for the full scope and submit the count. The expected quantities are hidden during entry.",
      },
      {
        role: "Executive",
        module: "Inventory counts",
        href: "/counts",
        action:
          "Review the observations against the inventory snapshot. If the physical evidence supports the variance, approve the corrections. You can also request a recount.",
      },
    ],
    result:
      "The reviewer can trace each variance to the count. Approved stock corrections post once.",
  },
  {
    id: "clearance",
    group: "Oversight",
    title: "Clear an employee at offboarding",
    summary:
      "Track physical returns and the IT access task through final clearance.",
    setup:
      "Use a new synthetic Client Services employee and assign a spare laptop if you want to show the return step. Starting clearance disables the selected account.",
    steps: [
      {
        role: "Super Administrator",
        module: "Inventory catalog",
        href: "/catalog",
        action:
          "Create a synthetic staff record in Client Services. Provision an account only if you want to demonstrate the sign-in cutoff.",
      },
      {
        role: "HR",
        module: "Employee clearance",
        href: "/clearance",
        action:
          "Open a case for that employee and require IT access confirmation. Review the outstanding asset checklist.",
      },
      {
        role: "Stores",
        module: "Assets and handovers",
        href: "/assets",
        action:
          "If the employee has a laptop, record the physically verified return against its tag.",
      },
      {
        role: "IT Head",
        module: "Employee clearance",
        href: "/clearance",
        action:
          "Record the IT access removal confirmation after reviewing the task.",
      },
      {
        role: "HR",
        module: "Employee clearance",
        href: "/clearance",
        action:
          "Confirm clearance after the checklist and required access task are complete.",
      },
    ],
    result:
      "The case closes when obligations are resolved and the employee’s sign-in remains disabled.",
  },
  {
    id: "reports-audit",
    group: "Oversight",
    title: "Trace an inventory change",
    summary:
      "An Executive ties a reported result to the people and records behind it.",
    setup:
      "Use the delivery reference from the Excel case or the employee request from the first case.",
    steps: [
      {
        role: "Executive",
        module: "Inventory reports",
        href: "/reports",
        action:
          "Open Current stock by location or Monthly stock consumption and compare the result with the receipt or issue shown during the demo.",
      },
      {
        role: "Executive",
        module: "Audit review",
        href: "/audit",
        action:
          "Filter by action prefix, date or request ID. Open event details and show the actor, time and related records.",
      },
    ],
    result:
      "The report ties back to recorded stock activity, and the audit exposes who performed the underlying action.",
  },
];
