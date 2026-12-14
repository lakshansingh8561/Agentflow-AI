
import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/database/prisma";

/**
 * Executes database queries using the authenticated PostgreSQL role
 * and the user ID obtained from a verified application session.
 */
export async function withUser<T>(
  userId: string,
  callback: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  if (!userId) {
    throw new Error("A verified user ID is required.");
  }

  return prisma.$transaction(async (tx) => {
    // Switch the current transaction to the authenticated database role.
    // This is a static SQL statement, not user-provided SQL.
    await tx.$executeRawUnsafe("SET LOCAL ROLE authenticated");

    // Set the current application user for this transaction only.
    await tx.$queryRaw`
      SELECT set_config('app.current_user_id', ${userId}, true)
    `;

    // All callback queries must use this transaction client.
    return callback(tx);
  });
}
