import {
  hashPassword,
  verifyPassword,
} from "../lib/security/password";

async function testPassword() {
  const password = "AgentFlow@123";

  const hashedPassword = await hashPassword(password);

  console.log(
    "Hash generated:",
    hashedPassword.startsWith("$argon2id$")
  );

  console.log(
    "Correct password:",
    await verifyPassword(password, hashedPassword)
  );

  console.log(
    "Incorrect password:",
    await verifyPassword("WrongPassword123", hashedPassword)
  );
}

testPassword().catch(console.error);