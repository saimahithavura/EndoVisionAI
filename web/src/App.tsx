import React, { useState, useEffect } from 'react';
import { LayoutDashboard, Settings as SettingsIcon, LogOut, Bell, User as UserIcon, Lock, Mail, Hospital, Shield, Eye, EyeOff, Search, Users, BarChart3 } from 'lucide-react';
import Dashboard from './components/Dashboard';
import XRayAnalyzer from './components/XRayAnalyzer';
import ReportViewer from './components/ReportViewer';
import Settings from './components/Settings';
import ClinicalAnalytics from './components/ClinicalAnalytics';
import Onboarding from './components/Onboarding';
import ClinicalAlerts from './components/ClinicalAlerts';
import { apiService, setOnUnauthorized, AnalysisRecord, NotificationItem, UserProfile } from './services/api';
import { useThemeLang } from './ThemeLangContext';
import { AppLogo } from './components/AppLogo';
import { deriveClinicalAssessmentSummary, getAssessmentToneStyle } from './utils/assessmentSummary';

export default function App() {
  const { t, loadUserPreferences, resetUserPreferences } = useThemeLang();
  // Navigation Router state
  const [view, setView] = useState<string>(
    localStorage.getItem('endovision_onboarded') === 'true' ? 'login' : 'onboarding'
  ); // onboarding, login, signup, forgot-password, verify-code, create-new-password, complete-profile, dashboard, upload, history, alerts, analytics, settings, report-N
  const [settingsInitialTab, setSettingsInitialTab] = useState<string>('main');

  // User Session state
  const [token, setToken] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: 'Dr. Julian Reed',
    age: '38',
    gender: 'Male',
    phone: '+1 (555) 000-0000',
    email: 'doctor@endovision.ai',
    hospital: 'City Dental Hospital',
    specialization: 'Rotary Endodontics',
    experience: '12',
    avatar: undefined
  });

  // Clinical records data state
  const [history, setHistory] = useState<AnalysisRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [searchHistoryQuery, setSearchHistoryQuery] = useState('');

  // Form input states
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Setup unauth token clearance
  useEffect(() => {
    setOnUnauthorized(() => {
      handleLogout();
    });
  }, []);

  // Restore session from localStorage on mount
  useEffect(() => {
    const savedToken = localStorage.getItem('endovision_token');
    const savedEmail = localStorage.getItem('endovision_email');
    if (savedToken) {
      setToken(savedToken);
      loadUserPreferences(savedEmail);
      setView('dashboard');
    }
  }, [loadUserPreferences]);

  // Sync state with backend if available
  useEffect(() => {
    if (token) {
      fetchProfile();
      fetchHistory();
      fetchNotifications();
    }
  }, [token]);

  // Protected routes check
  const isAuthView = ['onboarding', 'login', 'signup', 'forgot-password', 'verify-code', 'create-new-password'].includes(view);
  useEffect(() => {
    if (!token && !isAuthView && view !== 'complete-profile') {
      setView('login');
    }
  }, [token, view]);

  const validateEmail = (val: string) => {
    return /\S+@\S+\.\S+/.test(val);
  };

  const fetchProfile = async () => {
    try {
      const data = await apiService.getProfile();
      setUserProfile({
        name: data.name || '',
        age: data.age || '',
        gender: data.gender || '',
        phone: data.phone || '',
        email: data.email || '',
        hospital: data.hospital || '',
        specialization: data.specialization || '',
        experience: data.experience || '',
        avatar: data.avatar
      });
    } catch (e) {
      console.error('API profile connection failed:', e);
    }
  };

  const fetchHistory = async () => {
    try {
      const data = await apiService.getHistory();
      setHistory(data);
    } catch (e) {
      console.error('API history load failed:', e);
      setHistory([]);
    }
  };

  const fetchNotifications = async () => {
    try {
      const data = await apiService.getNotifications();
      setNotifications(data);
    } catch (e) {
      console.error('API notifications load failed:', e);
      setNotifications([]);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail || !loginPassword) {
      setErrorMsg('Email and password are required');
      return;
    }
    if (!validateEmail(loginEmail)) {
      setErrorMsg('Invalid email address format');
      return;
    }
    setErrorMsg('');
    setLoading(true);

    try {
      const data = await apiService.login({ email: loginEmail, password: loginPassword });
      localStorage.setItem('endovision_token', data.token);
      localStorage.setItem('endovision_email', data.email);
      setToken(data.token);
      await loadUserPreferences(data.email);
      setView('dashboard');
    } catch (err: any) {
      setErrorMsg(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signupName || !signupEmail || !signupPassword || !confirmPassword) {
      setErrorMsg('All fields are required');
      return;
    }
    if (!validateEmail(signupEmail)) {
      setErrorMsg('Invalid email address format');
      return;
    }
    if (signupPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters long');
      return;
    }
    if (signupPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match');
      return;
    }
    setErrorMsg('');
    setLoading(true);

    try {
      const data = await apiService.register({ email: signupEmail, password: signupPassword, name: signupName });
      localStorage.setItem('endovision_token', data.token);
      localStorage.setItem('endovision_email', data.email);
      setToken(data.token);
      try {
        await apiService.updateSettings({
          notificationsEnabled: 1,
          theme: 'default',
          language: 'English',
          toothSystem: 'FDI',
          aiThreshold: 75,
        });
      } catch {
        // Ignore non-fatal settings init error
      }
      await loadUserPreferences(data.email);
      setView('complete-profile');
    } catch (err: any) {
      setErrorMsg(err.message || 'Sign up failed');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail) {
      setErrorMsg(t('Email is required'));
      return;
    }
    if (!validateEmail(forgotEmail)) {
      setErrorMsg(t('Invalid email address format'));
      return;
    }
    setErrorMsg('');
    setLoading(true);

    try {
      await apiService.forgotPassword(forgotEmail);
      setView('verify-code');
    } catch (err: any) {
      setErrorMsg(err.message || t('Password reset request failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode) {
      setErrorMsg(t('Verification code is required'));
      return;
    }
    setErrorMsg('');
    setLoading(true);

    try {
      await apiService.verifyCode(forgotEmail, verifyCode);
      setView('create-new-password');
    } catch (err: any) {
      setErrorMsg(err.message || t('Invalid or expired verification code'));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || !confirmPassword) {
      setErrorMsg(t('Both password fields are required'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg(t('Passwords do not match'));
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg(t('Password must be at least 8 characters long'));
      return;
    }
    setErrorMsg('');
    setLoading(true);

    try {
      await apiService.resetPassword(forgotEmail, verifyCode, newPassword);
      // Reset form states
      setForgotEmail('');
      setVerifyCode('');
      setNewPassword('');
      setConfirmPassword('');
      setView('login');
      // Optionally show a success message on the login screen
      setErrorMsg(''); 
    } catch (err: any) {
      setErrorMsg(err.message || t('Password reset failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('endovision_token');
    localStorage.removeItem('endovision_email');
    resetUserPreferences();
    setToken(null);
    setHistory([]);
    setNotifications([]);
    setView('login');
    setLoginEmail('');
    setLoginPassword('');
    setSignupEmail('');
    setSignupPassword('');
    setSignupName('');
    setConfirmPassword('');
  };

  const handleCompleteProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile.name) {
      setErrorMsg('Clinician Name is required');
      return;
    }
    if (!userProfile.hospital) {
      setErrorMsg('Clinic/Hospital Name is required');
      return;
    }
    setErrorMsg('');
    setLoading(true);

    try {
      await apiService.updateProfile(userProfile);
      // Refresh profile details to ensure correctness
      await fetchProfile();
      setView('dashboard');
    } catch (err: any) {
      setErrorMsg(err.message || 'Profile initialization failed');
    } finally {
      setLoading(false);
    }
  };

  const handleClearHistory = async () => {
    try {
      await apiService.clearHistory();
      setHistory([]);
    } catch (err) {
      console.error('API clear history failed:', err);
    }
  };

  const markNotificationsRead = async (id?: number) => {
    try {
      await apiService.markNotificationsRead(id);
      setNotifications(prev =>
        prev.map(n => (id === undefined || n.id === id ? { ...n, read: 1 } : n))
      );
    } catch (err) {
      console.error('API mark notifications read failed:', err);
    }
  };

  const filteredHistory = history.filter((h) => {
    const q = searchHistoryQuery.trim().toLowerCase();
    if (!q) return true;
    const summary = deriveClinicalAssessmentSummary(h);
    return (
      h.patientId.toLowerCase().includes(q) ||
      (h.patientName || '').toLowerCase().includes(q) ||
      h.toothInfo.toLowerCase().includes(q) ||
      h.badgeText.toLowerCase().includes(q) ||
      h.riskLevel.toLowerCase().includes(q) ||
      summary.historyRow.searchableText.includes(q)
    );
  });

  // Shell Layout Navigation Helpers
  const unreadNotificationCount = notifications.filter(n => !n.read).length;

  const renderSidebar = () => (
    <nav className="sidebar">
      <div className="brand-section">
        <AppLogo size={28} />
        <span className="brand-name">EndoVision AI</span>
      </div>

      <ul className="nav-links">
        <li 
          className={`nav-item ${view === 'dashboard' ? 'active' : ''}`}
          onClick={() => setView('dashboard')}
          title={t("Home")}
        >
          <LayoutDashboard size={17} />
          <span>{t("Home")}</span>
        </li>
        <li 
          className={`nav-item ${view === 'upload' ? 'active' : ''}`}
          onClick={() => setView('upload')}
          title={t("Analyze Scan")}
        >
          <Search size={17} />
          <span>{t("Analyze Scan")}</span>
        </li>
        <li 
          className={`nav-item ${view === 'history' ? 'active' : ''}`}
          onClick={() => setView('history')}
          title={t("Patient Records")}
        >
          <Users size={17} />
          <span>{t("Patient Records")}</span>
        </li>
        <li 
          className={`nav-item ${view === 'analytics' ? 'active' : ''}`}
          onClick={() => setView('analytics')}
          title={t("Clinical Analytics")}
        >
          <BarChart3 size={17} />
          <span>{t("Clinical Analytics")}</span>
        </li>
        <li 
          className={`nav-item ${view === 'alerts' ? 'active' : ''}`}
          onClick={() => setView('alerts')}
          title={t("Clinical Alerts")}
        >
          <Bell size={17} />
          <span>{t("Clinical Alerts")}</span>
          {unreadNotificationCount > 0 && (
            <span className="nav-badge" style={{ marginLeft: 'auto', background: 'var(--danger)', color: 'white', fontSize: '10px', padding: '1px 6px', borderRadius: '10px', fontWeight: 'bold' }}>
              {unreadNotificationCount}
            </span>
          )}
        </li>
        <li 
          className={`nav-item ${view === 'settings' ? 'active' : ''}`}
          onClick={() => {
            setSettingsInitialTab('main');
            setView('settings');
          }}
          title={t("Settings")}
        >
          <SettingsIcon size={17} />
          <span>{t("Settings")}</span>
        </li>
      </ul>

      <div className="logout-section">
        <div className="nav-item" onClick={handleLogout} style={{ color: 'var(--danger)' }} title={t("Logout")}>
          <LogOut size={17} />
          <span>{t("Logout")}</span>
        </div>
      </div>
    </nav>
  );

  const renderNavbar = (title: string) => {
    return (
      <div className="top-navbar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', flex: 1 }}>
          <h2 className="page-title">{t(title)}</h2>
        </div>
        
        <div className="user-profile-menu" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(16, 185, 129, 0.1)', padding: '5px 10px', borderRadius: '14px' }}>
            <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#10b981', boxShadow: '0 0 6px #10b981' }}></div>
            <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#10b981' }}>{t("AI Engine: Online")}</span>
          </div>

          <button
            type="button"
            onClick={() => setView('alerts')}
            aria-label={t("Clinical Alerts")}
            style={{ position: 'relative', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', padding: '4px' }}
          >
            <Bell size={17} />
            {unreadNotificationCount > 0 && (
              <span style={{ position: 'absolute', top: '-1px', right: '-1px', background: 'var(--danger)', color: 'white', fontSize: '9px', minWidth: '14px', height: '14px', borderRadius: '999px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, padding: '0 3px' }}>
                {unreadNotificationCount}
              </span>
            )}
          </button>

          <div
            style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}
            onClick={() => {
              setSettingsInitialTab('profile');
              setView('settings');
            }}
          >
            <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>{userProfile.name}</span>
            <div className="avatar-circle" style={{ overflow: 'hidden', width: '32px', height: '32px', borderRadius: '50%', background: 'var(--primary)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '12px' }}>
              {userProfile.avatar ? (
                <img 
                  src={(userProfile.avatar.startsWith('http') || userProfile.avatar.startsWith('data:')) ? userProfile.avatar : `${(import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000').replace('/api', '')}${userProfile.avatar}`} 
                  alt="Avatar" 
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                />
              ) : (
                (userProfile.name || 'DR').split(' ').map(n => n[0]).join('').slice(0, 2)
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Switch Render Views
  if (view === 'onboarding') {
    return <Onboarding onComplete={() => setView('login')} />;
  }

  if (view === 'login') {
    return (
      <div className="auth-wrapper">
        <div className="glass-card auth-card">
          <div className="auth-header">
            <AppLogo size={52} />
            <h1 className="auth-title">EndoVision AI</h1>
            <p className="auth-subtitle">Apex Obturation & Rotary Risk Radiographic Audit</p>
          </div>

          {errorMsg && (
            <div style={{ padding: '12px 16px', background: 'rgba(217,4,41,0.1)', color: '#d90429', borderRadius: '12px', fontSize: '13px', fontWeight: 600, marginBottom: '20px', textAlign: 'center' }}>
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label className="form-label"><Mail size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> Email Address</label>
              <input 
                type="email" 
                className="form-control" 
                placeholder="doctor@endovision.ai" 
                value={loginEmail}
                onChange={e => setLoginEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: '12px' }}>
              <label className="form-label"><Lock size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> Password</label>
              <div style={{ position: 'relative' }}>
                <input 
                  type={showLoginPassword ? "text" : "password"} 
                  className="form-control" 
                  placeholder="••••••••" 
                  value={loginPassword}
                  onChange={e => setLoginPassword(e.target.value)}
                  required
                  style={{ paddingRight: '40px' }}
                />
                <button 
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#718096', display: 'flex', alignItems: 'center', padding: 0 }}
                >
                  {showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div style={{ textAlign: 'right', marginBottom: '24px' }}>
              <span className="auth-link" style={{ fontSize: '13px' }} onClick={() => setView('forgot-password')}>Forgot Password?</span>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Accessing...' : 'Login'}
            </button>
          </form>

          <div className="auth-footer">
            Do not have a clinical profile? <span className="auth-link" onClick={() => setView('signup')}>Request Access</span>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'signup') {
    return (
      <div className="auth-wrapper">
        <div className="glass-card auth-card">
          <div className="auth-header">
            <AppLogo size={52} />
            <h1 className="auth-title">Register Station</h1>
            <p className="auth-subtitle">Create your clinical radiographic audit profile</p>
          </div>

          {errorMsg && (
            <div style={{ padding: '12px 16px', background: 'rgba(217,4,41,0.1)', color: '#d90429', borderRadius: '12px', fontSize: '13px', fontWeight: 600, marginBottom: '20px', textAlign: 'center' }}>
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSignup}>
            <div className="form-group">
              <label className="form-label"><UserIcon size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> NAME</label>
              <input 
                type="text" 
                className="form-control" 
                placeholder="Enter your name" 
                value={signupName}
                onChange={e => setSignupName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label"><Mail size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> Email Address</label>
              <input 
                type="email" 
                className="form-control" 
                placeholder="doctor@endovision.ai" 
                value={signupEmail}
                onChange={e => setSignupEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: '12px' }}>
              <label className="form-label"><Lock size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> Password</label>
              <div style={{ position: 'relative' }}>
                <input 
                  type={showSignupPassword ? "text" : "password"} 
                  className="form-control" 
                  placeholder="Minimum 8 characters" 
                  value={signupPassword}
                  onChange={e => setSignupPassword(e.target.value)}
                  required
                  style={{ paddingRight: '40px' }}
                />
                <button 
                  type="button"
                  onClick={() => setShowSignupPassword(!showSignupPassword)}
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#718096', display: 'flex', alignItems: 'center', padding: 0 }}
                >
                  {showSignupPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '32px' }}>
              <label className="form-label"><Lock size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> CONFIRM PASSWORD</label>
              <div style={{ position: 'relative' }}>
                <input 
                  type={showConfirmPassword ? "text" : "password"} 
                  className="form-control" 
                  placeholder="Confirm your password" 
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  required
                  style={{ paddingRight: '40px' }}
                />
                <button 
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#718096', display: 'flex', alignItems: 'center', padding: 0 }}
                >
                  {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Creating...' : 'Create Account'}
            </button>
          </form>

          <div className="auth-footer">
            Already registered? <span className="auth-link" onClick={() => setView('login')}>Sign In</span>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'forgot-password') {
    return (
      <div className="auth-wrapper">
        <div className="glass-card auth-card">
          <div className="auth-header">
            <span style={{ fontSize: '48px' }}>🔒</span>
            <h1 className="auth-title">Reset Password</h1>
            <p className="auth-subtitle">Enter your email and we'll send a 6-digit verification code</p>
          </div>

          {errorMsg && (
            <div style={{ padding: '12px 16px', background: 'rgba(217,4,41,0.1)', color: 'var(--danger)', borderRadius: '12px', fontSize: '13px', fontWeight: 600, marginBottom: '20px', textAlign: 'center' }}>
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleForgotPassword}>
            <div className="form-group" style={{ marginBottom: '24px' }}>
              <label className="form-label"><Mail size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> {t("Registered Email")}</label>
              <input 
                type="email" 
                className="form-control" 
                placeholder="doctor@endovision.ai" 
                value={forgotEmail}
                onChange={e => setForgotEmail(e.target.value)}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? t('Sending...') : t('Send Verification Code')}
            </button>
          </form>

          <div className="auth-footer">
            Return to <span className="auth-link" onClick={() => setView('login')}>Sign In</span>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'verify-code') {
    return (
      <div className="auth-wrapper">
        <div className="glass-card auth-card">
          <div className="auth-header">
            <span style={{ fontSize: '48px' }}>🔐</span>
            <h1 className="auth-title">{t("Verify Code")}</h1>
            <p className="auth-subtitle">{t("Enter the 6-digit code sent to your email")}</p>
          </div>

          {errorMsg && (
            <div style={{ padding: '12px 16px', background: 'rgba(217,4,41,0.1)', color: 'var(--danger)', borderRadius: '12px', fontSize: '13px', fontWeight: 600, marginBottom: '20px', textAlign: 'center' }}>
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleVerifyCode}>
            <div className="form-group" style={{ marginBottom: '24px' }}>
              <label className="form-label">{t("Verification Code")}</label>
              <input 
                type="text" 
                className="form-control" 
                placeholder="123456"
                maxLength={6}
                value={verifyCode}
                onChange={e => setVerifyCode(e.target.value)}
                required
                style={{ textAlign: 'center', letterSpacing: '4px', fontSize: '18px', fontWeight: 'bold' }}
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? t('Verifying...') : t('Verify Code')}
            </button>
          </form>

          <div className="auth-footer" style={{ marginTop: '16px' }}>
            <span className="auth-link" onClick={handleForgotPassword}>{t("Resend Code")}</span>
            <div style={{ marginTop: '8px' }}>
              {t("Return to")} <span className="auth-link" onClick={() => setView('login')}>{t("Sign In")}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'create-new-password') {
    return (
      <div className="auth-wrapper">
        <div className="glass-card auth-card">
          <div className="auth-header">
            <span style={{ fontSize: '48px' }}>🔑</span>
            <h1 className="auth-title">{t("Create New Password")}</h1>
            <p className="auth-subtitle">{t("Enter a secure new password for your account")}</p>
          </div>

          {errorMsg && (
            <div style={{ padding: '12px 16px', background: 'rgba(217,4,41,0.1)', color: 'var(--danger)', borderRadius: '12px', fontSize: '13px', fontWeight: 600, marginBottom: '20px', textAlign: 'center' }}>
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleResetPassword}>
            <div className="form-group">
              <label className="form-label">{t("New Password")}</label>
              <div style={{ position: 'relative' }}>
                <input 
                  type={showNewPassword ? "text" : "password"} 
                  className="form-control" 
                  placeholder={t("Minimum 8 characters")}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  required
                  style={{ paddingRight: '40px' }}
                />
                <button 
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#718096', display: 'flex', alignItems: 'center', padding: 0 }}
                >
                  {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            
            <div className="form-group" style={{ marginBottom: '24px' }}>
              <label className="form-label">{t("Confirm Password")}</label>
              <div style={{ position: 'relative' }}>
                <input 
                  type={showConfirmPassword ? "text" : "password"} 
                  className="form-control" 
                  placeholder={t("Confirm your new password")}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  required
                  style={{ paddingRight: '40px' }}
                />
                <button 
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#718096', display: 'flex', alignItems: 'center', padding: 0 }}
                >
                  {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? t('Updating...') : t('Update Password')}
            </button>
          </form>

          <div className="auth-footer" style={{ marginTop: '16px' }}>
            {t("Return to")} <span className="auth-link" onClick={() => setView('login')}>{t("Sign In")}</span>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'complete-profile') {
    return (
      <div className="auth-wrapper">
        <div className="glass-card auth-card" style={{ maxWidth: '600px' }}>
          <div className="auth-header">
            <span style={{ fontSize: '48px' }}>👨‍⚕️</span>
            <h1 className="auth-title">Complete Profile</h1>
            <p className="auth-subtitle">Configure your clinic details for report generation headers</p>
          </div>

          <form onSubmit={handleCompleteProfileSubmit}>
            <div className="grid-2-col">
              <div className="form-group">
                <label className="form-label">Clinician Full Name</label>
                <input 
                  type="text" 
                  className="form-control" 
                  placeholder="Dr. Julian Reed" 
                  value={userProfile.name}
                  onChange={e => setUserProfile(p => ({ ...p, name: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Phone Number</label>
                <input 
                  type="text" 
                  className="form-control" 
                  placeholder="+1 (555) 000-0000" 
                  value={userProfile.phone}
                  onChange={e => setUserProfile(p => ({ ...p, phone: e.target.value }))}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label"><Hospital size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> Dental Clinic / Hospital</label>
              <input 
                type="text" 
                className="form-control" 
                placeholder="City Dental Hospital" 
                value={userProfile.hospital}
                onChange={e => setUserProfile(p => ({ ...p, hospital: e.target.value }))}
                required
              />
            </div>

            <div className="grid-2-col">
              <div className="form-group">
                <label className="form-label"><Shield size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> Specialization</label>
                <input 
                  type="text" 
                  className="form-control" 
                  placeholder="Rotary Endodontics" 
                  value={userProfile.specialization}
                  onChange={e => setUserProfile(p => ({ ...p, specialization: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Clinical Experience (Years)</label>
                <input 
                  type="number" 
                  className="form-control" 
                  placeholder="12" 
                  value={userProfile.experience}
                  onChange={e => setUserProfile(p => ({ ...p, experience: e.target.value }))}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '24px' }} disabled={loading}>
              {loading ? 'Initializing...' : 'Initialize Workstation'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Shell UI layout (Dashboard, Auditor, History, Settings, Reports)
  return (
    <div className="app-container">
      {renderSidebar()}
      
      <main className="main-content">
        {/* Router Views */}
        {view === 'dashboard' && (
          <>
            {renderNavbar('Clinical Dashboard')}
            <Dashboard 
              userProfile={userProfile} 
              history={history} 
              onNavigate={setView}
              onSelectReport={(id) => setView(`report-${id}`)}
            />
          </>
        )}

        {view === 'upload' && (
          <>
            {renderNavbar('X-Ray Diagnosis Workspace')}
            <XRayAnalyzer 
              onAnalysisComplete={(rec) => {
                setHistory(prev => [rec, ...prev]);
                fetchHistory();
                fetchNotifications();
              }}
              onNavigate={setView}
            />
          </>
        )}

        {view === 'history' && (
          <>
            {renderNavbar('Radiographic Logs')}
            <div className="glass-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                <h3 style={{ fontSize: '15px', color: 'var(--secondary)' }}>{t("Clinical History")}</h3>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <input 
                    type="text" 
                    placeholder={t("Search patient name, ID, or finding...")} 
                    className="form-control"
                    style={{ width: '240px', padding: '7px 12px', fontSize: '12px' }}
                    value={searchHistoryQuery}
                    onChange={(e) => setSearchHistoryQuery(e.target.value)}
                  />
                  <button 
                    type="button" 
                    className="btn btn-secondary btn-history-action" 
                    style={{ padding: '7px 14px', fontSize: '12px', color: 'var(--danger)', borderColor: 'rgba(217,4,41,0.3)' }}
                    onClick={() => {
                      if (window.confirm(t("Are you sure you want to permanently delete all clinical records? This action cannot be undone."))) {
                        handleClearHistory();
                      }
                    }}
                  >
                    {t("Clear History")}
                  </button>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>{t("Patient")}</th>
                      <th>{t("Identified Finding")}</th>
                      <th>{t("Analysis Date")}</th>
                      <th>{t("Overall Risk Status")}</th>
                      <th>{t("Max Pixel Probability")}</th>
                      <th>{t("Analysis Status")}</th>
                      <th>{t("Actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHistory.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '24px' }}>
                          {t("No recent diagnostic records found.")}
                        </td>
                      </tr>
                    ) : (
                      filteredHistory.map((h) => {
                        const row = deriveClinicalAssessmentSummary(h).historyRow;
                        const findingToneStyle = getAssessmentToneStyle(row.findingTone);
                        const riskToneStyle = getAssessmentToneStyle(row.overallRiskTone);
                        const statusToneStyle = getAssessmentToneStyle(row.analysisStatusTone);
                        return (
                          <tr key={h.id}>
                            <td style={{ fontWeight: 700, fontSize: '12.5px' }}>
                              {h.patientName ? `${h.patientName} (#${h.patientId})` : `#${h.patientId}`}
                            </td>
                            <td style={{ fontWeight: 600, fontSize: '12.5px', color: row.findingTone === 'neutral' ? 'var(--text-secondary)' : findingToneStyle.color }}>
                              {t(row.identifiedFinding)}
                            </td>
                            <td style={{ fontSize: '12.5px' }}>{new Date(h.createdAt).toLocaleDateString()}</td>
                            <td>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '4px 10px',
                                  borderRadius: '999px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  ...riskToneStyle
                                }}
                              >
                                {t(row.overallRiskStatus)}
                              </span>
                            </td>
                            <td style={{ fontWeight: 700, fontSize: '12.5px' }}>
                              {row.maxProbabilityText}
                            </td>
                            <td>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '4px 10px',
                                  borderRadius: '999px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  ...statusToneStyle
                                }}
                              >
                                {t(row.analysisStatus)}
                              </span>
                            </td>
                            <td>
                              <button 
                                className="btn btn-secondary btn-history-action" 
                                style={{ padding: '5px 11px', fontSize: '11.5px' }}
                                onClick={() => setView(`report-${h.id}`)}
                              >
                                {t("View")}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {view === 'alerts' && (
          <>
            {renderNavbar('Clinical Notification Inbox')}
            <ClinicalAlerts 
              notifications={notifications}
              history={history}
              onMarkRead={(id) => markNotificationsRead(id)}
              onMarkAllRead={() => markNotificationsRead()}
              onNavigate={setView} 
            />
          </>
        )}

        {view === 'analytics' && (
          <>
            {renderNavbar('Clinical Analytics')}
            <ClinicalAnalytics history={history} onNavigate={setView} />
          </>
        )}

        {view === 'settings' && (
          <>
            {renderNavbar('Workstation Configurations')}
            <Settings 
              token={token}
              initialTab={settingsInitialTab}
              userProfile={userProfile} 
              onSaveProfile={setUserProfile}
              onLogout={handleLogout}
            />
          </>
        )}

        {view.startsWith('report-') && (
          <>
            {renderNavbar('Diagnostic Assessment Record')}
            <ReportViewer 
              reportId={parseInt(view.split('-')[1])}
              history={history}
              userProfile={userProfile}
              onNavigate={setView}
            />
          </>
        )}
      </main>
    </div>
  );
}
