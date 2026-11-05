import type { LawyerProfile, User } from '../generated/prisma/client';
import type { Role } from '../generated/prisma/enums';

/** A user loaded together with their lawyer profile (if any). */
export type UserWithProfile = User & { lawyerProfile: LawyerProfile | null };

/** The only user data that is safe to send to the browser. */
export interface PublicUser {
  id: string;
  name: string;
  role: Role;
  /** true only for lawyers whose licence an admin has approved */
  verified: boolean;
  avatarUrl: string | null;
  reputation: number;
}
