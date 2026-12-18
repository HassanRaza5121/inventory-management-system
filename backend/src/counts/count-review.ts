import { CountObservation, Prisma } from "../generated/prisma/client";
import { CountSnapshot } from "./count-snapshot";

export function stockKey(itemCode: string, locationCode: string) {
  return `S:${itemCode}:${locationCode}`;
}

export function countFindings(
  snapshot: CountSnapshot,
  observed: CountObservation[],
) {
  const readings = new Map(observed.map((entry) => [entry.key, entry]));
  const assets = snapshot.assets.map((asset) => {
    const key = `A:${asset.id}`;
    const seen = readings.get(key);
    readings.delete(key);
    return {
      ...asset,
      observedLocation: seen?.locationCode ?? null,
      result: !seen
        ? ("MISSING" as const)
        : seen.locationCode === asset.physicalLocationCode
          ? ("FOUND" as const)
          : ("WRONG_LOCATION" as const),
    };
  });
  const stock = snapshot.stock.map((position) => {
    const key = stockKey(position.itemCode, position.locationCode);
    const seen = readings.get(key);
    readings.delete(key);
    const counted = seen?.quantity ?? new Prisma.Decimal(0);
    return {
      ...position,
      counted: counted.toString(),
      variance: counted.minus(position.expected).toString(),
    };
  });
  const unexpected = [...readings.values()].map((row) => ({
    kind: row.kind,
    code: row.code,
    locationCode: row.locationCode,
    quantity: row.quantity?.toString() ?? null,
  }));
  return { assets, stock, unexpected };
}
