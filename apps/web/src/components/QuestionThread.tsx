'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { timeAgo } from '@/lib/format';
import { Answer, QuestionDetail, ViewerState } from '@/lib/types';
import { buildChildren, ChevronIcon, CommentTree, countAll, ReplyForm, ReplyIcon, ThreadActions } from './CommentTree';
import { LikeButton } from './LikeButton';
import { SponsoredAd } from './SponsoredAd';
import { questionPath, topicPath } from '@/lib/urls';
import { MediaGallery } from './MediaGallery';
import { Alert, Avatar, Badge, Button, ButtonLink, EmptyState, Field, Textarea } from './ui';

const emptyViewer: ViewerState = { isAuthor: false, questionVote: 0, answerVotes: {} };
type Sort = 'top' | 'newest';

/** The question page: question, answers (with reply threads), likes, best answer and the answer box. */
export function QuestionThread({ question }: { question: QuestionDetail }) {
  const { user, token } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState(question);
  const [viewer, setViewer] = useState<ViewerState>(emptyViewer);
  const [error, setError] = useState('');
  const [sort, setSort] = useState<Sort>('top');

  useEffect(() => setQ(question), [question]);

  // Load "what have I liked / am I the asker" once logged in.
  useEffect(() => {
    if (!token) return setViewer(emptyViewer);
    api<ViewerState>(`/questions/${q.id}/viewer`, { token }).then(setViewer).catch(() => {});
  }, [token, q.id]);

  const needLogin = () => {
    if (!token) router.push(`/login?next=${encodeURIComponent(questionPath(q))}`);
    return !token;
  };

  /** Like / unlike the question (saved as an upvote). */
  async function likeQuestion() {
    if (needLogin()) return;
    const value = viewer.questionVote === 1 ? 0 : 1;
    try {
      const res = await api<{ score: number; myVote: number }>(`/questions/${q.id}/vote`, { method: 'POST', body: { value }, token });
      setQ({ ...q, score: res.score });
      setViewer({ ...viewer, questionVote: res.myVote });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  /** Like / unlike an answer or reply. */
  async function likeAnswer(a: Answer) {
    if (needLogin()) return;
    const value = viewer.answerVotes[a.id] === 1 ? 0 : 1;
    try {
      const res = await api<{ score: number; myVote: number }>(`/answers/${a.id}/vote`, { method: 'POST', body: { value }, token });
      setQ({ ...q, answers: q.answers.map((x) => (x.id === a.id ? { ...x, score: res.score } : x)) });
      setViewer({ ...viewer, answerVotes: { ...viewer.answerVotes, [a.id]: res.myVote } });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function markBest(a: Answer) {
    try {
      await api(`/answers/${a.id}/accept`, { method: 'POST', token });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function postReply(parentId: string, body: string) {
    if (needLogin()) return;
    await api(`/questions/${q.id}/answers`, { method: 'POST', body: { body, parentId }, token });
    router.refresh();
  }

  const childrenOf = buildChildren(q.answers);
  // The API already returns "top" order: best answer, then verified lawyers, then most liked.
  const topLevel = q.answers.filter((a) => !a.parentId);
  const answers = sort === 'newest' ? [...topLevel].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : topLevel;
  const count = topLevel.length;
  const actions: ThreadActions = {
    userId: user?.id,
    myVotes: viewer.answerVotes,
    onLike: likeAnswer,
    onReply: postReply,
  };

  return (
    <div className="thread-grid">
      <div className="thread">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/">Questions</Link>
          {q.category && (
            <>
              <span aria-hidden>/</span>
              <Link href={topicPath(q.category.slug)}>{q.category.name}</Link>
            </>
          )}
        </nav>

        {/* ---------- the question ---------- */}
        <article className="question-card">
          <header className="byline">
            {q.author ? <Avatar name={q.author.name} src={q.author.avatarUrl} /> : <span className="avatar avatar-anon" aria-hidden>?</span>}
            <div className="byline-text">
              <span className="byline-name">{q.author?.name ?? 'Anonymous'}</span>
              <span className="byline-sub">
                asked {timeAgo(q.createdAt)} in {q.jurisdiction}
              </span>
            </div>
            {q.category && (
              <span className="byline-end">
                <Badge>{q.category.name}</Badge>
              </span>
            )}
          </header>
          <h1 className="question-title">{q.title}</h1>
          <p className="prose">{q.body}</p>
          <MediaGallery media={q.media} />
          {q.tags?.length > 0 && (
            <ul className="question-tags" aria-label="Question tags">
              {q.tags.map((tag) => (
                <li key={tag.id} className="question-tag">
                  <span className="question-tag-hash" aria-hidden="true">#</span>
                  <bdi>{tag.name}</bdi>
                </li>
              ))}
            </ul>
          )}
          <div className="action-bar">
            <LikeButton count={q.score} liked={viewer.questionVote === 1} onToggle={likeQuestion} disabled={viewer.isAuthor} />
            <a href="#answers" className="action-link">
              <ReplyIcon /> {count} {count === 1 ? 'answer' : 'answers'}
            </a>
            <span className="spacer" />
            {!viewer.isAuthor && (
              <a href="#your-answer" className="btn btn-secondary btn-sm">
                Write an answer
              </a>
            )}
          </div>
        </article>

        {error && <Alert>{error}</Alert>}

        {/* ---------- answers ---------- */}
        <div className="answers-head" id="answers">
          <h2>
            {count} {count === 1 ? 'answer' : 'answers'}
          </h2>
          {count > 1 && (
            <div className="sort" role="group" aria-label="Sort answers">
              {(['top', 'newest'] as const).map((s) => (
                <button key={s} type="button" aria-pressed={sort === s} onClick={() => setSort(s)}>
                  {s === 'top' ? 'Top' : 'Newest'}
                </button>
              ))}
            </div>
          )}
        </div>

        {count === 0 && (
          <div className="qlist">
            <EmptyState title="No answers yet">
              <p>If you&apos;ve been in a similar situation, your answer could really help.</p>
            </EmptyState>
          </div>
        )}

        <div className="answer-list">
          {answers.map((a) => (
            <AnswerCard
              key={a.id}
              answer={a}
              childrenOf={childrenOf}
              actions={actions}
              canMarkBest={viewer.isAuthor}
              onMarkBest={() => markBest(a)}
              onReplyClick={needLogin}
            />
          ))}
        </div>

        <AnswerBox questionId={q.id} onPosted={() => router.refresh()} />
      </div>

      <aside className="side">
        <SponsoredAd placement="question_page" category={q.category?.slug} where={q.jurisdiction} variant="side" />
        <div className="panel">
          <h3>Have a similar problem?</h3>
          <p className="muted" style={{ fontSize: 'var(--fs-sm)', marginBottom: 14 }}>
            Every case is a little different. Ask your own question to get answers about your situation.
          </p>
          <ButtonLink href="/ask" variant="secondary">
            Ask your question
          </ButtonLink>
        </div>
        <div className="panel">
          <h3>About these answers</h3>
          <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
            Answers are general information, not legal advice. Look for the ✓ Verified lawyer badge, and speak to a
            licensed lawyer before acting on anything important.
          </p>
        </div>
      </aside>
    </div>
  );
}

/** One top-level answer: author on top, then the answer, actions, and its reply thread. */
function AnswerCard({
  answer: a,
  childrenOf,
  actions,
  canMarkBest,
  onMarkBest,
  onReplyClick,
}: {
  answer: Answer;
  childrenOf: Map<string, Answer[]>;
  actions: ThreadActions;
  canMarkBest: boolean;
  onMarkBest: () => void;
  /** returns true when the user must log in first (and redirects) */
  onReplyClick: () => boolean;
}) {
  const [replying, setReplying] = useState(false);
  const [threadHidden, setThreadHidden] = useState(false);
  const isLawyer = a.author?.role === 'lawyer' && a.author.verified;
  const replies = countAll(a.id, childrenOf); // all replies, every level
  const name = a.author?.name ?? 'Deleted user';

  return (
    <article className={`answer ${a.accepted ? 'is-best' : ''}`} id={`answer-${a.id}`}>
      {a.accepted && <div className="best-flag">✓ Best answer, chosen by the person who asked</div>}

      <header className="byline">
        <Avatar name={name} src={a.author?.avatarUrl} />
        <div className="byline-text">
          <span className="byline-name">
            {name}
            {isLawyer && <Badge tone="verified">✓ Verified lawyer</Badge>}
          </span>
          <span className="byline-sub">answered {timeAgo(a.createdAt)}</span>
        </div>
      </header>

      <p className="prose">{a.body}</p>

      <div className="action-bar">
        <LikeButton
          count={a.score}
          liked={actions.myVotes[a.id] === 1}
          onToggle={() => actions.onLike(a)}
          disabled={actions.userId === a.author?.id}
        />
        <button
          type="button"
          className="action-link"
          aria-expanded={replying}
          onClick={() => !onReplyClick() && setReplying((v) => !v)}
        >
          <ReplyIcon /> Reply
        </button>
        <span className="spacer" />
        {canMarkBest && (
          <Button variant={a.accepted ? 'ghost' : 'secondary'} size="sm" onClick={onMarkBest}>
            {a.accepted ? 'Remove best answer' : 'Mark as best answer'}
          </Button>
        )}
      </div>

      {replying && (
        <ReplyForm
          placeholder={`Reply to ${name}`}
          onCancel={() => setReplying(false)}
          onSubmit={async (body) => {
            await actions.onReply(a.id, body);
            setReplying(false);
          }}
        />
      )}

      {replies > 0 && (
        <div className="answer-thread">
          <div className="thread-head">
            <span className="thread-count">
              {replies} {replies === 1 ? 'reply' : 'replies'}
            </span>
            <button
              type="button"
              className="action-link action-sm toggle-link"
              aria-expanded={!threadHidden}
              onClick={() => setThreadHidden((v) => !v)}
            >
              <ChevronIcon open={!threadHidden} />
              {threadHidden ? 'Show replies' : 'Hide replies'}
            </button>
          </div>
          {!threadHidden && <CommentTree parentId={a.id} depth={2} childrenOf={childrenOf} actions={actions} />}
        </div>
      )}
    </article>
  );
}

function AnswerBox({ questionId, onPosted }: { questionId: string; onPosted: () => void }) {
  const { token, ready } = useAuth();
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (ready && !token) {
    return (
      <section className="reply" id="your-answer">
        <h2>Know the answer?</h2>
        <p className="muted" style={{ marginBottom: 16 }}>
          Share what you know. It could help someone in the same situation.
        </p>
        <div className="reply-actions">
          <ButtonLink href={`/login?next=/questions/${questionId}`}>Log in to answer</ButtonLink>
          <span className="muted">
            or <Link href="/register">create a free account</Link>
          </span>
        </div>
      </section>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/questions/${questionId}/answers`, { method: 'POST', body: { body }, token });
      setBody('');
      onPosted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="reply" id="your-answer">
      <h2>Your answer</h2>
      <form onSubmit={submit} className="form">
        <Field label="Answer" htmlFor="answer" count={`${body.length} / 5000`} hint="Be practical: what should they do next? Don't include anyone's personal details.">
          <Textarea id="answer" rows={6} value={body} onChange={(e) => setBody(e.target.value)} required minLength={10} maxLength={5000} />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="reply-actions">
          <Button type="submit" disabled={busy || body.trim().length < 10}>
            {busy ? 'Posting…' : 'Post answer'}
          </Button>
        </div>
      </form>
    </section>
  );
}
