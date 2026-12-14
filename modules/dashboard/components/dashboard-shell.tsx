import Link from "next/link";
import type { ReactNode } from "react";
import { LogoutButton } from "./logout-button";

interface DashboardShellProps {
  children: ReactNode;
  user: {
    fullName: string;
    email: string;
  };
}

const navigation = [
  { label: "Overview", href: "/dashboard" },
  { label: "AI Chat", href: "/dashboard/chat" },
  { label: "AI Agents", href: "/agents" },
  { label: "Workflows", href: "/workflows" },
  { label: "Documents", href: "/documents" },
  { label: "Integrations", href: "/integrations" },
  { label: "Approvals", href: "/approvals" },
];

export function DashboardShell({
  children,
  user,
}: DashboardShellProps) {
  return (
    <div className="flex min-h-screen bg-gray-50">
      {/* Sidebar */}
      <aside className="hidden w-64 flex-col border-r bg-white p-5 md:flex">
        <div className="mb-10">
          <h1 className="text-2xl font-bold tracking-tight">
            AgentFlow AI
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            AI Automation Platform
          </p>
        </div>

        <nav className="flex-1 space-y-2">
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="block rounded-lg px-4 py-3 text-sm font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="border-t pt-4">
          <p className="text-sm font-semibold">{user.fullName}</p>
          <p className="mt-1 truncate text-xs text-gray-500">
            {user.email}
          </p>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b bg-white px-6">
          <h2 className="text-lg font-semibold">Dashboard</h2>

         <div className="flex items-center gap-4">
            <div className="text-sm text-gray-600">
                {user.fullName}
            </div>

            <LogoutButton />
        </div>
        </header>

       <main className="min-w-0 flex-1 p-3 sm:p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}