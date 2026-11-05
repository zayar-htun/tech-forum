'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { GoogleButton } from './GoogleButton';
import { Alert, Button, Field, Input } from './ui';

type Mode = 'login' | 'register';

/**
 * Sign up / log in. Two ways, same for every user:
 *   1. Google button
 *   2. Email → 6-digit code → verify
 */
export function AuthForm({ mode }: { mode: Mode }) {
  const { requestOtp, verifyOtp, googleSignIn } = useAuth();
  const router = useRouter();
  const nextParam = useSearchParams().get('next') ?? '/';
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';
  const isSignup = mode === 'register';

  const [step, setStep] = useState<'details' | 'code'>('details');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  // countdown for "Send a new code"
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn(resendIn - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  function showError(err: unknown) {
    if (err instanceof ApiError && typeof err.data.retryAfter === 'number') setResendIn(err.data.retryAfter);
    setError((err as Error).message);
  }

  async function sendCode(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await requestOtp(email);
      setStep('code');
      setCode('');
      setResendIn(res.resendInSeconds);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  async function checkCode(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await verifyOtp({ email, code, mode: isSignup ? 'signup' : 'login', ...(isSignup && { name }) });
      router.push(next);
    } catch (err) {
      showError(err);
      setBusy(false);
    }
  }

  async function onGoogle(credential: string) {
    setBusy(true);
    setError('');
    try {
      await googleSignIn(credential);
      router.push(next);
    } catch (err) {
      showError(err);
      setBusy(false);
    }
  }

  // ---------- step 2: enter the code ----------
  if (step === 'code') {
    return (
      <div className="auth">
        <div className="auth-panel">
          <h1>Check your email</h1>
          <p className="auth-lead">
            Enter the 6-digit code we sent to <strong>{email}</strong>.
          </p>
          <form onSubmit={checkCode} className="form" style={{ marginTop: 24 }}>
            <Field label="Code" htmlFor="code" hint="The code works for 5 minutes. Check your spam folder if you can't find it.">
              <Input
                id="code"
                className="code-input"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                pattern="\d{6}"
              />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" block disabled={busy || code.length !== 6}>
              {busy ? 'Checking…' : isSignup ? 'Create account' : 'Log in'}
            </Button>
          </form>
          <p className="auth-foot">
            {resendIn > 0 ? (
              <span>You can send a new code in {resendIn}s</span>
            ) : (
              <button type="button" className="link-btn" onClick={() => sendCode()} disabled={busy}>
                Send a new code
              </button>
            )}
            {'  '}or{' '}
            <button type="button" className="link-btn" onClick={() => { setStep('details'); setError(''); }}>
              use a different email
            </button>
          </p>
          {process.env.NODE_ENV === 'development' && (
            <p className="dev-hint">Development: until Amazon SES is set up, the code is printed in the API terminal.</p>
          )}
        </div>
      </div>
    );
  }

  // ---------- step 1: Google or email ----------
  return (
    <div className="auth">
      <div className="auth-panel">
        <h1>{isSignup ? 'Create your Ads account' : 'Log in to Ads Manager'}</h1>
        <p className="auth-lead">
          {isSignup
            ? 'Use your work email. Next you’ll tell us about your company.'
            : 'Already have a LegalForum account? Use the same email or Google account.'}
        </p>

        <div className="auth-methods">
          <GoogleButton text={isSignup ? 'signup_with' : 'signin_with'} onCredential={onGoogle} />
        </div>

        <div className="divider">or use your email</div>

        <form onSubmit={sendCode} className="form">
          {isSignup && (
            <Field label="Your full name" htmlFor="name">
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} autoComplete="name" />
            </Field>
          )}
          <Field label="Work email" htmlFor="email">
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="you@company.ae" />
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" block disabled={busy || (resendIn > 0 && !!error)}>
            {busy ? 'Sending…' : resendIn > 0 && error ? `Try again in ${resendIn}s` : 'Email me a code'}
          </Button>
        </form>

        <p className="auth-foot">
          {isSignup ? (
            <>
              Already have an account? <Link href={`/login${next !== '/' ? `?next=${next}` : ''}`}>Log in</Link>
            </>
          ) : (
            <>
              New here? <Link href={`/register${next !== '/' ? `?next=${next}` : ''}`}>Create an account</Link>
            </>
          )}
        </p>
      </div>
      {isSignup && (
        <p className="auth-legal">
          By creating an account you agree to the <Link href="#">Terms</Link> and <Link href="#">Privacy Policy</Link>.
        </p>
      )}
    </div>
  );
}
