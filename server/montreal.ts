import type { Prisma } from "@prisma/client";
import { bookingCategory, cityKey, onsiteCategories } from "../shared/regions";
import { restricted } from "./compliance";
import { regionInput } from "./regions";
import { fsaPoint } from "./geography";

type Address = {
  city?: string | null;
  serviceProvince?: string | null;
  country?: string | null;
};
export function defaultStaff(b: Address) {
  if (process.env.FMD_MONTREAL_OWNER === "off") return;
  if (
    cityKey(b.city || "") === "MONTREAL" &&
    (!b.serviceProvince || b.serviceProvince === "QC") &&
    ["CA", "CANADA"].includes(cityKey(b.country || "Canada"))
  )
    return "Richard";
}

export async function assignOpen(tx: Prisma.TransactionClient) {
  if (process.env.FMD_MONTREAL_OWNER === "off") return;
  const id = "montreal-owner-v1";
  if (await tx.auditEvent.findUnique({ where: { id } })) return;
  const where = {
    status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS"] },
    OR: [
      { staffAssigned: null },
      { staffAssigned: "" },
      { staffAssigned: "Not assigned" },
    ],
  };
  const rows = await tx.booking.findMany({
    where,
    select: { id: true, city: true, serviceProvince: true, country: true },
  });
  const ids = rows.filter(defaultStaff).map(b => b.id);
  const { count } = await tx.booking.updateMany({
    where: { ...where, id: { in: ids } },
    data: { staffAssigned: "Richard" },
  });
  await tx.auditEvent.create({
    data: {
      id,
      entityId: id,
      entityType: "Booking",
      actorType: "system",
      actorId: "owner-routing",
      action: "ASSIGN_OPEN",
      metadata: JSON.stringify({ count, ids }),
    },
  });
}

// Outside Montréal proper, never route automatically. Require a manager's choice.
export function nearbyOwnerArea(b: Address & { serviceFsa?: string | null }) {
  if (
    process.env.FMD_MONTREAL_OWNER === "off" ||
    b.serviceProvince !== "QC" ||
    !["CA", "CANADA"].includes(cityKey(b.country || "Canada"))
  )
    return false;
  const city = cityKey(b.city || "").replace(/[ ‑–—]/g, "-");
  const fsa = b.serviceFsa?.toUpperCase() || "";
  return (
    (city === "SAINT-CONSTANT" && fsa === "J5A") ||
    (city === "DOLLARD-DES-ORMEAUX" && /^H9[ABGH]$/.test(fsa))
  );
}

export async function ownerSlotProblem(
  tx: Prisma.TransactionClient,
  b: Address & {
    id?: string;
    serviceFsa?: string | null;
    repairType: string;
    message?: string | null;
  },
  date: Date, checkSchedule=true
) {
  const category = bookingCategory(b.repairType);
  const parsed = regionInput.safeParse({
    province: b.serviceProvince,
    city: b.city,
    fsa: b.serviceFsa,
    category,
  });
  const nearby = nearbyOwnerArea(b);
  if (
    !onsiteCategories.some(c => c === category) ||
    restricted.test(b.repairType + " " + (b.message || ""))
  )
    return "This service requires a qualification review before assignment.";
  if (
    !parsed.success ||
    (!nearby && (!defaultStaff(b) || !/^H[123489]/.test(parsed.data.fsa))) ||
    !fsaPoint("QC", parsed.data.fsa) ||
    !Number.isFinite(+date)
  )
    return "Check the service city and postal code before assigning Richard.";
  const city = parsed.data.city;
  if (
    await tx.regionalCoverage.count({
      where: {
        active: false,
        province: "QC",
        category,
        city: {
          in: [
            "",
            city,
            city.replace(/[ ‑–—]/g, "-"),
            city.replace(/[-‑–—]/g, " "),
          ],
        },
        fsa: { in: ["", parsed.data.fsa] },
      },
    })
  )
    return "Service is suspended in this area. Review coverage before confirming.";
  if(!checkSchedule)return null;
  const bookings = await tx.booking.findMany({
    where: {
      staffAssigned: "Richard",
      status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS"] },
      appointmentTime: { not: null },
    },
    select: { id: true, appointmentTime: true },
  });
  return bookings.some(
    other =>
      other.id !== b.id &&
      Math.abs(Date.parse(other.appointmentTime!) - date.valueOf()) < 7200000
  )
    ? "Richard has another appointment within two hours. Choose a different time."
    : null;
}

export async function ownerSlot(...args: Parameters<typeof ownerSlotProblem>) {
  return (await ownerSlotProblem(...args)) === null;
}
