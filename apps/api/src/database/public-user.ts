import { PublicUser } from '../models';
import { urlFromKey } from '../storage/file-url';

/** Use in Prisma queries to load just enough of a user to show their name and badge. */
export const authorSelect = {
  id: true,
  name: true,
  displayName: true,
  role: true,
  avatarUrl: true,
  avatarKey: true,
  reputation: true,
  lawyerProfile: { select: { verificationStatus: true } },
} as const;

type UserLike = {
  id: string;
  name: string;
  displayName: string | null;
  role: PublicUser['role'];
  avatarUrl: string | null;
  avatarKey?: string | null;
  reputation: number;
  lawyerProfile?: { verificationStatus: string } | null;
};

export function isVerifiedLawyer(user: UserLike | null | undefined): boolean {
  return !!user && user.role === 'lawyer' && user.lawyerProfile?.verificationStatus === 'approved';
}

/**
 * The name shown publicly. If someone typed their email address as their name,
 * only the part before "@" is shown, so email addresses are never made public.
 */
export function publicName(name: string): string {
  const n = name.trim();
  return n.includes('@') ? n.split('@')[0] || 'Member' : n;
}

/** Turn a database user into the safe public version (never exposes email, phone, password…). */
export function toPublicUser(user: UserLike | null | undefined): PublicUser | null {
  if (!user) return null;
  return {
    id: user.id,
    name: publicName(user.displayName || user.name),
    role: user.role,
    verified: isVerifiedLawyer(user),
    avatarUrl: urlFromKey(user.avatarKey, user.avatarUrl),
    reputation: user.reputation,
  };
}
