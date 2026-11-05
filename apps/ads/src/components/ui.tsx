// Reusable building blocks. Use these everywhere so the look stays consistent.

import Link from 'next/link';
import {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { initials } from '@/lib/format';
import { PublicUser } from '@/lib/types';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'md' | 'sm';

const btnClass = (variant: Variant, size: Size, block?: boolean, extra = '') =>
  ['btn', `btn-${variant}`, size === 'sm' && 'btn-sm', block && 'btn-block', extra].filter(Boolean).join(' ');

export function Button({
  variant = 'primary',
  size = 'md',
  block,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; block?: boolean }) {
  return <button className={btnClass(variant, size, block, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={btnClass(variant, size)}>
      {children}
    </Link>
  );
}

type Tone = 'neutral' | 'verified' | 'best' | 'pending';
export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return <span className={`badge ${tone === 'neutral' ? '' : `badge-${tone}`}`}>{children}</span>;
}

/** Label + control + optional hint/counter in one block. */
export function Field({
  label,
  hint,
  count,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  count?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={htmlFor}>
        <span>{label}</span>
        {count && <span className="field-count">{count}</span>}
      </label>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

export const Input = ({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) => (
  <input className={`input ${className}`} {...props} />
);
export const Textarea = ({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea className={`input ${className}`} {...props} />
);
export const Select = ({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select className={`input ${className}`} {...props} />
);

export function Alert({ children }: { children: ReactNode }) {
  return (
    <div className="alert" role="alert">
      {children}
    </div>
  );
}

export function Avatar({ name, small }: { name: string; small?: boolean }) {
  return (
    <span className={`avatar ${small ? 'avatar-sm' : ''}`} aria-hidden>
      {initials(name)}
    </span>
  );
}

/** Name + verified badge. Pass null for anonymous posts. */
export function UserTag({ user, small }: { user: PublicUser | null; small?: boolean }) {
  if (!user) {
    return (
      <span className="user-tag">
        <span className={`avatar avatar-anon ${small ? 'avatar-sm' : ''}`} aria-hidden>
          ?
        </span>
        <span>Anonymous</span>
      </span>
    );
  }
  return (
    <span className="user-tag">
      <Avatar name={user.name} small={small} />
      <span className="user-tag-name">{user.name}</span>
      {user.role === 'lawyer' && user.verified && <Badge tone="verified">✓ Verified lawyer</Badge>}
      {(user.role === 'admin' || user.role === 'moderator') && <Badge>Moderator</Badge>}
    </span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}
