import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// These pages draw their own full-width sections; everything else gets standard page padding.
const FULL_BLEED = ['/', '/login', '/register'];
// Keep in sync with the nav breakpoint in styles.css
const NAV_COLLAPSE_QUERY = '(max-width: 1100px)';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1));
      if (el) {
        el.scrollIntoView({ block: 'start' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  // Close the menu after any navigation (including #section links on the same page).
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname, hash]);

  // Close with Escape, and whenever the screen grows past the collapse point.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    const mq = window.matchMedia(NAV_COLLAPSE_QUERY);
    const onChange = () => !mq.matches && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onChange);
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onChange);
    };
  }, [menuOpen]);

  return (
    <>
      <header className="nav">
        <div className="nav-inner">
          <Link to="/" className="logo">
            Drive<span>Easy</span>
          </Link>

          <nav id="site-nav" aria-label="Main" className={menuOpen ? 'open' : ''}>
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/cars">Cars</NavLink>
            <Link to="/#how">How it works</Link>
            <Link to="/#packages">Packages</Link>
            {user && user.role !== 'driver' && <NavLink to="/bookings">My bookings</NavLink>}
            {user?.role === 'driver' && <NavLink to="/driver">My trips</NavLink>}
            {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
            {!user && (
              <Link to="/register" className="panel-only">
                Create account
              </Link>
            )}
          </nav>

          <div className="nav-user">
            {user ? (
              <>
                <span className="nav-name hide-sm">{user.name}</span>
                <button
                  className="btn btn-sm btn-outline"
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link to="/register" className="nav-link hide-sm">
                  Create account
                </Link>
                <Link to="/login" className="btn btn-sm">
                  Sign in
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            className="nav-toggle"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="site-nav"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <i />
            <i />
          </button>
        </div>
      </header>

      <main className={FULL_BLEED.includes(pathname) ? '' : 'page'}>
        <Outlet />
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div>
            <Link to="/" className="logo">
              Drive<span>Easy</span>
            </Link>
            <p className="small">Car rental by the day, week or month. Pick your dates, choose a car and book online.</p>
          </div>
          <nav aria-label="Site">
            <h4>Quick links</h4>
            <Link to="/">Home</Link>
            <Link to="/cars">Cars</Link>
            <Link to="/#how">How it works</Link>
            <Link to="/#packages">Packages</Link>
          </nav>
          <nav aria-label="Account">
            <h4>Account</h4>
            {user ? (
              <Link to={user.role === 'driver' ? '/driver' : '/bookings'}>{user.role === 'driver' ? 'My trips' : 'My bookings'}</Link>
            ) : (
              <>
                <Link to="/login">Sign in</Link>
                <Link to="/register">Create account</Link>
              </>
            )}
          </nav>
        </div>
        <div className="footer-bottom">© {new Date().getFullYear()} DriveEasy Car Rentals. All rights reserved.</div>
      </footer>
    </>
  );
}
