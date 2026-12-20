/**
 * Accounts for Apple and Google app review.
 *
 *   npx tsx scripts/review-accounts.ts          # dry run: what would change
 *   npx tsx scripts/review-accounts.ts --run    # create or refresh, print passwords
 *
 * Run it where the server runs (Render → shlep-api → Shell). Reviewers cannot
 * receive a Swiss SMS code or pass Stripe Identity with their own passport,
 * so these two accounts are marked phone- and ID-verified by hand. That is the
 * only thing that sets them apart from real accounts; everything else (payments,
 * the code rule, disputes) works exactly as for anyone else. A fresh password
 * is generated on every --run, so an old review password stops working.
 *
 * The addresses use the shlep.ch domain so nobody else can sign up with them.
 */
import 'dotenv/config';
import { randomBytes } from 'crypto';
import { TERMS_VERSION } from '@peerdeliver/shared';
import { prisma } from '../src/config';
import { hashPassword } from '../src/utils/password';

const ACCOUNTS = [
  { email: 'review-sender@shlep.ch', firstName: 'Review', lastName: 'Sender', role: 'sender' as const },
  { email: 'review-driver@shlep.ch', firstName: 'Review', lastName: 'Driver', role: 'both' as const, vehicle: true },
];

async function main() {
  const run = process.argv.includes('--run');
  for (const a of ACCOUNTS) {
    const existing = await prisma.user.findUnique({ where: { email: a.email }, select: { id: true } });
    if (!run) {
      console.log(`${existing ? 'would refresh' : 'would create'} ${a.email} (${a.role})`);
      continue;
    }
    const password = `Shlep-${randomBytes(6).toString('base64url')}-Review`;
    const data = {
      passwordHash: await hashPassword(password),
      firstName: a.firstName,
      lastName: a.lastName,
      role: a.role,
      language: 'de',
      phoneVerified: true,
      idVerified: true,
      verificationStatus: 'verified' as const,
      termsAcceptedAt: new Date(),
      termsVersion: TERMS_VERSION,
      codeRuleAcceptedAt: new Date(),
      suspendedAt: null,
      ...(a.vehicle ? { licensePlate: 'ZH 000000', carModel: 'Review car', vehicleSize: 'M' as const } : {}),
    };
    const user = existing
      ? await prisma.user.update({ where: { email: a.email }, data, select: { id: true } })
      : await prisma.user.create({ data: { email: a.email, ...data }, select: { id: true } });
    console.log(`${a.email}  password: ${password}  (id ${user.id})`);
  }
  if (!run) console.log('\nAdd --run to create or refresh them.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
