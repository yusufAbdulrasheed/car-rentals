import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import Icon, { type IconName } from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { Avatar, ToastContext } from './ui';
import './admin.css';
import './admin-drivers.css';
import './admin-features.css';

type Item = { to: string; label: string; icon: IconName; end?: boolean };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Menu',
    items: [
      { to: '/admin', label: 'Dashboard', icon: 'grid', end: true },
      { to: '/admin/bookings', label: 'Bookings', icon: 'list' },
      { to: '/admin/calendar', label: 'Calendar', icon: 'calendar' },
      { to: '/admin/payments', label: 'Payments', icon: 'wallet' },
      { to: '/admin/cars', label: 'Cars', icon: 'car' },
      { to: '/admin/maintenance', label: 'Maintenance', icon: 'wrench' },
    ],
  },
  {
    title: 'People',
    items: [
      { to: '/admin/drivers', label: 'Drivers', icon: 'wheel' },
      { to: '/admin/live', label: 'Live map', icon: 'pin' },
      { to: '/admin/customers', label: 'Customers', icon: 'users' },
    ],
  },
  {
    title: 'Grow',
    items: [
      { to: '/admin/promos', label: 'Promo codes', icon: 'tag' },
      { to: '/admin/reviews', label: 'Reviews', icon: 'star' },
      { to: '/admin/messages', label: 'Messages', icon: 'mail' },
    ],
  },
];

const TITLES: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/bookings': 'Bookings',
  '/admin/payments': 'Payments',
  '/admin/cars': 'Cars',
  '/admin/maintenance': 'Maintenance',
  '/admin/drivers': 'Drivers',
  '/admin/live': 'Live map',
  '/admin/customers': 'Customers',
  '/admin/calendar': 'Calendar',
  '/admin/promos': 'Promo codes',
  '/admin/reviews': 'Reviews',
  '/admin/messages': 'Messages',
};

const longDate = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [pending, setPending] = useState(0);
  const timer = useRef<number>(0);

  const show = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  // pending bookings drive the bell badge; refresh when the page changes
  useEffect(() => {
    api
      .allBookings()
      .then((r) => setPending(r.items.filter((b) => b.status === 'pending' || (b.extensionRequest && (b.status === 'confirmed' || b.status === 'active'))).length))
      .catch(() => {});
  }, [pathname]);

  useEffect(() => setNavOpen(false), [pathname]);
  useEffect(() => {
    document.title = `${TITLES[pathname] ?? 'Admin'} · DriveEasy admin`;
  }, [pathname]);

  return (
    <ToastContext.Provider value={show}>
      <div className="adm">
        <div className="a-shell">
          <aside className={`a-side${navOpen ? ' open' : ''}`} aria-label="Admin navigation">
            <Link to="/admin" className="a-logo">
              <span className="a-logo-mark">D</span>
              DriveEasy
            </Link>

            {GROUPS.map((g) => (
              <div key={g.title}>
                <p className="a-eyebrow">{g.title}</p>
                <nav>
                  {g.items.map((m) => (
                    <NavLink key={m.to} to={m.to} end={m.end} className="a-nav">
                      <Icon name={m.icon} size={18} />
                      {m.label}
                    </NavLink>
                  ))}
                </nav>
              </div>
            ))}

            <p className="a-eyebrow">Tools</p>
            <nav>
              <Link to="/" className="a-nav">
                <Icon name="globe" size={18} />
                View website
              </Link>
              <button
                type="button"
                className="a-nav"
                onClick={() => {
                  logout();
                  navigate('/');
                }}
              >
                <Icon name="logout" size={18} />
                Log out
              </button>
            </nav>

            <div className="a-promo">
              <strong>New car in the yard?</strong>
              <p>Upload photos and list it on the site in a couple of minutes.</p>
              <Link to="/admin/cars?new=1" className="a-btn a-btn-light">
                <Icon name="plus" size={16} /> Add a car
              </Link>
            </div>
          </aside>
          {navOpen && <button type="button" className="a-scrim" aria-label="Close menu" onClick={() => setNavOpen(false)} />}

          <div className="a-main">
            <header className="a-top">
              <button type="button" className="a-icon-btn a-burger" aria-label="Open menu" onClick={() => setNavOpen(true)}>
                <Icon name="menu" size={20} />
              </button>
              <div className="a-top-title">
                <h1>{TITLES[pathname] ?? 'Admin'}</h1>
                <p>{longDate()}</p>
              </div>
              <div className="a-top-right">
                <Link to="/admin/bookings?status=pending" className="a-icon-btn a-bell" aria-label={`${pending} bookings need your attention`}>
                  <Icon name="bell" size={18} />
                  {pending > 0 && <b>{pending > 9 ? '9+' : pending}</b>}
                </Link>
                <div className="a-me">
                  <Avatar name={user?.name ?? 'Admin'} size={40} />
                  <span>
                    <strong>{user?.name}</strong>
                    <small>Admin</small>
                  </span>
                </div>
              </div>
            </header>
            <div className="a-body">
              <Outlet />
            </div>
          </div>
        </div>
        <div className={`a-toast${toast ? ' show' : ''}`} role="status" aria-live="polite">
          {toast}
        </div>
      </div>
    </ToastContext.Provider>
  );
}
