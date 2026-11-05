'use client';

/**
 * ♥ Like button with a count. Used on questions, answers and replies.
 * A like is saved as an upvote in the API (value 1); clicking again removes it (value 0).
 */
export function LikeButton({
  count,
  liked,
  onToggle,
  disabled,
  small,
}: {
  count: number;
  liked: boolean;
  onToggle: () => void;
  /** e.g. your own post */
  disabled?: boolean;
  small?: boolean;
}) {
  const n = Math.max(0, count);
  return (
    <button
      type="button"
      className={`like-btn ${liked ? 'is-liked' : ''} ${small ? 'like-sm' : ''}`}
      aria-pressed={liked}
      aria-label={`${liked ? 'Unlike' : 'Like'}${n ? `, ${n} ${n === 1 ? 'like' : 'likes'}` : ''}`}
      title={disabled ? "You can't like your own post" : undefined}
      disabled={disabled}
      onClick={onToggle}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path
          d="M12 20.5s-7.5-4.6-9.3-9.6C1.4 7.2 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.4 0 5.8 3.2 4.5 6.9-1.8 5-9.3 9.6-9.3 9.6z"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      <span>{n > 0 ? n : 'Like'}</span>
    </button>
  );
}
