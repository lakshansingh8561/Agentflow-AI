import Link from "next/link";

const features = [
  {
    title: "AI Agents",
    description: "Create and manage intelligent AI agents.",
    href: "/agents",
  },
  {
    title: "Workflows",
    description: "Build and automate your business processes.",
    href: "/workflows",
  },
  {
    title: "Documents",
    description: "Manage your documents and AI-powered content.",
    href: "/documents",
  },
  {
    title: "Integrations",
    description: "Connect external tools and services.",
    href: "/integrations",
  },
];

export function DashboardOverview() {
  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-bold tracking-tight">
          Welcome to AgentFlow AI
        </h1>
        <p className="mt-2 text-sm text-gray-500">
          Manage your AI agents, workflows, documents, and integrations
          from one place.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold">
          Your workspace
        </h2>

        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {features.map((feature) => (
            <Link
              key={feature.href}
              href={feature.href}
              className="rounded-xl border bg-white p-5 transition hover:border-gray-400 hover:shadow-sm"
            >
              <h3 className="font-semibold">{feature.title}</h3>

              <p className="mt-2 text-sm leading-6 text-gray-500">
                {feature.description}
              </p>

              <span className="mt-5 inline-block text-sm font-medium">
                Explore feature →
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}