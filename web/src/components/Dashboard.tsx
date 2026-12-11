import { Activity, ShieldAlert, CheckCircle2, UploadCloud, ArrowRight } from 'lucide-react';
import { useThemeLang } from '../ThemeLangContext';
import { AnalysisRecord } from '../services/api';
import { deriveClinicalAssessmentSummary, getAssessmentToneStyle } from '../utils/assessmentSummary';

interface DashboardProps {
  userProfile: {
    name: string;
    hospital: string;
    specialization: string;
  };
  history: AnalysisRecord[];
  onNavigate: (view: string) => void;
  onSelectReport: (id: number) => void;
}

export default function Dashboard({ userProfile, history, onNavigate, onSelectReport }: DashboardProps) {
  const { t } = useThemeLang();

  // Calculate counters strictly from completed analyses with actual stored mask results
  // (excluding failed, incomplete, and seeded/placeholder records).
  const completedScans = history.filter((record) => {
    const summary = deriveClinicalAssessmentSummary(record);
    return !summary.isFailed && typeof record.experimentalSegmentation?.maskPixels === 'number';
  });

  const distinctPatientKeys = new Set(
    completedScans.map((record) => {
      const pid = (record.patientId || '').trim().toLowerCase();
      if (pid) return `id:${pid}`;
      const pname = (record.patientName || '').trim().toLowerCase();
      if (pname) return `name:${pname}`;
      return `row:${record.id}`;
    })
  );

  const patientsScannedCount = distinctPatientKeys.size;
  const riskCasesCount = completedScans.filter(
    (record) => (record.experimentalSegmentation?.maskPixels ?? 0) > 0
  ).length;
  const routineCasesCount = completedScans.filter(
    (record) => record.experimentalSegmentation?.maskPixels === 0
  ).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', fontWeight: 500 }}>
            {t("Hello, ")}<strong style={{ color: 'var(--text-primary)' }}>{userProfile.name || 'Doctor'}</strong>
            {userProfile.hospital ? ` • ${userProfile.hospital}` : ''}
          </p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid-stats-3">
        <div className="glass-card stat-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '16px 18px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'rgba(45, 106, 79, 0.1)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Activity size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500, marginBottom: '2px' }}>{t("Patients Scanned")}</div>
            <div style={{ fontSize: '25px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1 }}>{patientsScannedCount}</div>
          </div>
        </div>

        <div className="glass-card stat-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '16px 18px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'rgba(217, 4, 41, 0.1)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <ShieldAlert size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500, marginBottom: '2px' }}>{t("Risk Cases")}</div>
            <div style={{ fontSize: '25px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1 }}>{riskCasesCount}</div>
          </div>
        </div>

        <div className="glass-card stat-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '16px 18px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'rgba(45, 106, 79, 0.1)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500, marginBottom: '2px' }}>{t("Standard / Routine")}</div>
            <div style={{ fontSize: '25px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1 }}>{routineCasesCount}</div>
          </div>
        </div>
      </div>

      {/* New Patient Scan Upload (full width to eliminate unused split space) */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column' }}>
        <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--secondary)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {t("NEW PATIENT SCAN UPLOAD")}
        </h3>
        <div
          style={{
            border: '2px dashed rgba(45, 106, 79, 0.3)',
            borderRadius: '12px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            padding: '20px 24px',
            background: 'rgba(45, 106, 79, 0.02)',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
          onClick={() => onNavigate('upload')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1, minWidth: '220px' }}>
            <div style={{ width: '50px', height: '50px', borderRadius: '50%', background: 'rgba(45, 106, 79, 0.1)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <UploadCloud size={26} />
            </div>
            <div>
              <h4 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>{t("Upload Dental Radiograph")}</h4>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>{t("Drag & drop radiograph or click to browse (JPG, JPEG, PNG)")}</p>
            </div>
          </div>
          <button type="button" className="btn btn-primary" style={{ padding: '9px 20px', borderRadius: '8px', fontWeight: 600 }}>
            {t("Choose X-ray")}
          </button>
        </div>
      </div>

      {/* Recent Patient Diagnostics & Queue */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--secondary)' }}>
            {t("Recent Patient Diagnostics & Queue")}
          </h3>
          <span
            style={{ fontSize: '12.5px', color: 'var(--primary)', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}
            onClick={() => onNavigate('history')}
          >
            {t("View All")} <ArrowRight size={14} />
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                <th style={{ padding: '10px 12px', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t("Patient")}</th>
                <th style={{ padding: '10px 12px', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t("Diagnostic Image")}</th>
                <th style={{ padding: '10px 12px', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t("Identified Finding")}</th>
                <th style={{ padding: '10px 12px', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t("Overall Risk Status")}</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-secondary)' }}>
                    <div style={{ marginBottom: '6px', fontWeight: 500, fontSize: '14px' }}>{t("No patient scans yet")}</div>
                    <div style={{ fontSize: '12px' }}>{t("Upload a dental radiograph to begin analysis.")}</div>
                  </td>
                </tr>
              ) : (
                history.slice(0, 5).map((record) => {
                  const row = deriveClinicalAssessmentSummary(record).historyRow;
                  const riskStyle = getAssessmentToneStyle(row.overallRiskTone);
                  const findingStyle = getAssessmentToneStyle(row.findingTone);
                  return (
                    <tr
                      key={record.id}
                      style={{ borderBottom: '1px solid rgba(0,0,0,0.05)', cursor: 'pointer', transition: 'background 0.2s ease' }}
                      onClick={() => onSelectReport(record.id)}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(0,0,0,0.02)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '13px' }}>
                          {record.patientName ? `${record.patientName} (#${record.patientId})` : `${t("Patient")} #${record.patientId}`}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>{new Date(record.createdAt).toLocaleDateString()} • {record.toothInfo}</div>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ width: '38px', height: '38px', borderRadius: '6px', background: '#1e293b', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: '9px', fontWeight: 'bold' }}>
                          XRAY
                        </div>
                      </td>
                      <td style={{ padding: '10px 12px', fontSize: '12.5px', color: row.findingTone === 'neutral' ? 'var(--text-secondary)' : findingStyle.color, fontWeight: 600 }}>
                        {t(row.identifiedFinding)}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 700,
                          ...riskStyle
                        }}>
                          {t(row.overallRiskStatus)}
                        </span>
                      </td>
                    </tr>
                  );
                })

              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
