'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AvatarEditor } from '@/components/AvatarEditor';
import { Alert, Badge, Button, ButtonLink, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Profile, QuestionSummary } from '@/lib/types';
import { questionPath } from '@/lib/urls';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export default function ProfilePage() {
  const { token, ready, refreshUser } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setProfile(await api<Profile>('/users/me', { token }));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  if (ready && !token) {
    return (
      <div className="auth">
        <div className="auth-panel">
          <h1>Your profile</h1>
          <p className="auth-lead">Log in to see and edit your profile.</p>
          <div style={{ marginTop: 24 }}>
            <ButtonLink href="/login?next=/profile">Log in</ButtonLink>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) return <Alert>{loadError}</Alert>;
  if (!profile) return <p className="muted">Loading your profile…</p>;

  const onSaved = async (p: Profile) => {
    setProfile(p);
    await refreshUser(); // update the name in the header
  };

  return (
    <div className="profile">
      <header className="profile-head">
        <AvatarEditor
          profile={profile}
          token={token!}
          onChanged={async (p) => {
            setProfile(p);
            await refreshUser(); // update the photo in the header
          }}
        />
        <div>
          <h1>{profile.name}</h1>
          <div className="profile-meta">
            {profile.verified && <Badge tone="verified">✓ Verified member</Badge>}
            <span>{profile.email}</span>
            <span>Member since {formatDate(profile.createdAt)}</span>
          </div>
        </div>
      </header>

      <div className="profile-grid">
        <DetailsSection profile={profile} token={token!} onSaved={onSaved} />
      </div>
      <QuestionsSection key={`${profile.id}:${token}`} userId={profile.id} token={token!} />
    </div>
  );
}

function QuestionsSection({ userId, token }: { userId: string; token: string }) {
  const [questions, setQuestions] = useState<QuestionSummary[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api<QuestionSummary[]>(`/users/${encodeURIComponent(userId)}/questions?page=${page}`, { token })
      .then((items) => { if (active) setQuestions(items); })
      .catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, token, page, attempt]);

  function changePage(next: number) {
    setLoading(true);
    setPage(next);
  }

  return (
    <section className="form-panel profile-questions" aria-labelledby="questions-title" aria-busy={loading}>
      <div className="profile-questions-head">
        <div>
          <h2 id="questions-title" className="section-title">Your questions</h2>
          <p className="muted">Follow your questions and open them to read the latest answers.</p>
        </div>
        <ButtonLink href="/ask" size="sm">Ask a question</ButtonLink>
      </div>
      {loading ? <p className="profile-questions-message muted" role="status">Loading your questions…</p> : error ? (
        <div className="profile-questions-message">
          <Alert>{error}</Alert>
          <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
        </div>
      ) : questions.length === 0 ? (
        <div className="profile-questions-message">
          <h3>{page === 1 ? 'No questions yet' : 'No more questions'}</h3>
          <p className="muted">{page === 1 ? 'Ask your first question to get help from developers and the community.' : 'Go back to see your earlier questions.'}</p>
        </div>
      ) : (
        <ul className="profile-question-list">
          {questions.map((q) => (
            <li key={q.id}>
              <Link href={questionPath(q)} className="profile-question-link">
                <div className="profile-question-meta">
                  <Badge tone={q.hasAcceptedAnswer ? 'best' : q.answerCount ? 'verified' : 'pending'}>
                    {q.hasAcceptedAnswer ? 'Solved' : q.answerCount ? 'Answered' : 'Awaiting answers'}
                  </Badge>
                  {q.category && <span>{q.category.name}</span>}
                  <time dateTime={q.createdAt}>{formatDate(q.createdAt)}</time>
                  {q.anonymous && <span>Posted anonymously</span>}
                </div>
                <h3>{q.title}</h3>
                <p className="profile-question-excerpt">{q.excerpt}</p>
                <div className="profile-question-meta">
                  <span>{q.answerCount} {q.answerCount === 1 ? 'answer' : 'answers'}</span>
                  <span>{q.score} {q.score === 1 ? 'like' : 'likes'}</span>
                  {q.hasLawyerAnswer && <span>Verified answer</span>}
                  <span className="profile-question-open">View question <span aria-hidden>→</span></span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || (!error && questions.length === 20)) && (
        <nav className="profile-questions-pagination" aria-label="Your questions pagination">
          <Button variant="secondary" size="sm" disabled={loading || page === 1} onClick={() => changePage(page - 1)}>Previous</Button>
          <span aria-live="polite">Page {page}</span>
          <Button variant="secondary" size="sm" disabled={loading || !!error || questions.length < 20 || page >= 1000} onClick={() => changePage(page + 1)}>Next</Button>
        </nav>
      )}
    </section>
  );
}

// ---------------- your details ----------------

function DetailsSection({ profile, token, onSaved }: { profile: Profile; token: string; onSaved: (p: Profile) => Promise<void> }) {
  const [form, setForm] = useState({ name: profile.name, phone: profile.phone ?? '', city: profile.city ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const changed = form.name !== profile.name || form.phone !== (profile.phone ?? '') || form.city !== (profile.city ?? '');

  // Keep the form in sync when the profile changes elsewhere.
  useEffect(() => {
    setForm({ name: profile.name, phone: profile.phone ?? '', city: profile.city ?? '' });
  }, [profile.name, profile.phone, profile.city]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await onSaved(await api<Profile>('/users/me', { method: 'PATCH', body: form, token }));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="form-panel" aria-labelledby="details-title">
      <h2 id="details-title" className="section-title">
        Your details
      </h2>
      <form className="form" onSubmit={save}>
        <Field label="Name" htmlFor="p-name" hint="Shown on your questions and answers (unless you post anonymously).">
          <Input id="p-name" value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setSaved(false); }} required minLength={2} maxLength={60} autoComplete="name" />
        </Field>
        <Field label="Email" htmlFor="p-email" hint={profile.signInWithGoogle ? 'You sign in with this Google account.' : 'You sign in with codes sent to this email.'}>
          <Input id="p-email" value={profile.email} readOnly disabled />
        </Field>
        <div className="grid-2">
          <Field label="Phone" htmlFor="p-phone" hint="Never shown publicly.">
            <Input id="p-phone" type="tel" value={form.phone} onChange={(e) => { setForm({ ...form, phone: e.target.value }); setSaved(false); }} placeholder="+971 50 123 4567" autoComplete="tel" />
          </Field>
          <Field label="City" htmlFor="p-city">
            <Input id="p-city" value={form.city} onChange={(e) => { setForm({ ...form, city: e.target.value }); setSaved(false); }} placeholder="Dubai" maxLength={60} autoComplete="address-level2" />
          </Field>
        </div>
        {error && <Alert>{error}</Alert>}
        <div className="form-actions">
          <Button type="submit" disabled={busy || !changed}>
            {busy ? 'Saving…' : 'Save changes'}
          </Button>
          {saved && <span className="saved" role="status">✓ Changes saved</span>}
        </div>
      </form>
    </section>
  );
}
