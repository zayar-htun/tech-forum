'use client';

import { useState } from 'react';
import { initials } from '@/lib/format';

/**
 * Round profile photo. Falls back to initials when there's no photo
 * or it fails to load (e.g. an expired Google photo link).
 */
export function Avatar({ name, src, size = 'md' }: { name: string; src?: string | null; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const [broken, setBroken] = useState(false);
  const cls = `avatar ${size === 'md' ? '' : `avatar-${size}`}`;

  if (src && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className={`${cls} avatar-img`}
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer" // Google photos refuse requests that carry a referrer
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className={cls} aria-hidden>
      {initials(name)}
    </span>
  );
}
