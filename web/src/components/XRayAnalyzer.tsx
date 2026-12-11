import React, { useState, useRef } from 'react';
import { UploadCloud, CheckCircle2, AlertTriangle, RefreshCw, FileText, X } from 'lucide-react';
import { apiService, AnalysisRecord, resolveAuthenticatedImageUrl } from '../services/api';
import { useThemeLang } from '../ThemeLangContext';
import { deriveClinicalAssessmentSummary, getAssessmentToneStyle } from '../utils/assessmentSummary';

interface XRayAnalyzerProps {
  onAnalysisComplete: (record: AnalysisRecord) => void;
  onNavigate: (view: string) => void;
}

export default function XRayAnalyzer({ onAnalysisComplete, onNavigate }: XRayAnalyzerProps) {
  const [patientName, setPatientName] = useState('');
  const [patientId, setPatientId] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');

  const [previousTreatments, setPreviousTreatments] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<AnalysisRecord | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t } = useThemeLang();

  // Validate form
  const isFormValid = patientName.trim().length > 0 &&
    patientId.trim().length > 0 &&
    age.trim().length > 0 && !isNaN(Number(age)) &&
    gender.trim().length > 0 &&
    selectedImage !== null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setSelectedImage(URL.createObjectURL(file));
      setResult(null);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      setSelectedFile(file);
      setSelectedImage(URL.createObjectURL(file));
      setResult(null);
    }
  };

  const removeImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedImage(null);
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const startAnalysis = async () => {
    if (!isFormValid) return;

    setAnalyzing(true);
    setResult(null);
    setAnalysisError(null);

    // Play scanning status workflow animation
    const stages = [
      'Reading radiographic gray-scale depth...',
      'Segmenting root boundaries & apical delta...',
      'Measuring obturation density from apex...',
      'Auditing rotary path curves for ledge formations...',
      'Scanning NiTi file structural integrity...',
      'Compiling risk matrix logs...'
    ];

    let stageIdx = 0;
    setStatusText(stages[0]);
    const interval = setInterval(() => {
      stageIdx++;
      if (stageIdx < stages.length) {
        setStatusText(stages[stageIdx]);
      }
    }, 600);

    const buildFormData = async () => {
      const formData = new FormData();
      formData.append('patientName', patientName);
      formData.append('patientId', patientId);
      formData.append('age', age);
      formData.append('gender', gender);
      formData.append('previousTreatments', previousTreatments);
      formData.append('toothInfo', 'Auto-identified from X-ray');

      if (selectedFile) {
        formData.append('xray', selectedFile);
      } else if (selectedImage) {
        try {
          const response = await fetch(selectedImage);
          const blob = await response.blob();
          const file = new File([blob], 'xray_image.jpg', { type: 'image/jpeg' });
          formData.append('xray', file);
        } catch (e) {
          console.warn('Could not attach image url as file', e);
        }
      }
      return formData;
    };

    const isNonRetryableValidationError = (msg: string) =>
      /valid dental x-ray|invalid image format|corrupted file|no image provided|access token|token is invalid/i.test(msg);

    try {
      let data: AnalysisRecord;
      try {
        data = await apiService.uploadXray(await buildFormData());
      } catch (firstErr: any) {
        const firstMsg = String(firstErr?.message || '');
        if (isNonRetryableValidationError(firstMsg)) {
          throw firstErr;
        }
        setStatusText('Retrying AI inference automatically...');
        data = await apiService.uploadXray(await buildFormData());
      }
      clearInterval(interval);

      // Set final timeout for user-perceived scanning experience
      setTimeout(() => {
        setAnalyzing(false);
        const formattedResult: AnalysisRecord = {
          ...data,
          isCorrect: !!data.isCorrect,
          diagnoses: Array.isArray(data.diagnoses) ? data.diagnoses : []
        };
        setResult(formattedResult);
        onAnalysisComplete(formattedResult);
      }, 400);
    } catch (err: any) {
      clearInterval(interval);
      console.error('API error after retry, failing analysis:', err);
      setAnalyzing(false);
      setAnalysisError(err?.message || 'X-Ray analysis failed after automatic retry. Please verify the backend service is running.');
    }
  };

  const resetForm = () => {
    setPatientName('');
    setPatientId('');
    setAge('');
    setGender('');
    setPreviousTreatments('');
    setSelectedImage(null);
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setResult(null);
    setAnalysisError(null);
  };

  // Convert maximum pixel probability to percentage
  const rawMaxProb =
    typeof result?.maxProbability === 'number'
      ? result.maxProbability
      : result?.experimentalSegmentation?.maxProbability;

  const maxProbability =
    typeof rawMaxProb === 'number'
      ? Math.min(100, Math.max(0, rawMaxProb * 100))
      : null;

  const assessment = deriveClinicalAssessmentSummary(result);
  const isFailed = assessment.isFailed;
  const isPending = assessment.isPending;
  const hasExperimentalSeg = Boolean(
    result?.overlayUrl || maxProbability !== null || result?.experimentalSegmentation
  );
  const imageQuality =
    result?.imageQuality || result?.experimentalSegmentation?.imageQuality || null;

  return (
    <div style={{ maxWidth: '820px', margin: '0 auto', width: '100%' }}>
      <h2 style={{ fontSize: '19px', fontWeight: 700, color: 'var(--secondary)', marginBottom: '16px' }}>
        {t("Dental Radiograph AI Auditor")}
      </h2>

      {!result && !analyzing && !analysisError ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

          <div className="grid-2-col" style={{ alignItems: 'stretch' }}>

            {/* Left Column: File Upload card */}
            <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <h3 style={{ fontSize: '15px', color: 'var(--secondary)', marginBottom: '2px' }}>{t("1. SCAN UPLOAD")}</h3>

              <div
                className="upload-zone"
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                style={{ flex: 1 }}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  accept="image/*"
                  onChange={handleFileChange}
                />
                <UploadCloud size={48} style={{ color: 'var(--primary-light)', opacity: 0.8 }} />
                <div>
                  <p
                    style={{
                      fontWeight: 600,
                      color: 'var(--primary-light)'
                    }}
                  >
                    {t('Drag and drop dental X-ray here')}
                  </p>

                  <p
                    style={{
                      fontSize: '12px',
                      color: 'var(--text-secondary)',
                      marginTop: '4px'
                    }}
                  >
                    {t('Supports PNG or JPG/JPEG radiographic images')}
                  </p>
                </div>
                <button type="button" className="btn btn-secondary" style={{ padding: '8px 16px', fontSize: '13px' }}>
                  {t("Browse Files")}
                </button>
              </div>

              {/* Selected image preview */}
              {selectedImage && (
                <div style={{ position: 'relative', width: '100%', height: '220px', borderRadius: '16px', overflow: 'hidden', border: '1px solid rgba(0,0,0,0.1)' }}>
                  <img src={selectedImage} alt="Xray Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />

                  <button
                    type="button"
                    onClick={removeImage}
                    style={{ position: 'absolute', top: '12px', right: '12px', background: 'rgba(217,4,41,0.9)', color: 'white', border: 'none', borderRadius: '8px', padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', backdropFilter: 'blur(4px)' }}
                    title={t("Remove Image")}
                  >
                    <X size={14} /> {t("Remove Image")}
                  </button>

                  <div style={{ position: 'absolute', bottom: '12px', right: '12px', background: 'rgba(0,0,0,0.6)', color: 'white', padding: '4px 10px', fontSize: '11px', borderRadius: '4px', fontWeight: 600 }}>
                    {t("Selected")}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Patient Details Form card */}
            <div className="glass-card" style={{ display: 'flex', flexDirection: 'column' }}>
              <h3 style={{ fontSize: '15px', color: 'var(--secondary)', marginBottom: '14px' }}>{t("2. PATIENT DETAILS")}</h3>

              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label className="form-label">{t("Patient Name")}</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder={t("Enter patient name")}
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label className="form-label">{t("Patient ID")}</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder={t("Enter patient ID")}
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div className="form-group">
                  <label className="form-label">{t("Age")}</label>
                  <input
                    type="number"
                    className="form-control"
                    placeholder={t("Age")}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    min="0"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">{t("Gender")}</label>
                  <select
                    className="form-control"
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                  >
                    <option value="" disabled>{t("Select Gender")}</option>
                    <option value="Male">{t("Male")}</option>
                    <option value="Female">{t("Female")}</option>
                    <option value="Other">{t("Other")}</option>
                  </select>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '16px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                <label className="form-label">{t("Previous Treatments")}</label>
                <textarea
                  className="form-control"
                  placeholder={t("Enter previous treatments, if any")}
                  value={previousTreatments}
                  onChange={(e) => setPreviousTreatments(e.target.value)}
                  style={{ resize: 'none', flex: 1, minHeight: '80px' }}
                />
              </div>
            </div>

          </div>

          <button
            className="btn btn-primary btn-run-ai"
            style={{ width: '100%', padding: '12px', fontSize: '15px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            disabled={!isFormValid}
            onClick={startAnalysis}
          >
            ⚙️ {t("RUN AI RISK ASSESSMENT")}
          </button>
        </div>
      ) : analyzing ? (
        /* SCANNING INTERACTIVE ANIMATION SCREEN */
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '64px 32px', gap: '32px' }}>
          <div className="scan-container">
            <div className="laser-line"></div>
            <div className="grid-mesh"></div>
            {selectedImage && <img src={selectedImage} className="scan-image" alt="Scanning Tooth Target" />}
          </div>

          <div style={{ textAlign: 'center' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', fontSize: '20px', color: 'var(--secondary)' }}>
              <RefreshCw className="animate-spin" size={20} style={{ color: 'var(--primary)' }} /> {t("Run AI Radiographic Audit")}
            </h3>
            <p style={{ color: 'var(--text-secondary)', marginTop: '8px', fontSize: '14px', fontWeight: 500 }}>
              {t(statusText)}
            </p>
          </div>
        </div>
      ) : !result && analysisError ? (
        /* STANDALONE INFERENCE ERROR NOTIFICATION WITH RETRY */
        <div
          className="glass-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            border: '1px solid #fecaca',
            background: 'rgba(254, 242, 242, 0.7)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#b91c1c' }}>
            <AlertTriangle size={28} />
            <div>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>{t('Analysis Failed')}</h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#7f1d1d' }}>
                {analysisError}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={startAnalysis}>
              <RefreshCw size={16} /> {t('Retry Analysis')}
            </button>
            <button type="button" className="btn btn-secondary" onClick={resetForm}>
              {t('Upload Different Scan')}
            </button>
          </div>
        </div>
      ) : (
        /* ANALYSIS RESULT SCREEN */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="glass-card grid-analysis-result">
            {/* TOP ROW: ORIGINAL X-RAY AND RED SEGMENTATION OVERLAY */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '14px',
                gridColumn: '1 / -1'
              }}
            >
              <div className="glass-card" style={{ textAlign: 'center', padding: '14px' }}>
                <h4 style={{ marginBottom: '8px', fontSize: '14px' }}>
                  {t('Original X-Ray')}
                </h4>

                {result?.imageUrl ? (
                  <img
                    src={resolveAuthenticatedImageUrl(result.imageUrl) || result.imageUrl}
                    alt="Original dental X-ray"
                    style={{
                      width: '100%',
                      maxHeight: '280px',
                      objectFit: 'contain',
                      borderRadius: '8px'
                    }}
                  />
                ) : (
                  <p style={{ color: 'var(--text-secondary)' }}>
                    Original X-ray is not available.
                  </p>
                )}
              </div>

              <div className="glass-card" style={{ textAlign: 'center', padding: '14px' }}>
                <h4 style={{ marginBottom: '8px', fontSize: '14px' }}>
                  {t('AI Predicted Region (Experimental)')}
                </h4>

                {result?.overlayUrl ? (
                  <img
                    src={resolveAuthenticatedImageUrl(result.overlayUrl) || result.overlayUrl}
                    alt="Experimental segmentation overlay"
                    style={{
                      width: '100%',
                      maxHeight: '280px',
                      objectFit: 'contain',
                      borderRadius: '8px'
                    }}
                  />
                ) : (
                  <p style={{ color: 'var(--text-secondary)' }}>
                    Segmentation overlay is not available for this scan.
                  </p>
                )}
              </div>
            </div>

            {/* LEFT RESULT: ANALYSIS STATUS */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '14px',
                textAlign: 'center',
                borderRight: '1px solid var(--border-subtle)',
                paddingRight: '18px'
              }}
            >
              <div
                style={{
                  width: '92px',
                  height: '92px',
                  borderRadius: '50%',
                  background:
                    isFailed || !assessment.overallRisk || assessment.overallRisk.tone === 'danger'
                      ? 'rgba(217,4,41,0.12)'
                      : assessment.overallRisk.tone === 'warning'
                        ? 'rgba(217,119,6,0.14)'
                        : 'rgba(21,128,61,0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color:
                    isFailed || !assessment.overallRisk || assessment.overallRisk.tone === 'danger'
                      ? '#b91c1c'
                      : assessment.overallRisk.tone === 'warning'
                        ? '#b45309'
                        : '#15803d'
                }}
              >
                {isFailed || !assessment.overallRisk || assessment.overallRisk.tone === 'warning' || assessment.overallRisk.tone === 'danger'
                  ? <AlertTriangle size={44} />
                  : <CheckCircle2 size={44} />
                }
              </div>

              <div>
                <h3
                  style={{
                    fontSize: '17px',
                    fontWeight: 700,
                    color:
                      isFailed || !assessment.overallRisk || assessment.overallRisk.tone === 'danger'
                        ? '#b91c1c'
                        : assessment.overallRisk.tone === 'warning'
                          ? '#b45309'
                          : '#15803d'
                  }}
                >
                  {isFailed || !assessment.overallRisk
                    ? t('Analysis Failed')
                    : t(assessment.overallRisk.status)}
                </h3>

                {!isFailed && assessment.overallRisk?.suspectedFinding && (
                  <p
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 600,
                      color:
                        assessment.overallRisk.tone === 'warning'
                          ? '#b45309'
                          : assessment.overallRisk.tone === 'danger'
                            ? '#b91c1c'
                            : 'var(--text-primary)',
                      marginTop: '6px',
                      marginBottom: 0
                    }}
                  >
                    {assessment.overallRisk.status === 'Potential Risk Detected'
                      ? t(`Suspected Finding: ${assessment.overallRisk.suspectedFinding}`)
                      : t(assessment.overallRisk.suspectedFinding)}
                  </p>
                )}

                {isFailed && (
                  <p
                    style={{
                      fontSize: '13px',
                      color: '#b91c1c',
                      marginTop: '6px',
                      marginBottom: 0
                    }}
                  >
                    {t('Automated inference could not be completed')}
                  </p>
                )}

                <p
                  style={{
                    fontSize: '13px',
                    color: 'var(--text-secondary)',
                    marginTop: '6px'
                  }}
                >
                  {t('Patient Reference ID:')}{' '}
                  <strong>#{result?.patientId}</strong>
                </p>
              </div>

              {/* Maximum Pixel Prediction Probability or Clinical Confidence Card */}
              {!isPending && !isFailed && typeof result?.confidence === 'number' ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--surface-subtle)', padding: '10px 16px', borderRadius: '12px', border: '1px solid var(--border-subtle)' }}>
                  <svg width="40" height="40" viewBox="0 0 36 36">
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="#e2e8f0"
                      strokeWidth="3"
                    />
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke={result?.isCorrect ? '#15803d' : '#b91c1c'}
                      strokeDasharray={`${Math.min(100, Math.max(0, result.confidence))}, 100`}
                      strokeWidth="3"
                    />
                    <text x="18" y="22" textAnchor="middle" fontSize="9" fontWeight="bold" fill="currentColor">
                      {Math.round(result.confidence)}%
                    </text>
                  </svg>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{t("Confidence")}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{t(assessment.analysisStatus)} • {t("Risk:")} {result?.riskLevel}</div>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--surface-subtle)', padding: '12px 16px', borderRadius: '12px', border: '1px solid var(--border-subtle)', maxWidth: '100%' }}>
                  <svg width="44" height="44" viewBox="0 0 36 36" style={{ flexShrink: 0 }}>
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="#e2e8f0"
                      strokeWidth="3"
                    />
                    {maxProbability !== null && (
                      <path
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke={assessment.overallRisk?.tone === 'warning' ? '#d97706' : '#15803d'}
                        strokeDasharray={`${maxProbability}, 100`}
                        strokeWidth="3"
                      />
                    )}
                    <text x="18" y="21.5" textAnchor="middle" fontSize="8" fontWeight="bold" fill="currentColor">
                      {maxProbability !== null ? `${Math.round(maxProbability)}%` : 'N/A'}
                    </text>
                  </svg>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {t('Maximum Pixel Prediction Probability')}
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--secondary)' }}>
                      {maxProbability !== null ? `${maxProbability.toFixed(2)}%` : t('Not Available')}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      {t('Not diagnostic confidence')} • {t(assessment.analysisStatus)}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT RESULT: RADIOGRAPHIC EVALUATION METRICS */}
            <div>
              <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--secondary)', marginBottom: '12px' }}>
                {t("Radiographic Evaluation Metrics")}
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div
                  style={{
                    padding: '12px 14px',
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '10px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '7px',
                    fontSize: '12px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', paddingBottom: '6px', borderBottom: '1px solid var(--border-subtle)' }}>
                    <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{t('AI Pipeline Status')}</span>
                    <span
                      className={`badge-ui ${isFailed ? 'badge-ui-danger' : ''}`}
                      style={{
                        fontSize: '10.5px',
                        padding: '2px 8px',
                        ...(isFailed
                          ? {}
                          : hasExperimentalSeg
                            ? { background: '#eff6ff', color: '#1e3a8a', border: '1px solid #bfdbfe' }
                            : { background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1' })
                      }}
                    >
                      {isFailed
                        ? t('Analysis Failed')
                        : result?.experimentalSegmentation?.status === 'Experimental' || hasExperimentalSeg
                          ? t('AI Analysis Complete (Experimental)')
                          : t('Analysis Complete')}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Segmentation Model')}</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                      {result?.experimentalSegmentation?.model || t('Not Available')}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Segmentation Target')}</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                      {result?.experimentalSegmentation?.target || t('Not Available')}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Maximum Pixel Prediction Probability')}</span>
                    <span style={{ color: 'var(--secondary)', fontWeight: 700, textAlign: 'right' }}>
                      {maxProbability !== null ? `${maxProbability.toFixed(2)}%` : t('Not Available')}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Segmented Mask Pixel Count')}</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                      {typeof result?.experimentalSegmentation?.maskPixels === 'number'
                        ? `${result.experimentalSegmentation.maskPixels} pixels`
                        : t('Not Available')}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Model Input Resolution')}</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                      {typeof result?.experimentalSegmentation?.inputSize === 'number'
                        ? `${result.experimentalSegmentation.inputSize} × ${result.experimentalSegmentation.inputSize}`
                        : t('Not Available')}
                    </span>
                  </div>

                  {imageQuality && (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Image Quality')}</span>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                          {imageQuality.rating} ({imageQuality.exposureStatus})
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Original Resolution')}</span>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                          {imageQuality.resolution}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Sharpness / Brightness / Contrast')}</span>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                          Laplacian {imageQuality.laplacianVariance.toFixed(1)} • Mean {imageQuality.brightnessMean.toFixed(1)} • Std {imageQuality.contrastStd.toFixed(1)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{t('Exposure Clipping')}</span>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                          Dark (&lt;15): {imageQuality.underexposedPercent.toFixed(1)}% • Bright (&gt;240): {imageQuality.overexposedPercent.toFixed(1)}%
                        </span>
                      </div>
                    </>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)' }}>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 700 }}>{t('Overall Risk Status')}</span>
                    {isFailed || !assessment.overallRisk ? (
                      <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', ...getAssessmentToneStyle('danger') }}>
                        {t('Analysis Failed')}
                      </span>
                    ) : (
                      <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', ...getAssessmentToneStyle(assessment.overallRisk.tone) }}>
                        {t(assessment.overallRisk.status)}
                      </span>
                    )}
                  </div>

                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      borderLeft: `3px solid ${
                        isFailed || !assessment.overallRisk
                          ? '#b91c1c'
                          : getAssessmentToneStyle(assessment.overallRisk.tone).color
                      }`
                    }}
                  >
                    <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      {t('Identified Finding')}
                    </div>
                    {isFailed || !assessment.overallRisk ? (
                      <div style={{ fontSize: '12px', color: '#b91c1c', fontWeight: 600, lineHeight: '17px' }}>
                        {t('Unavailable — Automated inference failed. Use Retry Analysis below or perform manual radiographic evaluation.')}
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            fontSize: '13px',
                            fontWeight: 700,
                            color:
                              assessment.overallRisk.tone === 'warning'
                                ? '#b45309'
                                : assessment.overallRisk.tone === 'danger'
                                  ? '#b91c1c'
                                  : '#15803d',
                            marginBottom: '4px'
                          }}
                        >
                          {t(assessment.overallRisk.suspectedFinding || assessment.overallRisk.status)}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '17px' }}>
                          {t(assessment.overallRisk.recommendedAction)}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {Array.isArray(result?.diagnoses) && result.diagnoses.length > 0 && result.diagnoses.map((d, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '14px',
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>{d.finding}</span>
                      <span
                        className={`badge-ui ${d.status === 'Optimal' || d.status === 'None' ? 'badge-ui-success' : 'badge-ui-danger'}`}
                        style={{ fontSize: '10px', padding: '2px 8px' }}
                      >
                        {d.status}
                      </span>
                    </div>
                    <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '18px', margin: 0 }}>{d.details}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* FULL-WIDTH CLINICAL RISK ASSESSMENT SECTION (OR ERROR NOTIFICATION ON FAILURE) */}
          {isFailed || !assessment.overallRisk ? (
            <div
              className="glass-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                border: '1px solid #fecaca',
                background: 'rgba(254, 242, 242, 0.7)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#b91c1c' }}>
                  <AlertTriangle size={24} />
                  <div>
                    <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                      {t('Inference Failed After Automatic Retry')}
                    </h4>
                    <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#7f1d1d' }}>
                      {result?.diagnoses?.[0]?.details ||
                        t('Automated AI inference could not be completed for this radiograph. No overall risk assessment was generated.')}
                    </p>
                  </div>
                </div>
                <button type="button" className="btn btn-primary" onClick={startAnalysis}>
                  <RefreshCw size={16} /> {t('Retry Analysis')}
                </button>
              </div>
            </div>
          ) : (
            <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--secondary)', margin: 0, letterSpacing: '0.4px' }}>
                {t('CLINICAL RISK ASSESSMENT')}
              </h4>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                  gap: '10px'
                }}
              >
                <div
                  style={{
                    padding: '14px',
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {t('Overall Risk Assessment')}
                  </div>
                  <div>
                    <span style={{ display: 'inline-block', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', ...getAssessmentToneStyle(assessment.overallRisk.tone) }}>
                      {t(assessment.overallRisk.status)}
                    </span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '18px', margin: 0 }}>
                    {t(assessment.overallRisk.description)}
                  </p>
                </div>

                <div
                  style={{
                    padding: '14px',
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {t('Tooth Alignment Risk')}
                  </div>
                  <div>
                    <span style={{ display: 'inline-block', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', ...getAssessmentToneStyle(assessment.toothAlignment.tone) }}>
                      {t(assessment.toothAlignment.status)}
                    </span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '18px', margin: 0 }}>
                    {t(assessment.toothAlignment.description)}
                  </p>
                </div>

                <div
                  style={{
                    padding: '14px',
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {t('Clinical Diagnosis')}
                  </div>
                  <div>
                    <span style={{ display: 'inline-block', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', ...getAssessmentToneStyle(assessment.clinicalDiagnosis.tone) }}>
                      {t(assessment.clinicalDiagnosis.status)}
                    </span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '18px', margin: 0 }}>
                    {t(assessment.clinicalDiagnosis.description)}
                  </p>
                </div>

                <div
                  style={{
                    padding: '14px',
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {t('Procedural Risk Status')}
                  </div>
                  <div>
                    <span style={{ display: 'inline-block', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', ...getAssessmentToneStyle(assessment.proceduralRisk.tone) }}>
                      {t(assessment.proceduralRisk.status)}
                    </span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '18px', margin: 0 }}>
                    {t(assessment.proceduralRisk.description)}
                  </p>
                </div>
              </div>
            </div>
          )}

          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
            {t('AI-assisted experimental findings — clinical verification required.')}
          </p>

          {/* Action Row */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '16px', flexWrap: 'wrap' }}>
            <button className="btn btn-secondary" onClick={resetForm}>
              {t("Analyze Another Scan")}
            </button>
            <button className="btn btn-secondary" onClick={() => onNavigate('dashboard')}>
              {t("Back to Dashboard")}
            </button>
            <button className="btn btn-primary" onClick={() => result && onNavigate(`report-${result.id}`)}>
              <FileText size={18} /> {t("View Diagnostic Report")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
