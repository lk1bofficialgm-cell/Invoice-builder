import { randomBytes } from "crypto";
import { prisma } from "./prisma";

export * from "./totals";

export function generateShareSlug(): string {
  return randomBytes(9).toString("base64url");
}

export async function nextInvoiceNumber(): Promise<string> {
  const latest = await prisma.invoice.findFirst({
    orderBy: { createdAt: "desc" },
    select: { invoiceNumber: true },
  });
  const lastNum = latest
    ? parseInt(latest.invoiceNumber.replace(/\D/g, ""), 10) || 0
    : 0;
  return `FV-${String(lastNum + 1).padStart(4, "0")}`;
}
