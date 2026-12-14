import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/security/auth";
import { DashboardShell } from "@/modules/dashboard/components/dashboard-shell";

export const instant = false;

export default async function IntegrationsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <DashboardShell
      user={{
        fullName: user.profiles?.full_name || user.email,
        email: user.email,
      }}
    >
      {children}
    </DashboardShell>
  );
}
