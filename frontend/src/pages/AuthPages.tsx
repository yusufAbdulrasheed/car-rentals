import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../context/AuthContext';
import type { User } from '../types';
import { AUTH_IMAGE } from '../images';

function useAuthForm(action: () => Promise<unknown>) {
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const u = (await action()) as User | undefined;
      // with no page to go back to, send staff to their own workspace
      const home = u?.role === 'admin' ? '/admin' : u?.role === 'driver' ? '/driver' : '/';
      navigate(from === '/' ? home : from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };
  return { error, busy, submit };
}

function AuthShell({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-photo" style={{ backgroundImage: `url(${AUTH_IMAGE})` }} role="img" aria-label="Car" />
      <div className="auth-form">
        <div className="auth-inner">
          <h1>{title}</h1>
          {children}
          <p className="muted auth-foot">{footer}</p>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { error, busy, submit } = useAuthForm(() => login(email, password));

  return (
    <AuthShell
      title="Sign in"
      footer={
        <>
          No account? <Link to="/register">Create one</Link>
        </>
      }
    >
      <form onSubmit={submit} className="form">
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" autoFocus />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        </label>
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-block" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const { error, busy, submit } = useAuthForm(() => register(name, email, password, phone.trim()));

  return (
    <AuthShell
      title="Create an account"
      footer={
        <>
          Already registered? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <form onSubmit={submit} className="form">
        <label>
          Full name
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} autoComplete="name" autoFocus />
        </label>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          Phone number <span className="muted">(optional)</span>
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="0803 000 0000" />
          <small className="muted">We text booking updates to this number.</small>
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" />
          <small className="muted">At least 8 characters, including a letter and a number.</small>
        </label>
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-block" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}
