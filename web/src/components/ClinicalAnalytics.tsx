import React, { useState, useMemo } from 'react';
import { Search, ZoomIn, Contrast, RotateCcw, AlertTriangle, X, FileText, Info } from 'lucide-react';
import { useThemeLang } from '../ThemeLangContext';
import { AnalysisRecord, resolveAuthenticatedImageUrl } from '../services/api';

const FALLBACK_XRAY_DATA_URI = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="100%" height="100%" fill="%230f172a"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="24" font-family="sans-serif" fill="%2364748b">Dental Radiograph</text></svg>`;

const getValidImgSrc = (url: string | undefined | null) => {
  return resolveAuthenticatedImageUrl(url) || FALLBACK_XRAY_DATA_URI;
};

interface ClinicalAnalyticsProps {
  history: AnalysisRecord[];
  onNavigate: (view: string) => void;
}

export default function ClinicalAnalytics({ history, onNavigate }: ClinicalAnalyticsProps) {
  const { t } = useThemeLang();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [selectedScan, setSelectedScan] = useState<AnalysisRecord | null>(null);

  const [activeTab, setActiveTab] = useState<'raw' | 'contrast' | 'overlay'>('raw');
  const [zoomLevel, setZoomLevel] = useState(1);
  const [contrastLevel, setContrastLevel] = useState(1);

  const uniquePatientIds = useMemo(() => {
    const ids: string[] = [];
    history.forEach(h => {
      if (h.patientId && !ids.includes(h.patientId)) ids.push(h.patientId);
    });
    return ids.slice(0, 6);
  }, [history]);

  const runSearch = (rawQuery: string) => {
    const normalized = rawQuery.trim().replace(/^#?(PT-)?/i, '');
    if (!normalized) return;
    setActiveSearch(normalized);

    const matches = history.filter(
      h =>
        h.patientId.toLowerCase() === normalized.toLowerCase() ||
        h.patientId.replace(/^#?(PT-)?/i, '').toLowerCase() === normalized.toLowerCase()
    );

    setSelectedScan(matches.length > 0 ? matches[0] : null);
  };

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    runSearch(searchQuery);
  };

  const handleClear = () => {
    setSearchQuery('');
    setActiveSearch('');
    setSelectedScan(null);
  };

  const matchingScans = useMemo(() => {
    if (!activeSearch) return [];
    return history.filter(
      h =>
        h.patientId.toLowerCase() === activeSearch.toLowerCase() ||
        h.patientId.replace(/^#?(PT-)?/i, '').toLowerCase() === activeSearch.toLowerCase()
    );
  }, [activeSearch, history]);

  // Convert FDI or Universal tooth string into Universal 1..32 index for chart display
  const extractToothNum = (info: string): number | null => {
    if (!info) return null;
    const match = info.match(/\d+/);
    if (!match) return null;
    const num = parseInt(match[0], 10);
    if (num >= 1 && num <= 32) return num;
    // Map FDI quadrant notation (11-48) to Universal 1-32
    const fdiToUniversal: Record<number, number> = {
      18: 1, 17: 2, 16: 3, 15: 4, 14: 5, 13: 6, 12: 7, 11: 8,
      21: 9, 22: 10, 23: 11, 24: 12, 25: 13, 26: 14, 27: 15, 28: 16,
      38: 17, 37: 18, 36: 19, 35: 20, 34: 21, 33: 22, 32: 23, 31: 24,
      41: 25, 42: 26, 43: 27, 44: 28, 45: 29, 46: 30, 47: 31, 48: 32,
    };
    return fdiToUniversal[num] ?? null;
  };

  const getToothStyle = (toothNum: number, isSelected: boolean) => {
    const targetScan = matchingScans.find(s => extractToothNum(s.toothInfo) === toothNum);
    if (!targetScan) {
      return {
        border: '1px solid var(--border-subtle)',
        background: 'var(--surface-subtle)',
        color: 'var(--text-secondary)',
        fontWeight: 'normal',
        boxShadow: 'none',
      };
    }

    if (targetScan.riskLevel === 'Pending' || targetScan.badgeText === 'Analysis Failed' || targetScan.badgeText === 'Clinical Diagnosis Pending' || targetScan.badgeText === 'Experimental Instrument Segmentation') {
      return {
        background: '#64748b',
        border: '2px solid #475569',
        color: '#ffffff',
        fontWeight: '700',
        boxShadow: isSelected ? '0 0 12px 4px rgba(100, 116, 139, 0.5)' : 'none',
      };
    }

    if (targetScan.riskLevel === 'High' || !targetScan.isCorrect) {
      return {
        background: '#ef4444',
        border: '2px solid #b91c1c',
        color: '#ffffff',
        fontWeight: '700',
        boxShadow: isSelected ? '0 0 12px 4px rgba(239, 68, 68, 0.6)' : 'none',
      };
    } else if (targetScan.riskLevel === 'Medium' || targetScan.riskLevel === 'Moderate') {
      return {
        background: '#f97316',
        border: '2px solid #c2410c',
        color: '#ffffff',
        fontWeight: '700',
        boxShadow: isSelected ? '0 0 12px 4px rgba(249, 115, 22, 0.6)' : 'none',
      };
    } else {
      return {
        background: '#22c55e',
        border: '2px solid #15803d',
        color: '#ffffff',
        fontWeight: '700',
        boxShadow: isSelected ? '0 0 12px 4px rgba(34, 197, 94, 0.6)' : 'none',
      };
    }
  };

  const patientTeeth = useMemo(() => {
    const set = new Set<number>();
    matchingScans.forEach(s => {
      const num = extractToothNum(s.toothInfo);
      if (num !== null) set.add(num);
    });
    return set;
  }, [matchingScans]);

  const selectedToothNum = selectedScan ? extractToothNum(selectedScan.toothInfo) : null;

  const upperTeeth = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  const upperLabels = ['U8', 'U7', 'U6', 'U5', 'U4', 'U3', 'U2', 'U1', 'U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U8'];
  const lowerTeeth = [32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17];
  const lowerLabels = ['L8', 'L7', 'L6', 'L5', 'L4', 'L3', 'L2', 'L1', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8'];

  const handleZoom = () => setZoomLevel(prev => (prev >= 2 ? 1 : prev + 0.5));
  const handleContrast = () => setContrastLevel(prev => (prev >= 2 ? 1 : prev + 0.5));
  const handleReset = () => {
    setZoomLevel(1);
    setContrastLevel(1);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', paddingBottom: '28px' }}>
      {/* Search Bar */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '14px 18px' }}>
        <form onSubmit={handleSearch} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
          <div style={{ display: 'flex', flex: 1, minWidth: '200px', alignItems: 'center', background: 'var(--surface-subtle)', borderRadius: '10px', padding: '8px 12px', border: '1px solid var(--border-subtle)' }}>
            <Search size={15} style={{ color: 'var(--text-secondary)', marginRight: '8px' }} />
            <input
              type="text"
              placeholder={t("Enter Patient ID (e.g., 8210, 7942, 8103)...")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ border: 'none', background: 'transparent', outline: 'none', width: '100%', fontSize: '12.5px', fontWeight: 500, color: 'var(--text-primary)' }}
            />
          </div>
          <button type="submit" className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '12.5px' }}>
            {t("Search Patient")}
          </button>
          {activeSearch && (
            <button type="button" onClick={handleClear} className="btn btn-secondary btn-history-action" style={{ padding: '10px 16px', fontSize: '14px', color: 'var(--danger)' }}>
              <X size={16} /> {t("Clear")}
            </button>
          )}
        </form>

        {uniquePatientIds.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>{t("Recent Patient IDs:")}</span>
            {uniquePatientIds.map(pid => (
              <button
                key={pid}
                type="button"
                onClick={() => {
                  setSearchQuery(pid);
                  runSearch(pid);
                }}
                style={{
                  padding: '4px 10px',
                  borderRadius: '16px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: '1px solid var(--border-subtle)',
                  background: activeSearch === pid ? 'var(--primary)' : 'var(--surface-subtle)',
                  color: activeSearch === pid ? '#ffffff' : 'var(--text-primary)',
                }}
              >
                #{pid}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* State 1: Idle */}
      {!activeSearch && (
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '260px', textAlign: 'center', color: 'var(--text-secondary)' }}>
          <Search size={38} style={{ marginBottom: '12px', opacity: 0.25 }} />
          <p style={{ fontSize: '13px', maxWidth: '380px', lineHeight: 1.55 }}>
            {t("Enter a Patient ID above to load longitudinal dental charts, historical scans, and radiographic analysis from your account records.")}
          </p>
        </div>
      )}

      {/* State 2: Not Found */}
      {activeSearch && matchingScans.length === 0 && (
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '340px', textAlign: 'center', color: 'var(--danger)' }}>
          <AlertTriangle size={48} style={{ marginBottom: '16px', opacity: 0.6 }} />
          <h2 style={{ fontSize: '22px', fontWeight: 700 }}>{t("Patient ID Not Found")}</h2>
          <p style={{ fontSize: '14px', marginTop: '8px', color: 'var(--text-secondary)' }}>
            {t("No records match the ID:")} #{activeSearch}
          </p>
        </div>
      )}

      {/* State 3: Patient Found */}
      {activeSearch && matchingScans.length > 0 && selectedScan && (
        <>
          <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
              <h2 style={{ fontSize: '15.5px', fontWeight: 700, color: 'var(--secondary)' }}>
                {selectedScan.patientName || t('Patient')} (ID: #{selectedScan.patientId})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate(`report-${selectedScan.id}`)}
                className="btn btn-secondary"
                style={{ padding: '8px 16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <FileText size={16} /> {t("View Diagnostic Report")}
              </button>
            </div>

            <div className="grid-2-col">
              {/* Interactive Dental Chart */}
              <div style={{ background: 'var(--surface-subtle)', borderRadius: '16px', padding: '20px', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', overflowX: 'auto' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--secondary)', marginBottom: '20px' }}>
                  {t("INTERACTIVE DENTAL CHART")}
                </h3>

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '20px', alignItems: 'center', justifyContent: 'center', minWidth: '420px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>{t("Upper Jaw")}</span>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {upperTeeth.map((toothNum, i) => {
                        const isSelected = selectedToothNum === toothNum;
                        const hasRecord = patientTeeth.has(toothNum);
                        const style = getToothStyle(toothNum, isSelected);

                        return (
                          <div
                            key={`upper-${i}`}
                            onClick={() => {
                              if (hasRecord) {
                                const targetScan = matchingScans.find(s => extractToothNum(s.toothInfo) === toothNum);
                                if (targetScan) setSelectedScan(targetScan);
                              }
                            }}
                            style={{
                              width: '24px',
                              height: '32px',
                              borderRadius: '4px 4px 10px 10px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '10px',
                              cursor: hasRecord ? 'pointer' : 'default',
                              ...style,
                            }}
                          >
                            {upperLabels[i]}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {lowerTeeth.map((toothNum, i) => {
                        const isSelected = selectedToothNum === toothNum;
                        const hasRecord = patientTeeth.has(toothNum);
                        const style = getToothStyle(toothNum, isSelected);

                        return (
                          <div
                            key={`lower-${i}`}
                            onClick={() => {
                              if (hasRecord) {
                                const targetScan = matchingScans.find(s => extractToothNum(s.toothInfo) === toothNum);
                                if (targetScan) setSelectedScan(targetScan);
                              }
                            }}
                            style={{
                              width: '24px',
                              height: '32px',
                              borderRadius: '10px 10px 4px 4px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '10px',
                              cursor: hasRecord ? 'pointer' : 'default',
                              ...style,
                            }}
                          >
                            {lowerLabels[i]}
                          </div>
                        );
                      })}
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>{t("Lower Jaw")}</span>
                  </div>
                </div>
              </div>

              {/* Historical Scans Log */}
              <div style={{ background: 'var(--surface-subtle)', borderRadius: '16px', padding: '20px', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--secondary)', marginBottom: '16px' }}>
                  {t("HISTORICAL SCANS LOG")}
                </h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto', maxHeight: '280px' }}>
                  {matchingScans.map(scan => {
                    const isSelected = selectedScan.id === scan.id;
                    const dateStr = new Date(scan.createdAt).toLocaleDateString();
                    return (
                      <div
                        key={scan.id}
                        onClick={() => setSelectedScan(scan)}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                          padding: '14px',
                          borderRadius: '12px',
                          background: isSelected ? 'var(--primary)' : 'var(--surface-card)',
                          color: isSelected ? '#ffffff' : 'var(--text-primary)',
                          border: '1px solid var(--border-subtle)',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: '13px', fontWeight: 600 }}>
                          {dateStr} — {scan.toothInfo} • {scan.riskLevel === 'Pending' || scan.confidence == null || scan.confidence <= 0 ? t('Diagnosis Pending') : `${scan.riskLevel} (${scan.confidence}%)`}
                        </div>
                        <span style={{ fontSize: '12px', fontWeight: 700 }}>
                          {isSelected ? t('Selected') : t('View')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Scan Workspace */}
          <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h2 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '10px' }}>
              {t("SCAN DETAILS")}: #{selectedScan.id} — {selectedScan.toothInfo} ({new Date(selectedScan.createdAt).toLocaleDateString()})
            </h2>

            <div className="grid-analytics-workspace">
              {/* Image Viewer */}
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#0f172a', borderRadius: '16px', padding: '20px', color: 'white', gap: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setActiveTab('raw')}
                    style={{ background: activeTab === 'raw' ? 'var(--primary)' : 'transparent', border: '1px solid rgba(255,255,255,0.25)', padding: '6px 14px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    {t("Raw X-Ray")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('contrast')}
                    style={{ background: activeTab === 'contrast' ? 'var(--primary)' : 'transparent', border: '1px solid rgba(255,255,255,0.25)', padding: '6px 14px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    {t("High-Contrast Grayscale")}
                  </button>
                  {(selectedScan.overlayUrl || selectedScan.experimentalSegmentation?.overlayUrl) && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('overlay')}
                      style={{ background: activeTab === 'overlay' ? 'var(--primary)' : 'transparent', border: '1px solid rgba(255,255,255,0.25)', padding: '6px 14px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      {t("Experimental Overlay")}
                    </button>
                  )}
                </div>

                <div style={{ flex: 1, minHeight: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: '12px', background: '#000', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }}>
                  <img
                    src={getValidImgSrc(
                      activeTab === 'overlay'
                        ? (selectedScan.overlayUrl || selectedScan.experimentalSegmentation?.overlayUrl || selectedScan.imageUrl)
                        : selectedScan.imageUrl
                    )}
                    alt="Dental Radiograph"
                    style={{
                      maxHeight: '260px',
                      width: '100%',
                      objectFit: 'contain',
                      filter: activeTab === 'contrast' ? `contrast(${contrastLevel * 1.5}) grayscale(100%)` : `contrast(${contrastLevel})`,
                      transform: `scale(${zoomLevel})`,
                      transition: 'transform 0.3s ease, filter 0.3s ease',
                    }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = FALLBACK_XRAY_DATA_URI;
                    }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', gap: '16px' }}>
                    <button type="button" onClick={handleZoom} style={{ background: 'transparent', border: 'none', color: '#cbd5e1', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <ZoomIn size={15} /> {t("Zoom")} ({zoomLevel}x)
                    </button>
                    <button type="button" onClick={handleContrast} style={{ background: 'transparent', border: 'none', color: '#cbd5e1', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <Contrast size={15} /> {t("Contrast")} ({contrastLevel}x)
                    </button>
                    <button type="button" onClick={handleReset} style={{ background: 'transparent', border: 'none', color: '#cbd5e1', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <RotateCcw size={15} /> {t("Reset")}
                    </button>
                  </div>
                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                    {(selectedScan.overlayUrl || selectedScan.experimentalSegmentation?.overlayUrl)
                      ? t("Experimental U-Net overlay available (non-diagnostic preview).")
                      : t("AI segmentation overlay unavailable until ML weights are trained.")}
                  </span>
                </div>
              </div>

              {/* Right Column: Risk & Honest Metrics */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="analytics-card" style={{ background: 'var(--surface-subtle)', borderRadius: '16px', padding: '20px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                  <h4 style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '12px', textTransform: 'uppercase' }}>{t("RISK ANALYTICS")}</h4>
                  <div style={{
                    fontSize: '24px',
                    fontWeight: 800,
                    color: selectedScan.riskLevel === 'Pending' || selectedScan.badgeText === 'Analysis Failed'
                      ? 'var(--text-secondary)'
                      : selectedScan.riskLevel === 'High'
                        ? 'var(--danger)'
                        : selectedScan.riskLevel === 'Medium'
                          ? 'var(--warning)'
                          : 'var(--success)'
                  }}>
                    {selectedScan.badgeText === 'Analysis Failed'
                      ? 'ANALYSIS FAILED'
                      : selectedScan.riskLevel === 'Pending'
                        ? 'DIAGNOSIS PENDING'
                        : selectedScan.riskLevel.toUpperCase()}
                  </div>
                  <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '6px' }}>
                    {selectedScan.riskLevel === 'Pending' || selectedScan.confidence == null || selectedScan.confidence <= 0
                      ? t("Clinical Confidence: Pending")
                      : `${t("Confidence")}: ${selectedScan.confidence}%`}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600, marginTop: '4px' }}>
                    {selectedScan.badgeText === 'Experimental Instrument Segmentation' ? t('Clinical Diagnosis Pending') : selectedScan.badgeText}
                  </div>
                  {typeof (selectedScan.maxProbability ?? selectedScan.experimentalSegmentation?.maxProbability) === 'number' && (
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)' }}>
                      {t('Experimental Max Pixel Prob')}: {(Math.min(100, Math.max(0, Number(selectedScan.maxProbability ?? selectedScan.experimentalSegmentation?.maxProbability) * 100))).toFixed(2)}% ({t('not diagnostic confidence')})
                    </div>
                  )}
                </div>

                <div className="analytics-card" style={{ background: 'var(--surface-subtle)', borderRadius: '16px', padding: '20px', border: '1px solid var(--border-subtle)' }}>
                  <h4 style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '12px', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Info size={14} /> {t("MORPHOLOGICAL METRICS")}
                  </h4>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {t("Canal curvature angle, centerline trajectory, and working length measurements are unavailable until genuine U-Net segmentation analysis is implemented.")}
                  </p>
                </div>

                <div style={{ background: 'rgba(217, 4, 41, 0.06)', borderRadius: '16px', padding: '20px', border: '1px solid rgba(217, 4, 41, 0.2)' }}>
                  <h4 style={{ fontSize: '13px', fontWeight: 700, color: 'var(--danger)', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px', textTransform: 'uppercase' }}>
                    <AlertTriangle size={15} /> {t("CLINICAL INSIGHTS")}
                  </h4>
                  {(() => {
                    const clinicalList = (selectedScan.diagnoses || []).filter(
                      d => d.status !== 'Experimental' && !d.finding.toLowerCase().includes('separated instrument segmentation')
                    );
                    return clinicalList.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {clinicalList.map((diag, i) => (
                          <div key={i} style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--text-primary)' }}>
                            <strong style={{ color: 'var(--danger)' }}>{diag.finding}:</strong> {diag.details}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                        {t("No detailed diagnostic findings recorded for this scan.")}
                      </p>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
