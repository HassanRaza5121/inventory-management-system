import { ConflictException } from "@nestjs/common";
import { Prisma, SupplyRequest } from "../generated/prisma/client";

export function requestDepartment(
  unit:
    | {
        code: string;
        kind: "DEPARTMENT" | "TEAM";
        active: boolean;
        parent: {
          code: string;
          active: boolean;
          kind: "DEPARTMENT" | "TEAM";
        } | null;
      }
    | null
    | undefined,
) {
  if (!unit?.active) return null;
  if (unit.kind === "DEPARTMENT") return unit.code;
  return unit.parent?.active && unit.parent.kind === "DEPARTMENT"
    ? unit.parent.code
    : null;
}

export const departmentUnit = {
  code: true,
  kind: true,
  active: true,
  parent: { select: { code: true, kind: true, active: true } },
} satisfies Prisma.OrgUnitSelect;

export async function requireApprovedRequest(
  tx: Prisma.TransactionClient,
  row: Pick<SupplyRequest, "equipmentRequestId">,
) {
  // Requests already on file before department review was introduced stay actionable.
  if (!row.equipmentRequestId) return;
  const request = await tx.equipmentRequest.findUniqueOrThrow({
    where: { id: row.equipmentRequestId },
    select: {
      decision: true,
      departmentCode: true,
      employee: {
        select: {
          orgUnit: { select: departmentUnit },
        },
      },
    },
  });
  if (
    request.decision !== "APPROVED" ||
    requestDepartment(request.employee.orgUnit) !== request.departmentCode
  )
    throw new ConflictException();
}
