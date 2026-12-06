import { prisma } from '../config';
import { AppError } from '../middleware';

/**
 * Who may carry a stranger's parcel.
 *
 * The website promises drivers whose identity has been checked. Until now that
 * promise was collected but never enforced: claiming, accepting and picking up
 * a delivery only asked whether we could pay the driver, never who they were.
 *
 * The rule is the one the verification flow already computes:
 * verificationStatus = 'verified' means the phone number AND the ID document
 * have been confirmed.
 *
 * ALLOW_PHONE_ONLY_DRIVERS=true relaxes this to a confirmed phone number. It
 * exists for one situation — a closed pilot with people you know, while the
 * Stripe Identity application is still in review — and it is logged at boot.
 * It must not be on for a public launch, and while it is on the product must
 * not describe drivers as ID-checked.
 */
export function phoneOnlyDriversAllowed(): boolean {
  return process.env.ALLOW_PHONE_ONLY_DRIVERS === 'true';
}

export const VERIFICATION_REQUIRED = 'VERIFICATION_REQUIRED';

export async function assertDriverVerified(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { verificationStatus: true, phoneVerified: true },
  });
  if (!user) throw new AppError(404, 'User not found');
  if (user.verificationStatus === 'verified') return;
  if (phoneOnlyDriversAllowed() && user.phoneVerified) return;
  throw new AppError(
    403,
    phoneOnlyDriversAllowed()
      ? 'Bitte bestätige zuerst deine Telefonnummer, bevor du Lieferungen übernimmst.'
      : 'Bitte bestätige zuerst deine Identität und deine Telefonnummer, bevor du Lieferungen übernimmst.',
    VERIFICATION_REQUIRED,
  );
}

export const ACCOUNT_SUSPENDED = 'ACCOUNT_SUSPENDED';
export const CODE_RULE_REQUIRED = 'CODE_RULE_REQUIRED';

/**
 * A suspended account may still finish what it already started (pick up and
 * deliver a parcel it holds, see its history), but takes on nothing new: no
 * new delivery, no new route, no new claim.
 */
export async function assertNotSuspended(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { suspendedAt: true } });
  if (!user) throw new AppError(404, 'User not found');
  if (user.suspendedAt) {
    throw new AppError(
      403,
      'Dein Konto ist gesperrt, weil du innert 90 Tagen 3 Streitfälle verloren hast. Du kannst eine Überprüfung durch eine Person verlangen: hello@shlep.ch.',
      ACCOUNT_SUSPENDED,
    );
  }
}

/**
 * Taking on a delivery as a driver: verified, not suspended, and the payment
 * rule ("no delivery code, no payment") confirmed once, on its own, not only
 * somewhere in the terms. Picking up a parcel already accepted needs only
 * assertDriverVerified.
 */
export async function assertCanTakeDeliveries(userId: string): Promise<void> {
  await assertDriverVerified(userId);
  await assertNotSuspended(userId);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { codeRuleAcceptedAt: true } });
  if (!user?.codeRuleAcceptedAt) {
    throw new AppError(
      403,
      'Bitte bestätige zuerst die Zahlungsregel: Ohne Code der empfangenden Person gibt es keine Bezahlung.',
      CODE_RULE_REQUIRED,
    );
  }
}
