import { Suspense } from "react";
import { IntegrationsDashboard } from "@/modules/integrations/components/integrations-dashboard";

async function IntegrationsWithParams({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; connected?: string }>;
}) {
  const params = await searchParams;

  return (
    <IntegrationsDashboard
      initialQueryError={params.error}
      initialConnectedProvider={params.connected}
    />
  );
}

export default function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; connected?: string }>;
}) {
  return (
    <Suspense fallback={<div className="text-sm text-gray-500">Loading integrations...</div>}>
      <IntegrationsWithParams searchParams={searchParams} />
    </Suspense>
  );
}
