import { FormEvent, useCallback, useEffect, useState } from 'react';
import { usePanel } from '../components/Layout';
import { Alert, Avatar, Badge, Button, Field, Input, Loading, Notice, PageHead } from '../components/ui';
import { api } from '../lib/api';
import { Admin, useAuth } from '../lib/auth';
import { day, timeAgo } from '../lib/format';

/** Who can open this panel. Add by email (they log in with an emailed code), remove admin rights. */
export function AdminsPage() {
  const { token, refresh } = usePanel();
  const { admin: me } = useAuth();
  const [admins, setAdmins] = useState<Admin[] | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    api<Admin[]>('/admin/admins', { token })
      .then(setAdmins)
      .catch((e) => setError((e as Error).message));
  }, [token]);

  useEffect(load, [load]);

  async function add(e: FormEvent) {
    e.preventDefault();
    setError('');
    setDone('');
    setBusy('add');
    try {
      const a = await api<Admin>('/admin/admins', { method: 'POST', body: { email, name }, token });
      setAdmins((l) => [...(l ?? []), a]);
      setDone(`${a.name} is now an admin. They can log in here with ${a.email} — a code will be emailed to them.`);
      setEmail('');
      setName('');
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function remove(a: Admin) {
    if (!window.confirm(`Remove admin rights from ${a.name} (${a.email})? Their account stays as a normal member.`)) return;
    setError('');
    setDone('');
    setBusy(a.id);
    try {
      await api(`/admin/admins/${a.id}`, { method: 'DELETE', token });
      setAdmins((l) => l?.filter((x) => x.id !== a.id) ?? null);
      setDone(`${a.name} is no longer an admin.`);
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  const last = (admins?.length ?? 0) <= 1;

  return (
    <>
      <PageHead title="Admin users" lead="People who can open this panel. Each one logs in with a code sent to their email." />
      {error && <Alert>{error}</Alert>}
      {done && <Notice>{done}</Notice>}

      <div className="ap-split">
        <section>
          {!admins ? (
            <Loading />
          ) : (
            <ul className="ap-admins">
              {admins.map((a) => (
                <li key={a.id}>
                  <Avatar name={a.name} src={a.avatarUrl} />
                  <div className="ap-admins-text">
                    <strong>
                      {a.name} {a.id === me?.id && <Badge tone="verified">You</Badge>}
                    </strong>
                    <span className="muted">{a.email}</span>
                    <span className="muted ap-small">
                      Admin since {day(a.createdAt)} · last login {timeAgo(a.lastLoginAt)}
                    </span>
                  </div>
                  {a.id !== me?.id && (
                    <Button variant="ghost" size="sm" disabled={busy === a.id || last} onClick={() => remove(a)}>
                      {busy === a.id ? 'Removing…' : 'Remove'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ap-card">
          <h2 className="ap-h2">Add an admin</h2>
          <form className="stack-form" onSubmit={add}>
            <Field label="Email" htmlFor="new-email" hint="A new account is made, or an existing member account becomes an admin.">
              <Input id="new-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Name" htmlFor="new-name">
              <Input id="new-name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Button type="submit" disabled={busy === 'add' || !email.includes('@') || name.trim().length < 2}>
              {busy === 'add' ? 'Adding…' : 'Add admin'}
            </Button>
          </form>
        </section>
      </div>
    </>
  );
}
