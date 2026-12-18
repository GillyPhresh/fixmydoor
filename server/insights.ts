import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

export async function ownSessions(
  tx: Prisma.TransactionClient,
  owner: string,
  current: string
) {
  if (!owner || !current) return [];
  const rows = await tx.$queryRaw<
    { sid: string; createdAt: Date; updatedAt: Date; expiresAt: Date }[]
  >`SELECT sid, createdAt, updatedAt, expiresAt FROM "Session"
 WHERE expiresAt > ${new Date()} AND json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END,'$.adminId')=${owner}
 ORDER BY updatedAt DESC`;
  return rows.map(({ sid, ...dates }) => ({
    sid,
    public: {
      ...dates,
      current: sid === current,
      key: createHash("sha256")
        .update("management-session:" + sid)
        .digest("hex"),
    },
  }));
}

type RequestRow = {
  createdAt: Date;
  serviceProvince: string | null;
  repairType: string;
  status: string;
  customerId: string | null;
};
const day = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function summarize(
  month: string,
  rows: RequestRow[],
  payments: {
    cents: number;
    invoice: { quote: { booking: { serviceProvince: string | null } | null } };
  }[]
) {
  const regions = new Map<
    string,
    { region: string; requests: number; net: number }
  >();
  const region = (value: string | null | undefined) => {
    const key = value || "Unattributed";
    if (!regions.has(key))
      regions.set(key, { region: key, requests: 0, net: 0 });
    return regions.get(key)!;
  };
  const services = new Map<string, number>(),
    clients = new Map<string, number>();
  let requests = 0,
    completed = 0,
    cancelled = 0;
  for (const row of rows) {
    if (!day.format(row.createdAt).startsWith(month)) continue;
    requests++;
    if (row.status === "COMPLETED") completed++;
    if (row.status === "CANCELLED") cancelled++;
    region(row.serviceProvince).requests++;
    services.set(row.repairType, (services.get(row.repairType) || 0) + 1);
    if (row.customerId)
      clients.set(row.customerId, (clients.get(row.customerId) || 0) + 1);
  }
  for (const payment of payments)
    region(payment.invoice.quote.booking?.serviceProvince).net += payment.cents;
  return {
    requests,
    completed,
    cancelled,
    clients: clients.size,
    repeat: [...clients.values()].filter(n => n > 1).length,
    services: [...services]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name, count })),
    regions: [...regions.values()].sort(
      (a, b) => b.requests - a.requests || b.net - a.net
    ),
  };
}
