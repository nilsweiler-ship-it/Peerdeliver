export type UserRole = 'sender' | 'driver' | 'both' | 'recipient' | 'admin';

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  phone?: string;
  avatarUrl?: string;
  bio?: string;
  licensePlate?: string;
  carModel?: string;
  maxLoadKg?: number;
  /** Largest package size the driver's vehicle can carry. */
  vehicleSize?: 'S' | 'M' | 'L';
  shareLocation?: boolean;
  verificationStatus: VerificationStatus;
  phoneVerified?: boolean;
  idVerified?: boolean;
  plateVerified?: boolean;
  averageRating?: number;
  totalRatings: number;
  totalDeliveries: number;
  co2Saved: number;
  language: string;
  /** Version of the terms this account last accepted (TERMS_VERSION). */
  termsVersion?: string | null;
  termsAcceptedAt?: string | null;
  /** Set when the account is suspended after repeated lost disputes. */
  suspendedAt?: string | null;
  /** When the driver confirmed "no delivery code, no payment". */
  codeRuleAcceptedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUser {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string;
  role: UserRole;
  verificationStatus: VerificationStatus;
  averageRating?: number;
  totalRatings: number;
  totalDeliveries: number;
  co2Saved: number;
}
