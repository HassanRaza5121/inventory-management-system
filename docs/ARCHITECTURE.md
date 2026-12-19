# Application architecture

Next.js serves the workspace and proxies application API requests on the same origin. NestJS validates requests, checks the active session and resource scope, and performs mutations with Prisma and PostgreSQL. Entra authenticates staff, while the application maps tenant and object identifiers to local accounts and roles. Production serves the web endpoint through a trusted HTTPS proxy. The API and database stay on private networks.

The migration job owns schema changes. The runtime database account can update business data while ledger and audit history are append-only. Application-level request keys make supported writes safe to retry. The custody constraint limits open handovers to one per asset, and stock transfers post their ledger entries and update balances in the same transaction.

## Core relations

```mermaid
erDiagram
    ORG_UNIT ||--o{ EMPLOYEE : contains
    EMPLOYEE o|--o| ACCOUNT : maps_to
    ACCOUNT ||--o{ APP_SESSION : opens
    ITEM_DEFINITION ||--o{ ASSET : classifies
    ASSET ||--o{ ASSET_ASSIGNMENT : tracks
    ASSET ||--o{ ASSET_INCIDENT : has
    ITEM_DEFINITION ||--o{ STOCK_POSITION : balances
    LOCATION ||--o{ STOCK_POSITION : holds
    ITEM_DEFINITION ||--o{ STOCK_MOVEMENT : moves
    STOCK_MOVEMENT ||--|{ STOCK_ENTRY : posts
    LOCATION ||--o{ STOCK_ENTRY : records
    SUPPLY_REQUEST ||--o| PURCHASE_ORDER : becomes
    PURCHASE_ORDER ||--o{ PURCHASE_RECEIPT : accepts
    ITEM_DEFINITION ||--o{ SOFTWARE_LICENSE : classifies
    SOFTWARE_LICENSE ||--o{ LICENSE_GRANT : allocates
```

A purchase receipt records either a stock movement identifier or the identifiers of the permanent assets it creates. Software entitlements track grants independently of both physical asset custody and stock quantity. Evidence files live in restricted database tables and are recovered with the rest of the database.

## Access and operating roles

| Role or responsibility                                            | Guide                                                                                          |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Staff, sessions, role grants and emergency account administration | [Authentication](AUTHENTICATION.md) and [administration](ADMINISTRATION.md)                    |
| IT, asset holders and HR with department coverage                 | [Asset custody](ASSET_CUSTODY.md), [maintenance](MAINTENANCE.md) and [clearance](CLEARANCE.md) |
| Stores, counters and independent reviewers                        | [Stock ledger](STOCK_LEDGER.md) and [counts](COUNTS.md)                                        |
| Purchasing, finance and independent approvers                     | [Purchasing](PURCHASING.md), [sourcing](SOURCING.md) and [finance](PROCUREMENT_FINANCE.md)     |
| Authorized license owners and report reviewers                    | [Licenses](LICENSES.md) and [reports](REPORTS.md)                                              |

The API applies access controls for each workflow. A role grants an action only under the scope and state rules in its guide. For endpoint examples and health checks, see the [API guide](../backend/README.md).
