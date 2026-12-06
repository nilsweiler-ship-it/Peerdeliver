import { z } from 'zod';

/**
 * The version of the terms and privacy policy a new account accepts — the
 * date they were last changed (keep in step with LEGAL_LAST_UPDATED in the
 * app's legal/content.ts). Stored with the account as proof of consent.
 */
export const TERMS_VERSION = '2026-12-06';

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  role: z.enum(['sender', 'driver', 'both', 'recipient']),
  phone: z.string().optional(),
  // Italian too: the app and every email template speak it, but sign-up
  // refused 'it' and the app quietly sent Ticino users English instead.
  language: z.enum(['en', 'de', 'fr', 'it']).default('en'),
  licensePlate: z.string().max(10).optional(),
  carModel: z.string().max(100).optional(),
  maxLoadKg: z.number().positive().optional(),
  vehicleSize: z.enum(['S', 'M', 'L', 'XL']).optional(),
  // Consent is an explicit yes. It used to be implied by a (pre-ticked)
  // checkbox and never reached the server, so there was no record of it.
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'Bitte akzeptiere die AGB und die Datenschutzerklärung.' }),
  }),
  // A separate, explicit yes to decisions taken by rule without a person
  // (payments by the code rule, suspensions): Art. 21 para. 3 lit. b DSG.
  acceptAutomatedDecisions: z.literal(true, {
    errorMap: () => ({ message: 'Bitte bestätige, dass Zahlungen und Sperren automatisch nach der Code-Regel entschieden werden.' }),
  }),
});

/** An existing account accepts a new version of the terms. */
export const acceptTermsSchema = z.object({
  acceptTerms: registerSchema.shape.acceptTerms,
  acceptAutomatedDecisions: registerSchema.shape.acceptAutomatedDecisions,
});

/**
 * What a user may change about themselves. Unknown fields are dropped, and
 * each value is checked: an unvalidated update used to store a language of
 * 'klingon' and turn a negative load into a 500 with Prisma internals.
 * `role` is limited to the self-service roles; never 'admin'.
 */
export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().max(25).optional(),
  bio: z.string().max(500).optional(),
  language: z.enum(['en', 'de', 'fr', 'it']).optional(),
  role: z.enum(['sender', 'driver', 'both', 'recipient']).optional(),
  shareLocation: z.boolean().optional(),
  licensePlate: z.string().trim().max(10).nullable().optional(),
  carModel: z.string().trim().max(100).nullable().optional(),
  maxLoadKg: z.number().positive().max(2000).nullable().optional(),
  vehicleSize: z.enum(['S', 'M', 'L', 'XL']).nullable().optional(),
});

/** A chat message: not empty, not a novel. */
export const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Die Nachricht ist leer.').max(2000, 'Die Nachricht ist zu lang (höchstens 2000 Zeichen).'),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
