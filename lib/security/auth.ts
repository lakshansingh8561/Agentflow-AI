
import { prisma } from "@/lib/database/prisma";
import { verifySession } from "@/lib/security/session";

export async function getCurrentUser() {
  const userId = await verifySession();

  if (!userId) {
    return null;
  }

  const user = await prisma.users.findUnique({
    where: {
      id: userId,
      is_active: true,
    },
    select: {
      id: true,
      email: true,
      is_verified: true,
      created_at: true,
      profiles: {
        select: {
          full_name: true,
          username: true,
          avatar_url: true,
          timezone: true,
        },
      },
    },
  });

  return user;
}
