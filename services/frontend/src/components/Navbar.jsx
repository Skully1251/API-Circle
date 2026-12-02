import { Link } from 'react-router-dom';
import { Layers, LogOut, Plus, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const canCreateApi =
    isAuthenticated &&
    (user?.roles?.includes('provider') || user?.roles?.includes('admin'));

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        {/* Leftmost: App Logo + API Circle */}
        <Link to="/" className="brand">
          <span className="brand-mark">
            <Layers size={18} />
          </span>
          <span>API Circle</span>
        </Link>

        {/* Center: About Us, How to Use, Explore, and Create API (providers/admins only) */}
        <nav className="nav-links" aria-label="Primary">
          <a href="/#about" className="nav-link">
            About Us
          </a>
          <a href="/#how-to-use" className="nav-link">
            How to Use
          </a>
          <Link to="/catalog" className="nav-link">
            Explore
          </Link>
          {canCreateApi && (
            <Link to="/create-api" className="btn-create-nav">
              <Plus size={15} />
              <span>Create API</span>
            </Link>
          )}
        </nav>

        {/* Rightmost: User icon + Logout (or Login/Signup when signed out) */}
        <div className="nav-actions">
          {isAuthenticated ? (
            <>
              <Link
                to="/dashboard"
                className="user-icon-btn"
                title={user.email}
                aria-label="User Dashboard"
              >
                <User size={16} />
                {/* {user.roles?.[0] && (
                  <span className="role-badge">{user.roles[0]}</span>
                )} */}
                {/* d */}
              </Link>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={logout}
                aria-label="Logout"
              >
                <LogOut size={16} />
                <span>Logout</span>
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="user-icon-btn"
                title="Sign in"
                aria-label="Sign in"
              >
                <User size={16} />
                <span>Log in</span>
              </Link>
              <Link to="/signup" className="btn btn-secondary">
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
