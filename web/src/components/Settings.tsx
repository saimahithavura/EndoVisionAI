import React, { useState, useEffect } from 'react';
import { Bell, Languages, HelpCircle, Info, Check, User, Pencil, ArrowLeft, Sliders, Palette, ChevronRight, LogOut } from 'lucide-react';
import { apiService } from '../services/api';
import { useThemeLang } from '../ThemeLangContext';

interface SettingsProps {
  token: string | null;
  initialTab?: string;
  onSaveProfile: (profile: any) => void;
  onLogout?: () => void;
  userProfile: {
    name: string;
    age: string;
    gender: string;
    phone: string;
    email: string;
    hospital: string;
    specialization: string;
    experience: string;
    avatar?: string;
  };
}

export default function Settings({ token, initialTab = 'main', onSaveProfile, onLogout, userProfile }: SettingsProps) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [isEditMode, setIsEditMode] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
    setIsEditMode(false);
  }, [initialTab]);

  // Profile state
  const [name, setName] = useState(userProfile.name);
  const [age, setAge] = useState(userProfile.age);
  const [gender, setGender] = useState(userProfile.gender);
  const [phone, setPhone] = useState(userProfile.phone);
  const [hospital, setHospital] = useState(userProfile.hospital);
  const [specialization, setSpecialization] = useState(userProfile.specialization);
  const [experience, setExperience] = useState(userProfile.experience);

  const getAvatarUrl = (path: string | undefined | null) => {
    if (!path) return null;
    if (path.startsWith('http') || path.startsWith('data:')) return path;
    const baseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000').replace('/api', '');
    return `${baseUrl}${path}`;
  };

  const [profilePic, setProfilePic] = useState<string | null>(getAvatarUrl(userProfile.avatar));

  useEffect(() => {
    setName(userProfile.name);
    setAge(userProfile.age);
    setGender(userProfile.gender);
    setPhone(userProfile.phone);
    setHospital(userProfile.hospital);
    setSpecialization(userProfile.specialization);
    setExperience(userProfile.experience);
    setProfilePic(getAvatarUrl(userProfile.avatar));
  }, [userProfile]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      try {
        const res = await apiService.uploadProfilePicture(file);
        setProfilePic(getAvatarUrl(res.avatar));
        onSaveProfile({ ...userProfile, avatar: res.avatar });
      } catch (err) {
        console.error('Failed to upload profile picture:', err);
        alert('Failed to upload profile picture');
      }
    }
  };

  const handleRemovePhoto = async () => {
    try {
      await apiService.removeProfilePicture();
      setProfilePic(null);
      onSaveProfile({ ...userProfile, avatar: undefined });
    } catch (err) {
      console.error('Failed to remove profile picture:', err);
      alert('Failed to remove profile picture');
    }
  };

  const {
    theme,
    setTheme,
    language,
    setLanguage,
    toothSystem,
    setToothSystem,
    aiThreshold,
    setAiThreshold,
    notificationsEnabled,
    setNotificationsEnabled,
    t,
  } = useThemeLang();

  const acctKey = (userProfile.email || 'guest').toLowerCase();
  const [dailyAudit, setDailyAudit] = useState<boolean>(() => {
    const saved = localStorage.getItem(`endovision_daily_audit_${acctKey}`);
    return saved === null ? true : saved === 'true';
  });
  const [sysUpdates, setSysUpdates] = useState<boolean>(() => {
    const saved = localStorage.getItem(`endovision_sys_updates_${acctKey}`);
    return saved === null ? false : saved === 'true';
  });
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [ticketText, setTicketText] = useState('');
  const [ticketSubmitted, setTicketSubmitted] = useState(false);
  const [legalDialog, setLegalDialog] = useState<{ title: string; body: string } | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const savePreference = async (updates: {
    notificationsEnabled?: boolean;
    theme?: string;
    language?: string;
    toothSystem?: string;
    aiThreshold?: number;
  }) => {
    if (!token) return;
    try {
      await apiService.updateSettings({
        notificationsEnabled:
          updates.notificationsEnabled !== undefined
            ? updates.notificationsEnabled
              ? 1
              : 0
            : notificationsEnabled
            ? 1
            : 0,
        theme: updates.theme !== undefined ? updates.theme : theme,
        language: updates.language !== undefined ? updates.language : language,
        toothSystem: updates.toothSystem !== undefined ? updates.toothSystem : toothSystem,
        aiThreshold: updates.aiThreshold !== undefined ? updates.aiThreshold : aiThreshold,
      });
    } catch (err) {
      console.error('Failed to save settings to API:', err);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveSuccess(false);

    const updatedProfile = {
      name,
      age,
      gender,
      phone,
      email: userProfile.email,
      hospital,
      specialization,
      experience,
      avatar: userProfile.avatar,
    };

    try {
      await apiService.updateProfile(updatedProfile);
      onSaveProfile(updatedProfile);
      setSaveSuccess(true);
      setIsEditMode(false);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error('API profile save failed:', err);
      alert('Failed to save clinical profile.');
    }
  };

  const SettingsRow = ({ icon: IconComp, title, onClick }: { icon: any; title: string; onClick: () => void }) => (
    <div
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 16px',
        cursor: 'pointer',
        transition: 'background 0.2s',
      }}
      className="settings-row-hover"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <IconComp size={18} style={{ color: 'var(--primary)' }} />
        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{title}</span>
      </div>
      <ChevronRight size={17} style={{ color: 'var(--text-secondary)' }} />
    </div>
  );

  const Divider = () => <div style={{ height: '1px', background: 'var(--border-subtle)' }} />;

  const TopBar = ({ title }: { title: string }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
      <button
        type="button"
        onClick={() => setActiveTab('main')}
        style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'var(--primary)', padding: '6px' }}
      >
        <ArrowLeft size={19} />
      </button>
      <h2 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--secondary)', margin: 0 }}>{title}</h2>
    </div>
  );

  return (
    <div style={{ maxWidth: '500px', margin: '0 auto', width: '100%', paddingBottom: '28px' }}>
      {activeTab === 'main' && (
        <div className="fade-in">
          <h2 style={{ fontSize: '19px', fontWeight: 800, color: 'var(--secondary)', marginBottom: '16px', textAlign: 'center' }}>
            {t("Settings")}
          </h2>

          <p style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '0.8px', marginBottom: '6px', marginLeft: '10px' }}>
            {t("SYSTEM CONFIGURATIONS")}
          </p>
          <div className="glass-card" style={{ padding: 0, overflow: 'hidden', marginBottom: '18px', borderRadius: '16px' }}>
            <SettingsRow icon={User} title={t("Profile")} onClick={() => { setActiveTab('profile'); setIsEditMode(false); }} />
            <Divider />
            <SettingsRow icon={Bell} title={t("Notifications")} onClick={() => setActiveTab('notifications')} />
            <Divider />
            <SettingsRow icon={Sliders} title={t("Preferences")} onClick={() => setActiveTab('preferences')} />
            <Divider />
            <SettingsRow icon={Palette} title={t("Appearance")} onClick={() => setActiveTab('appearance')} />
            <Divider />
            <SettingsRow icon={Languages} title={t("Language")} onClick={() => setActiveTab('language')} />
          </div>

          <p style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '1px', marginBottom: '8px', marginLeft: '12px' }}>
            {t("SUPPORT & DETAILS")}
          </p>
          <div className="glass-card" style={{ padding: 0, overflow: 'hidden', marginBottom: '22px', borderRadius: '16px' }}>
            <SettingsRow icon={HelpCircle} title={t("Help & Support")} onClick={() => setActiveTab('help')} />
            <Divider />
            <SettingsRow icon={Info} title={t("About")} onClick={() => setActiveTab('about')} />
          </div>

          {onLogout && (
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '12px',
                background: 'rgba(239, 68, 68, 0.1)',
                color: '#ef4444',
                border: 'none',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <LogOut size={20} /> {t("Log Out")}
            </button>
          )}
        </div>
      )}

      {showLogoutConfirm && onLogout && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '18px' }}>
          <div className="glass-card" style={{ maxWidth: '340px', width: '100%', background: 'var(--surface-card)' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--secondary)', marginBottom: '8px' }}>{t("Log Out?")}</h3>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '18px' }}>
              {t("Are you sure you want to end your current diagnostic session?")}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button type="button" className="btn btn-secondary" style={{ padding: '10px 18px' }} onClick={() => setShowLogoutConfirm(false)}>
                {t("Cancel")}
              </button>
              <button
                type="button"
                className="btn"
                style={{ padding: '10px 18px', background: 'var(--danger)', color: '#fff' }}
                onClick={() => {
                  setShowLogoutConfirm(false);
                  onLogout();
                }}
              >
                {t("Log Out")}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="fade-in">
          <TopBar title={isEditMode ? t("Edit Profile") : t("Profile")} />
          <div className="glass-card" style={{ borderRadius: '24px', padding: '24px' }}>
            {isEditMode ? (
              <form onSubmit={handleProfileSave}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '24px', marginBottom: '32px' }}>
                  <div style={{ position: 'relative' }}>
                    <div
                      style={{
                        width: '80px',
                        height: '80px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--surface-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        flexShrink: 0,
                        border: '2px solid var(--border-subtle)',
                      }}
                    >
                      {profilePic ? (
                        <img src={profilePic} alt={t("Profile")} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <User size={40} color="#94a3b8" />
                      )}
                    </div>
                    <label
                      style={{
                        position: 'absolute',
                        bottom: 0,
                        right: 0,
                        width: '26px',
                        height: '26px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--surface-card)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Pencil size={14} color="var(--text-secondary)" />
                      <input type="file" accept="image/jpeg, image/png, image/gif" style={{ display: 'none' }} onChange={handlePhotoUpload} />
                    </label>
                  </div>
                  {profilePic && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ color: 'var(--danger)', padding: '8px 16px', fontSize: '13px' }}
                      onClick={handleRemovePhoto}
                    >
                      {t("Remove")}
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label">{t("Full Name")}</label>
                    <input type="text" className="form-control" value={name} onChange={e => setName(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">{t("Email ID")}</label>
                    <input type="email" className="form-control" value={userProfile.email} disabled style={{ opacity: 0.7 }} />
                  </div>
                  <div className="grid-2-col">
                    <div className="form-group">
                      <label className="form-label">{t("Age")}</label>
                      <input type="number" className="form-control" value={age} onChange={e => setAge(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">{t("Gender")}</label>
                      <select className="form-control" value={gender} onChange={e => setGender(e.target.value)}>
                        <option value="Male">{t("Male")}</option>
                        <option value="Female">{t("Female")}</option>
                        <option value="Other">{t("Other")}</option>
                      </select>
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">{t("Phone Number")}</label>
                    <input type="text" className="form-control" value={phone} onChange={e => setPhone(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">{t("Institution / Clinic Hospital")}</label>
                    <input type="text" className="form-control" value={hospital} onChange={e => setHospital(e.target.value)} />
                  </div>
                  <div className="grid-2-col">
                    <div className="form-group">
                      <label className="form-label">{t("Specialization Area")}</label>
                      <input type="text" className="form-control" value={specialization} onChange={e => setSpecialization(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">{t("Years Experience")}</label>
                      <input type="number" className="form-control" value={experience} onChange={e => setExperience(e.target.value)} />
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '32px' }}>
                  <button type="button" className="btn btn-secondary" style={{ padding: '10px 20px' }} onClick={() => setIsEditMode(false)}>
                    {t("Cancel")}
                  </button>
                  <button type="submit" className="btn btn-primary" style={{ padding: '10px 20px' }}>
                    {t("Save Changes")}
                  </button>
                </div>
              </form>
            ) : (
              <div>
                {saveSuccess && (
                  <div style={{ marginBottom: '20px', padding: '12px', background: 'rgba(45, 106, 79, 0.1)', color: 'var(--success)', borderRadius: '8px', fontSize: '14px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Check size={18} /> {t("Profile updated successfully!")}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '24px', marginBottom: '32px' }}>
                  <div
                    style={{
                      width: '80px',
                      height: '80px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--surface-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                      border: '2px solid var(--border-subtle)',
                    }}
                  >
                    {profilePic ? (
                      <img src={profilePic} alt={t("Profile")} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <User size={40} color="#94a3b8" />
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>{name || '-'}</div>
                    <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{specialization || userProfile.email}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '32px' }}>
                  {[
                    [t("Full Name"), name || '-'],
                    [t("Email ID"), userProfile.email],
                    [t("Age"), age || '-'],
                    [t("Gender"), gender ? t(gender) : '-'],
                    [t("Phone Number"), phone || '-'],
                    [t("Institution / Clinic Hospital"), hospital || '-'],
                    [t("Specialization Area"), specialization || '-'],
                    [t("Years Experience"), experience || '-'],
                  ].map(([label, val], idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px', gap: '16px' }}>
                      <span style={{ fontSize: '14px', color: 'var(--text-secondary)', fontWeight: 600 }}>{label}</span>
                      <span style={{ fontSize: '15px', color: 'var(--text-primary)', fontWeight: 500, textAlign: 'right' }}>{val}</span>
                    </div>
                  ))}
                </div>

                <button type="button" className="btn btn-primary" style={{ width: '100%', padding: '12px' }} onClick={() => setIsEditMode(true)}>
                  {t("Edit Profile")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'notifications' && (
        <div className="fade-in">
          <TopBar title={t("Notifications")} />
          <p style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '1px', marginBottom: '8px', marginLeft: '12px' }}>
            {t("MANAGE CLINICAL ALERTS")}
          </p>
          <div className="glass-card" style={{ borderRadius: '24px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
              <div>
                <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>{t("Procedural Error Alarms")}</h4>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', margin: 0 }}>{t("Trigger alert when scans show potential underfilling or separations.")}</p>
              </div>
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => {
                  setNotificationsEnabled(e.target.checked);
                  savePreference({ notificationsEnabled: e.target.checked });
                }}
                className="ios-switch"
                style={{ width: '40px', height: '24px', cursor: 'pointer', accentColor: 'var(--primary)' }}
              />
            </div>

            <div style={{ margin: '16px 0' }}><Divider /></div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
              <div>
                <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>{t("Daily Audit Summaries")}</h4>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', margin: 0 }}>{t("Receive summary metrics of all radiographs scanned.")}</p>
              </div>
              <input
                type="checkbox"
                checked={dailyAudit}
                onChange={(e) => {
                  setDailyAudit(e.target.checked);
                  localStorage.setItem(`endovision_daily_audit_${acctKey}`, String(e.target.checked));
                }}
                className="ios-switch"
                style={{ width: '40px', height: '24px', cursor: 'pointer', accentColor: 'var(--primary)' }}
              />
            </div>

            <div style={{ margin: '16px 0' }}><Divider /></div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
              <div>
                <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>{t("System Updates & News")}</h4>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', margin: 0 }}>{t("Notify when updated deep learning models are available.")}</p>
              </div>
              <input
                type="checkbox"
                checked={sysUpdates}
                onChange={(e) => {
                  setSysUpdates(e.target.checked);
                  localStorage.setItem(`endovision_sys_updates_${acctKey}`, String(e.target.checked));
                }}
                className="ios-switch"
                style={{ width: '40px', height: '24px', cursor: 'pointer', accentColor: 'var(--primary)' }}
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'preferences' && (
        <div className="fade-in">
          <TopBar title={t("Preferences")} />
          <p style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '1px', marginBottom: '8px', marginLeft: '12px' }}>
            {t("NOMENCLATURE & METRICS")}
          </p>
          <div className="glass-card" style={{ borderRadius: '24px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
              <div>
                <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>{t("FDI Tooth Notation System")}</h4>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', margin: 0 }}>{t("Toggle to use FDI system labels instead of Universal Notation.")}</p>
              </div>
              <input
                type="checkbox"
                checked={toothSystem === 'FDI'}
                onChange={(e) => {
                  const val = e.target.checked ? 'FDI' : 'Universal';
                  setToothSystem(val);
                  savePreference({ toothSystem: val });
                }}
                className="ios-switch"
                style={{ width: '40px', height: '24px', cursor: 'pointer', accentColor: 'var(--primary)' }}
              />
            </div>

            <div style={{ margin: '24px 0' }}><Divider /></div>

            <div>
              <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>{t("AI ALARM THRESHOLD CONFIDENCE")}</h4>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', marginBottom: '16px' }}>{t("Trigger clinical validation notification when AI evaluation confidence drops below set value.")}</p>

              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <input
                  type="range"
                  min="50"
                  max="95"
                  value={aiThreshold}
                  onChange={(e) => setAiThreshold(Number(e.target.value))}
                  onMouseUp={() => savePreference({ aiThreshold })}
                  onTouchEnd={() => savePreference({ aiThreshold })}
                  style={{ flex: 1, accentColor: 'var(--primary)', cursor: 'pointer' }}
                />
                <span style={{ fontSize: '16px', fontWeight: 800, color: 'var(--primary)' }}>{aiThreshold}%</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'appearance' && (
        <div className="fade-in">
          <TopBar title={t("Appearance")} />
          <p style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '1px', marginBottom: '8px', marginLeft: '12px' }}>
            {t("THEME SETTINGS")}
          </p>
          <div className="glass-card" style={{ borderRadius: '24px', padding: '20px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[
                { id: 'light', label: t('Light') },
                { id: 'dark', label: t('Dark') },
                { id: 'default', label: t('System Default') },
              ].map((opt, idx, arr) => (
                <React.Fragment key={opt.id}>
                  <div
                    onClick={() => {
                      setTheme(opt.id);
                      savePreference({ theme: opt.id });
                    }}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 8px',
                      cursor: 'pointer',
                      transition: 'background 0.2s',
                      borderRadius: '8px',
                    }}
                  >
                    <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--text-primary)' }}>{opt.label}</span>
                    {theme === opt.id && <Check size={20} style={{ color: 'var(--primary)' }} />}
                  </div>
                  {idx < arr.length - 1 && <Divider />}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'language' && (
        <div className="fade-in">
          <TopBar title={t("Language")} />
          <p style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '1px', marginBottom: '8px', marginLeft: '12px' }}>
            {t("REPORT TRANSLATION LOCALES")}
          </p>
          <div className="glass-card" style={{ borderRadius: '24px', padding: '20px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[
                { id: 'English', label: t('English') },
                { id: 'Telugu', label: t('Telugu') },
                { id: 'Hindi', label: t('Hindi') },
                { id: 'Spanish', label: t('Spanish') },
                { id: 'Tamil', label: t('Tamil') },
              ].map((lang, idx, arr) => (
                <React.Fragment key={lang.id}>
                  <div
                    onClick={() => {
                      setLanguage(lang.id);
                      savePreference({ language: lang.id });
                    }}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 8px',
                      cursor: 'pointer',
                      transition: 'background 0.2s',
                      borderRadius: '8px',
                    }}
                  >
                    <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--text-primary)' }}>{lang.label}</span>
                    {language === lang.id && <Check size={20} style={{ color: 'var(--primary)' }} />}
                  </div>
                  {idx < arr.length - 1 && <Divider />}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'help' && (
        <div className="fade-in">
          <TopBar title={t("Help & Support")} />
          <p style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '1px', marginBottom: '8px', marginLeft: '12px' }}>
            {t("FREQUENT CLINICAL QUESTIONS")}
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="glass-card" style={{ borderRadius: '16px', padding: '20px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 8px 0', color: 'var(--text-primary)' }}>{t("Is this app compliant with FDI numbering?")}</h4>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>{t("Yes! Both FDI and Universal numbering systems are supported. Toggle FDI mode under Preferences.")}</p>
            </div>

            <div className="glass-card" style={{ borderRadius: '16px', padding: '20px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 8px 0', color: 'var(--text-primary)' }}>{t("How is risk index formulated?")}</h4>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>{t("Apical risk indexes evaluate relative gap distance from obturation root fills to anatomical radiographic apices. Gaps exceeding 2.0mm trigger alarm status.")}</p>
            </div>
          </div>

          <p style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '1px', marginBottom: '8px', marginLeft: '12px', marginTop: '24px' }}>
            {t("SUBMIT A SUPPORT CASE")}
          </p>
          {ticketSubmitted && (
            <div style={{ marginBottom: '12px', padding: '12px', background: 'rgba(45, 106, 79, 0.1)', color: 'var(--success)', borderRadius: '10px', fontSize: '13px', fontWeight: 600 }}>
              {t("Support note recorded locally. Please contact clinic IT support for urgent clinical workstation assistance.")}
            </div>
          )}
          <div className="form-group">
            <textarea
              className="form-control"
              style={{ minHeight: '120px', resize: 'vertical', borderRadius: '16px' }}
              placeholder={t("Outline details of connection queries or radiographic analysis glitches here...")}
              value={ticketText}
              onChange={(e) => setTicketText(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', padding: '16px', borderRadius: '16px', fontSize: '16px', fontWeight: 700 }}
            disabled={!ticketText.trim()}
            onClick={() => {
              setTicketText('');
              setTicketSubmitted(true);
              setTimeout(() => setTicketSubmitted(false), 4000);
            }}
          >
            {t("Submit Ticket")}
          </button>
        </div>
      )}

      {activeTab === 'about' && (
        <div className="fade-in">
          <TopBar title={t("About")} />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '32px 0' }}>
            <span style={{ fontSize: '64px' }}>🦷</span>
            <h3 style={{ fontSize: '28px', fontWeight: 800, color: 'var(--secondary)', margin: '16px 0 4px 0' }}>EndoVision AI</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>Clinical Diagnostic Station v1.0.0</p>

            <div className="glass-card" style={{ borderRadius: '24px', padding: '20px', marginTop: '32px', textAlign: 'left', width: '100%' }}>
              <h4 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 12px 0', color: 'var(--text-primary)' }}>{t("Clinical Statement")}</h4>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0, lineHeight: '20px', textAlign: 'justify' }}>
                {t("EndoVision AI uses advanced machine learning patterns to audit rotary dental obturations. Output scores provide secondary reference recommendations and do not replace physical verification standard policies.")}
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '32px', fontSize: '14px', fontWeight: 700, color: 'var(--primary)' }}>
              <span
                style={{ cursor: 'pointer' }}
                onClick={() => setLegalDialog({
                  title: t("Terms of Service"),
                  body: "EndoVision AI is an assistive radiographic review platform intended for licensed dental professionals. Clinicians remain solely responsible for diagnostic and treatment decisions.",
                })}
              >
                {t("Terms of Service")}
              </span>
              <span
                style={{ cursor: 'pointer' }}
                onClick={() => setLegalDialog({
                  title: t("Privacy Policy"),
                  body: "Patient radiographs and clinician profile records are stored in your workstation database and authenticated with JWT tokens.",
                })}
              >
                {t("Privacy Policy")}
              </span>
              <span
                style={{ cursor: 'pointer' }}
                onClick={() => setLegalDialog({
                  title: t("FDA Regulatory Info"),
                  body: "Investigational assistive software. Automated segmentation and morphological metrics are pending clinical dataset training and validation.",
                })}
              >
                {t("FDA Regulatory Info")}
              </span>
            </div>
          </div>

          {legalDialog && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '18px' }}>
              <div className="glass-card" style={{ maxWidth: '380px', width: '100%', background: 'var(--surface-card)', textAlign: 'left' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--secondary)', marginBottom: '8px' }}>{legalDialog.title}</h3>
                <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '16px' }}>{legalDialog.body}</p>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-primary" style={{ padding: '7px 16px' }} onClick={() => setLegalDialog(null)}>
                    {t("Close")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
