import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bot,
  Briefcase,
  Calendar,
  CheckCheck,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  QrCode,
  Sun,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import api from '../services/api';

export default function DashboardLayout({ title, children }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = async () => {
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch {
      // Ignore notification fetch error during layout mount
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const handleMarkAllRead = async () => {
    await api.patch('/notifications/read-all');
    loadNotifications();
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isStaff = user?.role === 'admin' || user?.role === 'coordinator';

  const navItems = isStaff
    ? [
        { to: '/dashboard', label: 'Admin Dashboard', icon: LayoutDashboard },
        { to: '/students', label: 'Students', icon: Users },
        { to: '/placements', label: 'Placement Drives', icon: Briefcase },
        { to: '/events', label: 'College Events', icon: Calendar },
        { to: '/attendance', label: 'Attendance & Logs', icon: ClipboardCheck },
        { to: '/ai-assistant', label: 'AI Assistant', icon: Bot },
      ]
    : [
        { to: '/student', label: 'Student Portal', icon: GraduationCap },
        { to: '/placements', label: 'Placement Drives', icon: Briefcase },
        { to: '/events', label: 'College Events', icon: Calendar },
        { to: '/qr-scanner', label: 'QR + GPS Scanner', icon: QrCode },
        { to: '/ai-assistant', label: 'AI Voice Assistant', icon: Bot },
      ];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">VTU</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>Veltech University</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Event &amp; Placement Portal</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
          <div style={{ padding: '0 0.75rem 0.6rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Signed in as <strong style={{ color: 'var(--text-primary)', textTransform: 'capitalize' }}>{user?.role}</strong>
          </div>
          <button type="button" className="nav-item" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle menu"
            >
              <Menu size={18} />
            </button>
            <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>{title}</h1>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setNotifOpen((v) => !v);
                setProfileOpen(false);
                if (!notifOpen) loadNotifications();
              }}
              aria-label="Notifications"
            >
              <Bell size={18} />
              {unreadCount > 0 && <span className="notif-dot">{unreadCount}</span>}
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setProfileOpen((v) => !v);
                setNotifOpen(false);
              }}
            >
              <span>{user?.name?.split(' ')[0] || 'Account'}</span>
            </button>

            {notifOpen && (
              <div className="popover">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <strong style={{ fontSize: '0.9rem' }}>Notifications</strong>
                  {unreadCount > 0 && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={handleMarkAllRead}>
                      <CheckCheck size={14} /> Mark all read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: '0.5rem 0' }}>
                    No notifications yet.
                  </p>
                ) : (
                  notifications.slice(0, 8).map((n) => (
                    <div
                      key={n.id}
                      style={{
                        padding: '0.6rem',
                        borderRadius: '10px',
                        background: n.is_read ? 'transparent' : 'var(--accent-soft)',
                        marginBottom: '0.4rem',
                        fontSize: '0.82rem',
                      }}
                    >
                      <div style={{ fontWeight: 700 }}>{n.title}</div>
                      <div style={{ color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{n.message}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        {new Date(n.created_at).toLocaleString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileOpen && (
              <div className="popover" style={{ width: 250 }}>
                <div style={{ fontWeight: 700 }}>{user?.name}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{user?.email}</div>
                <div style={{ marginTop: '0.45rem' }}>
                  <span className="badge badge-info" style={{ textTransform: 'capitalize' }}>
                    {user?.role}
                  </span>
                  {user?.roll_number && (
                    <span className="badge badge-success" style={{ marginLeft: '0.35rem' }}>
                      {user.roll_number}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ width: '100%', marginTop: '0.85rem' }}
                  onClick={handleLogout}
                >
                  <LogOut size={14} /> Logout
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
