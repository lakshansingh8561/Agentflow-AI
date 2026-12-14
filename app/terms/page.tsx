import Link from "next/link";

export default function TermsOfServicePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-gray-800">
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">
        Terms of Service — AgentFlow AI
      </h1>
      <p className="mt-2 text-sm text-gray-500">
        Effective Date: December 14, 2026
      </p>

      <section className="mt-8 space-y-3 text-sm leading-6">
        <p>
          AgentFlow AI provides AI agent orchestration, workflow automation, and
          third-party service integrations. Sensitive external actions—such as
          sending emails, modifying spreadsheets, or posting messages—require
          explicit human approval before execution.
        </p>
        <p>
          You are responsible for the third-party accounts you connect and for
          reviewing actions presented in the Approvals inbox before approving
          them.
        </p>
      </section>

      <div className="mt-10 border-t pt-6 text-sm">
        <Link href="/" className="font-medium text-gray-900 underline">
          Back to AgentFlow AI
        </Link>
      </div>
    </main>
  );
}
