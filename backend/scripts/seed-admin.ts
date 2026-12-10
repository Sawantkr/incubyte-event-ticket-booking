import 'dotenv/config';
import bcrypt from 'bcrypt';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME ?? 'Event Administrator';
  if (!email || !password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD before running the seed script');
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must contain at least 12 characters');

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.upsert({
    where: { email },
    update: { name, passwordHash, role: UserRole.ADMIN },
    create: { name, email, passwordHash, role: UserRole.ADMIN },
  });
  console.log(`Admin account ready: ${email}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
