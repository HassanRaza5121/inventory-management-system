import { Prisma } from "../generated/prisma/client";

export async function captureLicenseTasks(
  tx: Prisma.TransactionClient,
  caseId: string,
  employeeRef: string,
  teamCode?: string,
) {
  const grants = await tx.licenseGrant.findMany({
    where: {
      revokedAt: null,
      OR: [{ employeeRef }, ...(teamCode ? [{ teamCode }] : [])],
    },
    select: { id: true },
  });
  if (grants.length) {
    await tx.licenseExitTask.createMany({
      data: grants.map(({ id }) => ({ caseId, grantId: id })),
      skipDuplicates: true,
    });
  }
  return grants.length ? "PENDING" : "NOT_REQUIRED";
}
