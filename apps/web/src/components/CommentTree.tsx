'use client';

import { FormEvent, useState } from 'react';
import { timeAgo } from '@/lib/format';
import { Answer, BodyBlock } from '@/lib/types';
import { blocksText, bodyPayload, newParagraph } from '@/lib/post-body';
import { BodyEditor } from './BodyEditor';
import { PostBody } from './PostBody';
import { LikeButton } from './LikeButton';
import { Alert, Avatar, Badge, Button } from './ui';

/** Chevron used on the Hide/Show replies buttons (points up when open). */
export function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={open ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  );
}

/** Small speech-bubble icon used on Reply buttons. */
export function ReplyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <path d="M4 5h16v11H9l-5 4z" />
    </svg>
  );
}

/** Must match MAX_DEPTH in the API (answer = 1, reply to it = 2, …). */
export const MAX_DEPTH = 8;

export interface ThreadActions {
  /** id of the logged-in user (to disable voting on your own replies) */
  userId?: string;
  /** answerId → 1 when the user liked it */
  myVotes: Record<string, number>;
  onLike: (a: Answer) => void;
  /** Post a reply; resolves when saved */
  onReply: (parentId: string, blocks: BodyBlock[]) => Promise<void>;
}

/** parentId → replies, sorted most liked first, then oldest first. */
export function buildChildren(answers: Answer[]) {
  const map = new Map<string, Answer[]>();
  for (const a of answers) {
    if (!a.parentId) continue;
    const list = map.get(a.parentId) ?? [];
    list.push(a);
    map.set(a.parentId, list);
  }
  for (const list of map.values()) {
    list.sort((x, y) => y.score - x.score || x.createdAt.localeCompare(y.createdAt));
  }
  return map;
}

/** All replies under one answer, Reddit-style. */
export function CommentTree({
  parentId,
  depth,
  childrenOf,
  actions,
}: {
  parentId: string;
  depth: number;
  childrenOf: Map<string, Answer[]>;
  actions: ThreadActions;
}) {
  const replies = childrenOf.get(parentId) ?? [];
  if (replies.length === 0) return null;
  return (
    <div className="comments">
      {replies.map((r) => (
        <Comment key={r.id} comment={r} depth={depth} childrenOf={childrenOf} actions={actions} />
      ))}
    </div>
  );
}

/** Number of replies under an answer/reply, at every level. */
export function countAll(id: string, childrenOf: Map<string, Answer[]>): number {
  return (childrenOf.get(id) ?? []).reduce((n, c) => n + 1 + countAll(c.id, childrenOf), 0);
}

function Comment({
  comment,
  depth,
  childrenOf,
  actions,
}: {
  comment: Answer;
  depth: number;
  childrenOf: Map<string, Answer[]>;
  actions: ThreadActions;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [replying, setReplying] = useState(false);
  const [repliesHidden, setRepliesHidden] = useState(false);
  const myVote = actions.myVotes[comment.id] ?? 0;
  const own = actions.userId === comment.author?.id;
  const name = comment.author?.name ?? 'Deleted user';
  const hidden = countAll(comment.id, childrenOf);

  if (collapsed) {
    return (
      <div className="comment is-collapsed">
        <button type="button" className="comment-expand" onClick={() => setCollapsed(false)} aria-expanded="false">
          <span aria-hidden>+</span>
          <strong>{name}</strong>
          <span className="muted">
            {timeAgo(comment.createdAt)}
            {hidden > 0 && `, ${hidden} more ${hidden === 1 ? 'reply' : 'replies'}`}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="comment" id={`answer-${comment.id}`}>
      <div className="comment-rail">
        <Avatar name={name} src={comment.author?.avatarUrl} size="sm" />
        <button
          type="button"
          className="thread-line"
          onClick={() => setCollapsed(true)}
          aria-label={`Collapse ${name}'s reply`}
          aria-expanded="true"
        />
      </div>

      <div className="comment-main">
        <div className="comment-head">
          <strong>{name}</strong>
          {comment.author?.role === 'lawyer' && comment.author.verified && <Badge tone="verified">✓ Verified member</Badge>}
          <span className="muted">{timeAgo(comment.createdAt)}</span>
        </div>

        <PostBody body={comment.body} blocks={comment.bodyBlocks} />

        <div className="comment-actions">
          <LikeButton
            small
            count={comment.score}
            liked={myVote === 1}
            onToggle={() => actions.onLike(comment)}
            disabled={own}
          />
          {depth < MAX_DEPTH && (
            <button type="button" className="action-link action-sm" onClick={() => setReplying((v) => !v)} aria-expanded={replying}>
              <ReplyIcon /> Reply
            </button>
          )}
          {hidden > 0 && (
            <button
              type="button"
              className="action-link action-sm toggle-link"
              aria-expanded={!repliesHidden}
              onClick={() => setRepliesHidden((v) => !v)}
            >
              <ChevronIcon open={!repliesHidden} />
              {repliesHidden ? `Show ${hidden} ${hidden === 1 ? 'reply' : 'replies'}` : 'Hide replies'}
            </button>
          )}
        </div>

        {replying && (
          <ReplyForm
            placeholder={`Reply to ${name}`}
            onCancel={() => setReplying(false)}
            onSubmit={async (body) => {
              await actions.onReply(comment.id, body);
              setReplying(false);
            }}
          />
        )}

        {!repliesHidden && <CommentTree parentId={comment.id} depth={depth + 1} childrenOf={childrenOf} actions={actions} />}
      </div>
    </div>
  );
}

/** Small inline reply box used under answers and replies. */
export function ReplyForm({
  placeholder,
  onSubmit,
  onCancel,
}: {
  placeholder: string;
  onSubmit: (blocks: BodyBlock[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [blocks, setBlocks] = useState<BodyBlock[]>([newParagraph()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      bodyPayload(blocks, 2);
      await onSubmit(blocks);
      setBlocks([newParagraph()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="reply-inline" onSubmit={submit}>
      <BodyEditor value={blocks} onChange={setBlocks} label={placeholder} placeholder={placeholder} disabled={busy} />
      {error && <Alert>{error}</Alert>}
      <div className="reply-inline-actions">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={busy || blocksText(blocks).trim().length < 2 || blocksText(blocks).length > 50000}>
          {busy ? 'Posting…' : 'Reply'}
        </Button>
      </div>
    </form>
  );
}
