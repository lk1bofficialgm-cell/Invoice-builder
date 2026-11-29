import { prisma } from "./prisma";

export async function getSettings() {
  return (
    (await prisma.appSettings.findUnique({ where: { id: "app" } })) ??
    (await prisma.appSettings.create({ data: { id: "app" } }))
  );
}
