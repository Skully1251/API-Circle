import { Link } from 'react-router-dom';
import { Layers, LogOut, Plus, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand">
          <span className="brand-mark">
            <Layers size={18} />
          </span>
          <span>API Circle</span>
        </Link>

        <nav className="nav-links" aria-label="Primary">
          <a href="/#features" className="nav-link">
            Platform
          </a>
          <a href="/#architecture" className="nav-link">
            Architecture
          </a>
          <Link to="/catalog" className="nav-link">
            Explore Categories
          </Link>
          {isAuthenticated && (
            <Link to="/dashboard" className="nav-link">
              Dashboard
            </Link>
          )}
        </nav>

        <div className="nav-actions">
          <Link to="/create-api" className="btn btn-secondary">
            <Plus size={15} />
            <span>Create API</span>
          </Link>

          {isAuthenticated ? (
            <>
              <Link to="/dashboard" className="user-pill">
                <User size={15} />
                <span>{user.email}</span>
                {user.roles?.[0] && (
                  <span className="role-badge">{user.roles[0]}</span>
                )}
              </Link>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={logout}
              >
                <LogOut size={15} />
                <span>Logout</span>
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost">
                Log in
              </Link>
              <Link to="/signup" className="btn btn-primary">
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
