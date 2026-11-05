import { FormEvent, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Admin, useAuth } from '../lib/auth';
import { Alert, Button, Field, Input, Notice } from '../components/ui';

/** Admin login: email → 6-digit code by email. Only admin accounts receive a code. */
export function Login() {
  const { login, notice } = useAuth();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  // resend countdown
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode(e?: FormEvent) {
    e?.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await api<{ resendInSeconds: number }>('/admin/auth/otp/request', { method: 'POST', body: { email } });
      setStep('code');
      setCode('');
      setWait(r.resendInSeconds ?? 60);
      setTimeout(() => codeRef.current?.focus(), 0);
    } catch (err) {
      const retry = err instanceof ApiError ? Number(err.data.retryAfter) : 0;
      if (retry > 0) setWait(retry);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await api<{ token: string; admin: Admin }>('/admin/auth/otp/verify', { method: 'POST', body: { email, code } });
      login(r.token, r.admin);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="ap-login">
      <div className="ap-login-card">
        <div className="ap-brand">
          LegalForum <em>Admin</em>
        </div>

        {step === 'email' ? (
          <form onSubmit={sendCode} className="stack-form">
            <div>
              <h1>Log in</h1>
              <p className="muted">Enter your admin email. We'll email you a 6-digit code.</p>
            </div>
            {notice && <Notice>{notice}</Notice>}
            {error && <Alert>{error}</Alert>}
            <Field label="Email" htmlFor="email">
              <Input id="email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" block disabled={busy || !email.includes('@')}>
              {busy ? 'Sending…' : 'Send code'}
            </Button>
          </form>
        ) : (
          <form onSubmit={verify} className="stack-form">
            <div>
              <h1>Check your email</h1>
              <p className="muted">
                If <strong>{email}</strong> is an admin account, a code is on its way. It expires in 5 minutes.
              </p>
            </div>
            {error && <Alert>{error}</Alert>}
            <Field label="6-digit code" htmlFor="code">
              <Input
                id="code"
                ref={codeRef}
                className="ap-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </Field>
            <Button type="submit" block disabled={busy || code.length !== 6}>
              {busy ? 'Checking…' : 'Log in'}
            </Button>
            <div className="ap-login-links">
              <button type="button" className="link-btn" disabled={wait > 0 || busy} onClick={() => sendCode()}>
                {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setStep('email');
                  setError('');
                }}
              >
                Use another email
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
