import { FormEvent, useCallback, useEffect, useState } from 'react';
import { usePanel } from '../components/Layout';
import { Alert, Avatar, Badge, Button, EmptyState, Input, Loading, Notice, PageHead, Select } from '../components/ui';
import { api } from '../lib/api';
import { day, timeAgo } from '../lib/format';
import { Member, Page } from '../lib/types';

const ROLE: Record<Member['role'], string> = { user: 'Member', lawyer: 'Lawyer', advertiser: 'Advertiser', admin: 'Admin', moderator: 'Moderator' };
const STATUS_TONE = { active: 'ok', suspended: 'pending', banned: 'danger' } as const;

/** Everyone with an account: search, filter, suspend / ban / re-activate. */
export function MembersPage() {
  const { token } = usePanel();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Member> | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    const p = new URLSearchParams({ page: String(page) });
    if (search) p.set('q', search);
    if (role) p.set('role', role);
    if (status) p.set('status', status);
    api<Page<Member>>(`/admin/users?${p}`, { token })
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, [token, page, search, role, status]);

  useEffect(load, [load]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(q.trim());
  };

  async function setMemberStatus(m: Member, next: Member['status']) {
    const verb = next === 'active' ? 're-activate' : next === 'suspended' ? 'suspend' : 'ban';
    const warn = next === 'active' ? '' : ' They will be logged out and can\'t log in until re-activated.';
    if (!window.confirm(`${verb[0]!.toUpperCase()}${verb.slice(1)} ${m.name} (${m.email})?${warn}`)) return;
    setError('');
    setDone('');
    setBusy(m.id);
    try {
      await api(`/admin/users/${m.id}/status`, { method: 'PATCH', body: { status: next }, token });
      setData((d) => d && { ...d, items: d.items.map((x) => (x.id === m.id ? { ...x, status: next } : x)) });
      setDone(`${m.name} is now ${next === 'active' ? 'active' : next}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <PageHead title="Members" lead="Everyone with an account. Suspend or ban someone who breaks the rules." />

      <form className="ap-filters" onSubmit={submit} role="search">
        <Input type="search" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search name or email" />
        <Select
          value={role}
          aria-label="Role"
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All roles</option>
          <option value="user">Members</option>
          <option value="lawyer">Lawyers</option>
          <option value="advertiser">Advertisers</option>
          <option value="admin">Admins</option>
        </Select>
        <Select
          value={status}
          aria-label="Status"
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="banned">Banned</option>
        </Select>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {error && <Alert>{error}</Alert>}
      {done && <Notice>{done}</Notice>}

      {!data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <div className="qlist">
          <EmptyState title="No one found" />
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="admin-table ap-members">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th className="num">Questions</th>
                  <th className="num">Answers</th>
                  <th>Joined</th>
                  <th>Last login</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div className="ap-person">
                        <Avatar name={m.name} src={m.avatarUrl} size="sm" />
                        <div>
                          <strong>{m.name}</strong>
                          <span className="muted">{m.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      {ROLE[m.role]}
                      {m.role === 'lawyer' && m.lawyerStatus && (
                        <span className="muted"> · {m.lawyerStatus === 'approved' ? 'verified' : m.lawyerStatus}</span>
                      )}
                    </td>
                    <td className="num">{m.questions}</td>
                    <td className="num">{m.answers}</td>
                    <td>{day(m.createdAt)}</td>
                    <td>{timeAgo(m.lastLoginAt)}</td>
                    <td>
                      <Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge>
                    </td>
                    <td className="row-actions">
                      {m.role === 'admin' ? (
                        <span className="muted">—</span>
                      ) : m.status === 'active' ? (
                        <>
                          <button type="button" className="link-btn" disabled={busy === m.id} onClick={() => setMemberStatus(m, 'suspended')}>
                            Suspend
                          </button>
                          <button type="button" className="link-btn danger" disabled={busy === m.id} onClick={() => setMemberStatus(m, 'banned')}>
                            Ban
                          </button>
                        </>
                      ) : (
                        <button type="button" className="link-btn" disabled={busy === m.id} onClick={() => setMemberStatus(m, 'active')}>
                          Re-activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ap-pager">
            <span className="muted">
              {data.total.toLocaleString('en-US')} {data.total === 1 ? 'person' : 'people'} · page {data.page} of {pages}
            </span>
            <div>
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                ← Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next →
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
