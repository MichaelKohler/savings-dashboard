import * as readline from "readline/promises";
import { stdin as input, stdout as output } from "process";

import { PrismaClient } from "../src/generated/prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";

const rl = readline.createInterface({ input, output });

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  const email = await rl.question(
    "Enter the email of the user to change the password for: "
  );
  const password = await rl.question("Enter the new password: ");

  if (!email || !password) {
    console.error("Email and password are required.");
    return;
  }

  const existingUser = await prisma.user.findFirst({
    where: {
      email,
    },
  });

  if (!existingUser) {
    throw new Error("USER_NOT_FOUND");
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  await prisma.password.update({
    where: {
      userId: existingUser.id,
    },
    data: {
      hash: hashedPassword,
    },
  });

  console.log(`Password for user ${email} changed successfully. 🌱`);
  console.log(
    "Note: Existing passkeys keep working. If the old password was compromised, also check the registered passkeys on the /passkeys page and remove any you do not recognize."
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    rl.close();
    process.exit(0);
  });
