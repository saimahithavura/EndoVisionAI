import { useState } from 'react';
import { Bell, Check, CheckCheck, FileText, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useThemeLang } from '../ThemeLangContext';
import { AnalysisRecord, NotificationItem } from '../services/api';

interface ClinicalAlertsProps {
  notifications: NotificationItem[];
  history: AnalysisRecord[];
  onMarkRead: (id: number) => void;
  onMarkAllRead: () => void;
  onNavigate: (view: string) => void;
}

export default function ClinicalAlerts({
  notifications,
  history,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
}: ClinicalAlertsProps) {
  const { t } = useThemeLang();
  const [activeTab, setActiveTab] = useState<'all' | 'unread' | 'read'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const findMatchingScan = (text: string): AnalysisRecord | undefined => {
    const match = text.match(/Patient #([A-Za-z0-9_-]+)/i);
    if (!match) return undefined;
    const pid = match[1];
    return history.find(h => h.patientId === pid);
  };

  const filteredBySearch = notifications.filter(n => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      n.text.toLowerCase().includes(q) ||
      n.type.toLowerCase().includes(q)
    );
  });

  const unreadList = filteredBySearch.filter(n => !n.read);
  const readList = filteredBySearch.filter(n => !!n.read);

  const displayList =
    activeTab === 'unread' ? unreadList : activeTab === 'read' ? readList : filteredBySearch;

  const totalUnread = notifications.filter(n => !n.read).length;
  const totalRead = notifications.filter(n => !!n.read).length;

  return (
    <div style={{ maxWidth: '880px', margin: '0 auto', width: '100%', paddingBottom: '28px' }}>
      {/* Header & Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Bell size={19} style={{ color: 'var(--primary)' }} />
          <h2 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--secondary)', margin: 0 }}>
            {t("Clinical Alerts & Notifications")}
          </h2>
          {totalUnread > 0 && (
            <span style={{ background: 'var(--danger)', color: 'white', padding: '4px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 700 }}>
              {totalUnread} {t("Unread")}
            </span>
          )}
        </div>

        <div className="filter-tabs-container" style={{ display: 'flex', gap: '8px', background: 'var(--surface-subtle)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
          <button
            type="button"
            className={`filter-tab ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
            style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, border: 'none', cursor: 'pointer', background: activeTab === 'all' ? 'var(--surface-card)' : 'transparent', color: activeTab === 'all' ? 'var(--text-primary)' : 'var(--text-secondary)' }}
          >
            {t("All")} ({notifications.length})
          </button>
          <button
            type="button"
            className={`filter-tab ${activeTab === 'unread' ? 'active' : ''}`}
            onClick={() => setActiveTab('unread')}
            style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, border: 'none', cursor: 'pointer', background: activeTab === 'unread' ? 'var(--surface-card)' : 'transparent', color: activeTab === 'unread' ? 'var(--text-primary)' : 'var(--text-secondary)' }}
          >
            {t("Unread")} ({totalUnread})
          </button>
          <button
            type="button"
            className={`filter-tab ${activeTab === 'read' ? 'active' : ''}`}
            onClick={() => setActiveTab('read')}
            style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, border: 'none', cursor: 'pointer', background: activeTab === 'read' ? 'var(--surface-card)' : 'transparent', color: activeTab === 'read' ? 'var(--text-primary)' : 'var(--text-secondary)' }}
          >
            {t("Read")} ({totalRead})
          </button>
        </div>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="search-input form-control"
            placeholder={t("Search notifications...")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ padding: '8px 14px', fontSize: '13px', width: '220px' }}
          />
          {totalUnread > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-secondary-action"
              onClick={onMarkAllRead}
              style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CheckCheck size={16} /> {t("Mark All as Read")}
            </button>
          )}
        </div>
      </div>

      {/* Notifications List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {displayList.length === 0 ? (
          <div className="glass-card empty-state-card" style={{ padding: '48px 24px', textAlign: 'center' }}>
            <p style={{ fontSize: '15px', color: 'var(--text-secondary)', fontWeight: 500 }}>
              {activeTab === 'unread'
                ? t("You're all caught up! No unread clinical alerts.")
                : activeTab === 'read'
                ? t("No read notifications yet.")
                : t("No notifications found.")}
            </p>
          </div>
        ) : (
          displayList.map(item => {
            const isRead = !!item.read;
            const isWarning = item.type === 'warning';
            const isSuccess = item.type === 'success';
            const accentColor = isWarning ? '#ef4444' : isSuccess ? '#10b981' : '#3b82f6';
            const TypeIcon = isWarning ? AlertTriangle : isSuccess ? CheckCircle2 : Info;
            const matchingScan = findMatchingScan(item.text);

            return (
              <div
                key={item.id}
                className="glass-card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  padding: '12px 16px',
                  borderLeft: !isRead ? `3px solid ${accentColor}` : undefined,
                  opacity: isRead ? 0.8 : 1,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flex: 1, minWidth: '220px' }}>
                  <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: `${accentColor}18`, color: accentColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <TypeIcon size={17} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px', flexWrap: 'wrap' }}>
                      <span style={{ background: `${accentColor}18`, color: accentColor, padding: '2px 8px', borderRadius: '6px', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase' }}>
                        {isWarning ? t('Risk Alert') : isSuccess ? t('Validated') : t('System Info')}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        {item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}
                      </span>
                      {!isRead && (
                        <span style={{ fontSize: '10px', fontWeight: 700, color: accentColor }}>
                          ● {t("Unread")}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: isRead ? 500 : 700, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                      {item.text}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', flexShrink: 0, flexWrap: 'wrap' }}>
                  {!isRead && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => onMarkRead(item.id)}
                      style={{ padding: '8px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Check size={14} /> {t("Mark as Read")}
                    </button>
                  )}
                  {matchingScan && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        if (!isRead) onMarkRead(item.id);
                        onNavigate(`report-${matchingScan.id}`);
                      }}
                      style={{ padding: '8px 14px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      <FileText size={14} /> {t("View Report")}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
