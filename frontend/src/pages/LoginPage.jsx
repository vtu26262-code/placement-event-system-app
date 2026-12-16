import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, LogIn, Mail, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import CampusToCorporate3D from '../components/CampusToCorporate3D';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const expired = searchParams.get('expired') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const user = await login(email, password);
      navigate(user.role === 'student' ? '/student' : '/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('Password@123');
    setError('');
  };

  return (
    <div className="auth-page auth-page-3d">
      <CampusToCorporate3D />
      <div className="auth-card auth-card-glass" style={{ position: 'relative', zIndex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="brand-icon">VTU</div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.35rem' }}>Veltech University</h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#e2e8f0' }}>
                Event &amp; Placement Portal
              </p>
            </div>
          </div>
          <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
            Veltech → Corporate 3D
          </span>
        </div>

        {expired && (
          <div className="alert alert-info">Your session expired. Please sign in again.</div>
        )}
        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <div style={{ position: 'relative' }}>
              <input
                type="email"
                className="input"
                placeholder="you@veltech.edu.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              type="password"
              className="input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem', fontSize: '0.84rem' }}>
            <Link to="/forgot-password">Forgot password?</Link>
            <Link to="/register">Create new account</Link>
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
            <LogIn size={17} />
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div
          style={{
            marginTop: '1.35rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.6rem' }}>
            <Sparkles size={14} /> QUICK DEMO ACCOUNTS (Password@123)
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => fillDemo('admin@smartcampus.edu')}>
              <Lock size={13} /> Admin
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => fillDemo('coordinator@smartcampus.edu')}>
              <Mail size={13} /> Coordinator
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => fillDemo('aarav.sharma@smartcampus.edu')}>
              Student (Aarav)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
