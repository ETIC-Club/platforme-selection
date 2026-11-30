import { notFound, redirect } from "next/navigation";
import { EventNameProvider } from "@/components/EventNameProvider";
import { getActor, HttpError, requireEventAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function EventLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const id = Number((await params).id);
  // Same rule as the APIs: the name is only read for someone allowed to see the event.
  try {
    requireEventAccess(await getActor(), id);
  } catch (error) {
    if (error instanceof HttpError) redirect(error.status === 401 ? "/login" : "/events");
    throw error;
  }
  const event = await prisma.event.findUnique({ where: { id }, select: { name: true } });
  if (!event) notFound();
  return <EventNameProvider name={event.name}>{children}</EventNameProvider>;
}
