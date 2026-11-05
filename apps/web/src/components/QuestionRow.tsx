import Link from 'next/link';
import { timeAgo } from '@/lib/format';
import { questionPath, topicPath } from '@/lib/urls';
import { QuestionSummary } from '@/lib/types';
import { Avatar, Badge } from './ui';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** One question in the list: who/when on top, then title, excerpt and chips. */
export function QuestionRow({ q }: { q: QuestionSummary }) {
  const status = q.hasAcceptedAnswer ? 'is-solved' : q.answerCount > 0 ? 'is-answered' : '';
  const images = q.media.filter((m) => m.type === 'image');
  const videos = q.media.filter((m) => m.type === 'video');
  const cover = images[0] ?? videos[0];
  const href = questionPath(q);

  return (
    <article className={`qrow ${cover ? 'has-media' : ''}`}>
      <Link href={href} className={`qrow-count ${status}`} aria-label={`${q.answerCount} answers`} tabIndex={-1}>
        <strong>{q.answerCount}</strong>
        <span>{q.hasAcceptedAnswer ? 'solved' : q.answerCount === 1 ? 'answer' : 'answers'}</span>
      </Link>

      <div className="qrow-main">
        <div className="qrow-by">
          {q.author ? <Avatar name={q.author.name} src={q.author.avatarUrl} size="sm" /> : <span className="avatar avatar-sm avatar-anon" aria-hidden>?</span>}
          <span className="qrow-by-name">{q.author?.name ?? 'Anonymous'}</span>
          {q.author?.role === 'lawyer' && q.author.verified && <Badge tone="verified">✓ Verified lawyer</Badge>}
          <span className="qrow-time">{timeAgo(q.createdAt)}</span>
        </div>

        <h3 className="qrow-title">
          <Link href={href}>{q.title}</Link>
        </h3>
        <p className="qrow-excerpt">{q.excerpt}</p>

        <div className="qrow-chips">
          {q.category && (
            <Link href={topicPath(q.category.slug)} className="chip chip-topic chip-link">
              {q.category.name}
            </Link>
          )}
          <span className="chip">
            <PinIcon /> {q.jurisdiction}
          </span>
          {images.length > 0 && (
            <span className="chip">
              <PhotoIcon /> {plural(images.length, 'photo', 'photos')}
            </span>
          )}
          {videos.length > 0 && (
            <span className="chip">
              <PlayIcon /> {plural(videos.length, 'video', 'videos')}
            </span>
          )}
          {q.score > 0 && (
            <span className="chip">
              <HeartIcon /> {q.score}
            </span>
          )}
          {q.hasLawyerAnswer && <span className="chip chip-verified">✓ Lawyer answered</span>}
        </div>
      </div>

      {cover && (
        <Link href={href} className="qrow-media" tabIndex={-1} aria-hidden>
          {cover.type === 'image' ? (
            <img src={cover.url} alt="" loading="lazy" />
          ) : (
            <video src={`${cover.url}#t=0.5`} muted playsInline preload="metadata" />
          )}
          {cover.type === 'video' && (
            <span className="qrow-play">
              <PlayIcon />
            </span>
          )}
          {q.media.length > 1 && <span className="qrow-media-count">+{q.media.length - 1}</span>}
        </Link>
      )}
    </article>
  );
}

const icon = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

function PinIcon() {
  return (
    <svg {...icon}>
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}
function PhotoIcon() {
  return (
    <svg {...icon}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="M21 16l-5-5-9 9" />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg {...icon} fill="currentColor" stroke="none">
      <path d="M8 5.5v13l11-6.5z" />
    </svg>
  );
}
function HeartIcon() {
  return (
    <svg {...icon}>
      <path d="M12 20.5s-7.5-4.6-9.3-9.6C1.4 7.2 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.4 0 5.8 3.2 4.5 6.9-1.8 5-9.3 9.6-9.3 9.6z" />
    </svg>
  );
}
