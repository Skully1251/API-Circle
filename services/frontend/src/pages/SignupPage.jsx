import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignupPage() {
  const { register } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState('consumer');
  const [error, setError] = useState('');
  const [successData, setSuccessData] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (password.length < 8 || password.length > 128) {
      setError('Password must be between 8 and 128 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await register({
        email: trimmedEmail,
        password,
        role,
      });
      setSuccessData(result);
    } catch (err) {
      setError(err.message || 'Unable to create account. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-section">
      <div className="auth-card">
        <div className="auth-header">
          <h1 className="auth-title">Create your account</h1>
          <p className="auth-subtitle">
            Join API Circle as an API Consumer or Provider.
          </p>
        </div>

        {successData ? (
          <div className="form-stack">
            {/* <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Account created!</strong>
                <p style={{ marginTop: 4 }}>
                  Registered <strong>{successData.user?.email}</strong> as{' '}
                  <strong>{successData.user?.roles?.[0] || role}</strong>.
                </p>
              </div>
            </div> */}

            <Link to="/login" className="btn btn-primary btn-lg btn-full">
              <span>Continue to Sign in</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        ) : (
          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="alert alert-error" role="alert">
                <AlertCircle
                  size={18}
                  style={{ flexShrink: 0, marginTop: 2 }}
                />
                <span>{error}</span>
              </div>
            )}

            <div className="form-group">
              <span className="form-label">Account type</span>
              <div className="role-selector" role="radiogroup" aria-label="Account role">
                <button
                  type="button"
                  className={`role-option ${role === 'consumer' ? 'active' : ''}`}
                  onClick={() => setRole('consumer')}
                >
                  <span className="role-option-title">API Consumer</span>
                  <span className="role-option-desc">
                    Subscribe &amp; generate keys
                  </span>
                </button>
                <button
                  type="button"
                  className={`role-option ${role === 'provider' ? 'active' : ''}`}
                  onClick={() => setRole('provider')}
                >
                  <span className="role-option-title">API Provider</span>
                  <span className="role-option-desc">
                    Publish &amp; monetize APIs
                  </span>
                </button>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="signup-email" className="form-label">
                Email address
              </label>
              <input
                id="signup-email"
                type="email"
                className="form-input"
                placeholder="you@company.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="signup-password" className="form-label">
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                className="form-input"
                placeholder="Minimum 8 characters"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="signup-confirm-password" className="form-label">
                Confirm password
              </label>
              <input
                id="signup-confirm-password"
                type="password"
                className="form-input"
                placeholder="Re-enter your password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-full"
              disabled={isSubmitting}
            >
              <UserPlus size={17} />
              <span>{isSubmitting ? 'Creating account...' : 'Create account'}</span>
              {!isSubmitting && <ArrowRight size={16} />}
            </button>
          </form>
        )}

        <p className="auth-footer">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </section>
  );
}
