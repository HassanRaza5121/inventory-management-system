# Catalog and employee directory

Open **Inventory catalog** from the signed-in workspace. The catalog has separate sections for organizational units, locations, vendors, item groups, categories and item definitions. Super admins can also manage the employee directory and import staff records.

## Access

| Role                  | Phase 4 access                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Super admin           | Manage the catalog and employee directory. Preview and commit employee imports.                                                                 |
| IT Head and Executive | Read catalog records and vendors, including license definitions.                                                                                |
| Store Admin           | Read organizational units, locations, groups, categories and item definitions. License categories and items are excluded from lists and search. |
| Procurement           | Read vendors.                                                                                                                                   |
| Other roles           | Catalog and directory access remain closed pending an explicit scope.                                                                           |

These are pilot defaults. Writes require a live super-admin session and a same-origin request. Confirm the company's regular catalog and employee import owners before granting additional permissions. Employee names and manager relationships are visible only to super admins in this phase.

## Setting up records

- Create a department before its teams. Each team belongs to one department. Assign an employee directly to a department or its team and optionally to a manager. The system rejects self-management and reporting cycles.
- Create a building, then its floors, then rooms or areas under a floor. Bins sit inside rooms or areas. Codes, hierarchy types and parent links are stable. To change a location's meaning, create its replacement and archive the old location after active children have moved to their own replacement records or been archived.
- Add groups first, then categories, then item definitions with a base unit such as `unit`, `sheet` or `seat`. Category tracking kind determines whether an item is an asset, consumable or license. A different tracking kind or base unit uses a new definition. Keep group names generic and put restricted license details in restricted records.
- Vendors have a stable code, a name and an optional two-letter country code. Prices, quotes and payment information follow purchasing work.
- Lists start with active records. Use the status filter to find archived records. Archive preserves the original record and its references. Archive or reassign active dependents first. An employee with a sign-in account that can still access the application cannot be archived. Manage departure and account access in account administration first. Reassign an active manager's reports before archiving the manager.

## Import employees

1. Set up organizational units, then open **Employees** and download the CSV template. Use synthetic data for development and rehearsal.
2. Use UTF-8 with this exact header. Codes are normalized to uppercase. Employee and manager references preserve case and must match the established identifier exactly.

   ```csv
   employee_ref,display_name,department_code,team_code,manager_ref
   EXAMPLE-01,Synthetic Manager,EXAMPLE-DEPT,,
   EXAMPLE-02,Synthetic Employee,EXAMPLE-DEPT,EXAMPLE-TEAM,EXAMPLE-01
   ```

3. Choose a file of up to 500 staff records and 56,000 bytes. Review row errors or download the error report. Department is required. Leave team blank to assign the department directly and leave manager blank to clear the reporting line. A manager can appear anywhere in the same file.
4. Confirm proposed new and existing records and commit. The preview expires after 15 minutes. A directory change invalidates it, including changes to organizational units. Preview the file again if either the data or the file changed. You can retry a commit with the same preview after a connection loss and receive the original batch result.

An import updates employee-directory names, assignments and reporting lines by exact employee reference. It leaves omitted records, account labels and roles, Entra links, disabled status and sessions untouched. Archived employees require explicit restoration before import. The server stores import results, file hashes and audit counts. The CSV contents remain in the request and are never persisted as uploads. Excel and configurable column mapping are scheduled with advanced imports.

## API

- `GET /api/catalog/:resource` lists `org-units`, `locations`, `vendors`, `groups`, `categories` or `items`.
- `POST /api/catalog/:resource` creates a record and `PATCH /api/catalog/:resource/:code` renames, archives or restores it. A vendor's country code can also be edited.
- `GET /api/directory/employees`, `POST /api/directory/employees` and `PATCH /api/directory/employees/:employeeRef` manage directory records.
- `POST /api/directory/employees/import/preview` accepts `csv`. The commit endpoint additionally requires the returned `previewToken` and the same CSV. Preview errors contain row positions and controlled messages.

Lists are bounded at 50 rows and accept `search`, `activity` and the returned `after` cursor. The migration creates catalog references and backfills employee records for existing staff accounts. Emergency operator accounts stay separate. Future assignment and stock writes must validate these references in the same transaction as the movement.
