import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-gray-800">
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">
        Privacy Policy — AgentFlow AI
      </h1>
      <p className="mt-2 text-sm text-gray-500">
        Effective Date: December 14, 2026
      </p>

      <section className="mt-8 space-y-4 text-sm leading-6">
        <h2 className="text-lg font-semibold text-gray-900">
          1. Data We Access
        </h2>
        <p>
          When you connect external services such as Gmail, Google Sheets, or
          Slack to AgentFlow AI, we only request the permissions you explicitly
          authorize via OAuth 2.0:
        </p>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            <strong>Gmail:</strong> Read messages when requested by your agents
            or workflows, and send emails only after your explicit human
            approval.
          </li>
          <li>
            <strong>Google Sheets:</strong> Read, append, and update
            spreadsheet ranges specified in your workflows.
          </li>
          <li>
            <strong>Slack:</strong> Post notifications to channels you select.
          </li>
        </ul>
      </section>

      <section className="mt-6 space-y-3 text-sm leading-6">
        <h2 className="text-lg font-semibold text-gray-900">
          2. Credential Security
        </h2>
        <p>
          OAuth access tokens, refresh tokens, and API keys are encrypted at
          rest on the server using AES-256-GCM and are never exposed to client
          browsers. You may disconnect any integration at any time from the
          Integrations dashboard to permanently delete its stored credentials.
        </p>
      </section>

      <section className="mt-6 space-y-3 text-sm leading-6">
        <h2 className="text-lg font-semibold text-gray-900">
          3. Google API Limited Use
        </h2>
        <p>
          AgentFlow AI&apos;s use and transfer of information received from
          Google APIs adheres to the Google API Services User Data Policy,
          including the Limited Use requirements. We do not sell user data or
          use Google Workspace data to train generalized AI models.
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
