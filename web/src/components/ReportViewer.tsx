import { useState } from 'react';
import { ArrowLeft, Download, Share2, Printer } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { apiService, AnalysisRecord as ApiAnalysisRecord, resolveAuthenticatedImageUrl } from '../services/api';
import { useThemeLang } from '../ThemeLangContext';
import { deriveClinicalAssessmentSummary, getAssessmentToneStyle } from '../utils/assessmentSummary';

type AnalysisRecord = ApiAnalysisRecord & {
  doctorName?: string;
  hospital?: string;
};

interface ReportViewerProps {
  reportId: number;
  history: AnalysisRecord[];
  userProfile: {
    name: string;
    hospital: string;
  };
  onNavigate: (view: string) => void;
}

const FALLBACK_XRAY_DATA_URI = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="100%" height="100%" fill="%230f172a"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="24" font-family="sans-serif" fill="%2364748b">Dental Radiograph</text></svg>`;

const getValidImgSrc = (url: string | undefined | null) => {
  return resolveAuthenticatedImageUrl(url) || FALLBACK_XRAY_DATA_URI;
};

const getOptionalImgSrc = (url: string | undefined | null): string | null => {
  return resolveAuthenticatedImageUrl(url);
};

const waitForImages = async (container: HTMLElement) => {
  const imgs = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
    })
  );
};

const formatToothLabel = (t: string | undefined) => (!t || t.includes('Auto-identified')) ? 'Pending Identification' : t;

const isExperimentalFinding = (d: { finding?: string; status?: string }) => {
  const status = (d.status || '').trim().toLowerCase();
  const finding = (d.finding || '').trim().toLowerCase();
  return (
    status === 'experimental' ||
    finding === 'separated instrument segmentation' ||
    finding.includes('experimental instrument segmentation')
  );
};

export default function ReportViewer({ reportId, history, userProfile, onNavigate }: ReportViewerProps) {
  const { t } = useThemeLang();
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isSharingPdf, setIsSharingPdf] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const recordRaw = history.find(h => h.id === reportId);
  const record = recordRaw ? { ...recordRaw, toothInfo: formatToothLabel(recordRaw.toothInfo) } : undefined;

  if (!record) {
    return (
      <div className="glass-card" style={{ padding: '40px', textAlign: 'center' }}>
        <h3 style={{ color: '#d90429', marginBottom: '16px' }}>Report Not Found</h3>
        <p style={{ color: '#64748b', marginBottom: '24px' }}>The requested diagnostic record does not exist or has been cleared.</p>
        <button className="btn btn-primary" onClick={() => onNavigate('dashboard')}>
          Back to Dashboard
        </button>
      </div>
    );
  }

  const clinicalFindings = (record.diagnoses || []).filter(d => !isExperimentalFinding(d));
  const assessment = deriveClinicalAssessmentSummary(record);
  const { isFailed, isPending } = assessment;
  const isHighRisk = !isFailed && !isPending && record.riskLevel === 'High';
  const isMediumRisk =
    !isFailed && !isPending && (record.riskLevel === 'Medium' || record.riskLevel === 'Moderate');

  const expSeg = record.experimentalSegmentation || null;
  const imageQuality = record.imageQuality || expSeg?.imageQuality || null;
  const overlaySrc = getOptionalImgSrc(record.overlayUrl || expSeg?.overlayUrl || null);
  const originalImgSrc = getValidImgSrc(record.imageUrl);
  const rawMaxProb =
    typeof record.maxProbability === 'number' ? record.maxProbability : expSeg?.maxProbability;
  const maxProbabilityPct =
    typeof rawMaxProb === 'number'
      ? `${Math.min(100, Math.max(0, rawMaxProb * 100)).toFixed(2)}%`
      : null;
  const hasExperimentalSeg = Boolean(overlaySrc || maxProbabilityPct !== null || expSeg);
  const hasCompletedExperimentalSeg = !isFailed && Boolean(overlaySrc || expSeg?.status === 'Experimental');
  const showExperimentalSection = hasExperimentalSeg || Boolean(imageQuality);
  const hasIdentifiedTooth = Boolean(record.toothInfo && record.toothInfo !== 'Pending Identification');

  const statusBadgeLabel = isFailed
    ? 'Analysis Failed'
    : hasCompletedExperimentalSeg && isPending
      ? 'AI Analysis Complete (Experimental)'
      : isPending
        ? assessment.analysisStatus
        : isHighRisk
          ? 'HIGH RISK'
          : isMediumRisk
            ? 'MODERATE'
            : 'NORMAL';
  const statusBadgeBg =
    isFailed || isHighRisk
      ? '#fee2e2'
      : hasCompletedExperimentalSeg && isPending
        ? '#eff6ff'
        : isPending
          ? '#dcfce7'
          : isMediumRisk
            ? '#fef3c7'
            : '#dcfce7';
  const statusBadgeColor =
    isFailed || isHighRisk
      ? '#b91c1c'
      : hasCompletedExperimentalSeg && isPending
        ? '#1e3a8a'
        : isPending
          ? '#15803d'
          : isMediumRisk
            ? '#b45309'
            : '#15803d';
  const statusBadgeBorder =
    isFailed || isHighRisk
      ? '1px solid #fecaca'
      : hasCompletedExperimentalSeg && isPending
        ? '1px solid #bfdbfe'
        : isPending
          ? '1px solid #bbf7d0'
          : isMediumRisk
            ? '1px solid #fcd34d'
            : '1px solid #bbf7d0';

  const aiPipelineStatusText = isFailed
    ? 'Analysis Failed'
    : hasCompletedExperimentalSeg
      ? 'AI Analysis Complete (Experimental)'
      : assessment.analysisStatus;
  const demographicsQualityText = imageQuality
    ? `${imageQuality.rating} (${imageQuality.resolution})`
    : 'Unavailable (Source Missing)';
  const segModelText = expSeg?.model || (hasExperimentalSeg ? 'UNet (Experimental)' : 'Not Available');
  const segTargetText = expSeg?.target || 'Not Available';
  const maskPixelCountText =
    typeof expSeg?.maskPixels === 'number' ? `${expSeg.maskPixels} pixels` : 'Not Available';
  const modelInputResolutionText =
    typeof expSeg?.inputSize === 'number' ? `${expSeg.inputSize} × ${expSeg.inputSize}` : 'Not Available';

  const createPdfReport = async (): Promise<{ pdf: jsPDF; file: File; fileName: string } | null> => {
    const element = document.getElementById('clinical-report-content');
    if (!element) return null;

    const originalStyle = element.style.cssText;
    element.style.padding = '40px';
    element.style.background = '#ffffff';

    try {
      await waitForImages(element);
      const canvas = await html2canvas(element, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
      const imgData = canvas.toDataURL('image/jpeg', 1.0);

      // A4 dimensions in mm: 210 x 297
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = 210;
      const pageHeight = 297;
      const renderedHeight = (canvas.height * pdfWidth) / canvas.width;
      const drawWidth = renderedHeight > pageHeight ? (pdfWidth * pageHeight) / renderedHeight : pdfWidth;
      const drawHeight = renderedHeight > pageHeight ? pageHeight : renderedHeight;
      const offsetX = (pdfWidth - drawWidth) / 2;

      pdf.addImage(imgData, 'JPEG', offsetX, 0, drawWidth, drawHeight);

      const safePatientId = record.patientId.replace(/[^a-z0-9]/gi, '_');
      const fileName = `EndoVision_AI_Report_${safePatientId}_${record.id}.pdf`;
      const pdfBlob = pdf.output('blob');
      const file = new File([pdfBlob], fileName, { type: 'application/pdf' });
      return { pdf, file, fileName };
    } finally {
      element.style.cssText = originalStyle;
    }
  };

  const handleDownloadPDF = async () => {
    setIsGeneratingPdf(true);
    setShareNotice(null);
    try {
      const generated = await createPdfReport();
      if (!generated) return;
      generated.pdf.save(generated.fileName);
    } catch (error) {
      console.error('PDF generation failed', error);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleShare = async () => {
    setIsSharingPdf(true);
    setShareNotice(null);
    try {
      const generated = await createPdfReport();
      if (!generated) return;

      const { pdf, file, fileName } = generated;
      const canShareFiles =
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: `EndoVision AI Report - Patient #${record.patientId}`,
            text: `EndoVision AI Diagnostic Report for Patient #${record.patientId}${hasIdentifiedTooth ? ` (${record.toothInfo})` : ''}`,
          });
          return;
        } catch (err: any) {
          if (err && err.name === 'AbortError') {
            return;
          }
          // Fall through to Download PDF fallback if file share fails on platform/browser
        }
      }

      // Download PDF fallback when browser/OS does not support Web Share with PDF files
      pdf.save(fileName);
      setShareNotice(
        t('PDF file sharing is not supported by this browser. The report PDF was downloaded instead so you can attach it directly.')
      );
      setTimeout(() => setShareNotice(null), 6000);
    } catch (error) {
      console.error('PDF share failed', error);
      alert('Failed to prepare PDF for sharing. Please try again.');
    } finally {
      setIsSharingPdf(false);
    }
  };

  return (
    <div style={{ maxWidth: '820px', margin: '0 auto', width: '100%', overflowX: 'auto' }}>
      {/* Top action header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
        <button
          className="btn btn-secondary"
          style={{ padding: '6px 12px', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '6px' }}
          onClick={() => onNavigate('dashboard')}
        >
          <ArrowLeft size={14} /> {t("Back")}
        </button>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            className="btn btn-secondary"
            style={{ padding: '6px 12px', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '6px' }}
            onClick={() => window.open(apiService.getReportPrintUrl(record.id), '_blank')}
          >
            <Printer size={14} /> {t("Print View")}
          </button>

          <button
            className="btn btn-secondary"
            style={{ padding: '6px 12px', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '6px' }}
            onClick={handleShare}
            disabled={isSharingPdf || isGeneratingPdf}
          >
            <Share2 size={14} /> {isSharingPdf ? t('Preparing PDF...') : t("Share")}
          </button>

          <button
            className="btn btn-primary"
            style={{ padding: '6px 12px', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '6px' }}
            onClick={handleDownloadPDF}
            disabled={isGeneratingPdf || isSharingPdf}
          >
            <Download size={14} /> {isGeneratingPdf ? t('Generating PDF...') : t('Download PDF')}
          </button>
        </div>
      </div>

      {shareNotice && (
        <div style={{ marginBottom: '16px', padding: '12px 16px', borderRadius: '10px', background: 'rgba(45, 106, 79, 0.12)', color: 'var(--primary)', fontSize: '13px', fontWeight: 600 }}>
          {shareNotice}
        </div>
      )}

      {/* Main Clinical Report Document */}
      <div
        id="clinical-report-content"
        style={{
          width: '210mm',
          minHeight: '297mm',
          maxWidth: '800px',
          margin: '0 auto',
          padding: '14mm 16mm',
          background: '#ffffff',
          boxSizing: 'border-box',
          color: '#1e293b',
          fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        <style>
          {`@page { size: A4 portrait; margin: 10mm; }`}
        </style>

        {/* 1. HOSPITAL LETTERHEAD & REPORT HEADER */}
        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #1e3a8a', paddingBottom: '16px', marginBottom: '24px' }}>
          <div>
            <h1 style={{ fontSize: '20px', fontWeight: 800, margin: 0, color: '#0f172a', textTransform: 'uppercase' }}>{record.hospital || userProfile.hospital || 'Dental Care Center'}</h1>
            <p style={{ fontSize: '12px', color: '#475569', margin: '4px 0 0 0', fontWeight: 500 }}>Department of Endodontics & Radiodiagnosis</p>
            <p style={{ fontSize: '12px', color: '#475569', margin: '2px 0 0 0', fontWeight: 500 }}>Reporting Clinician: {record.doctorName || userProfile.name}</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '14px', color: '#1e3a8a', fontWeight: 800, textTransform: 'uppercase', marginBottom: '4px' }}>EndoVision AI — Diagnostic Report</div>
            <div style={{ fontSize: '12px', color: '#475569' }}>Report ID: <strong>#RPT-{record.id}</strong></div>
            <div style={{ fontSize: '12px', color: '#475569' }}>Date: <strong>{new Date(record.createdAt).toLocaleString()}</strong></div>
          </div>
        </div>

        {/* SECTION I: PATIENT & CLINICAL DEMOGRAPHICS */}
        <div style={{ padding: '10px 14px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', marginBottom: '20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', fontSize: '11px' }}>
            <div><span style={{ color: '#64748b', fontWeight: 600, display: 'block', marginBottom: '2px' }}>Patient Name</span><span style={{ fontWeight: 700, fontSize: '12px' }}>{record.patientName || 'Registered Patient'}</span></div>
            <div><span style={{ color: '#64748b', fontWeight: 600, display: 'block', marginBottom: '2px' }}>Patient ID</span><span style={{ fontWeight: 700, fontSize: '12px' }}>#{record.patientId}</span></div>
            <div><span style={{ color: '#64748b', fontWeight: 600, display: 'block', marginBottom: '2px' }}>Age / Gender</span><span style={{ fontWeight: 700, fontSize: '12px' }}>{record.age || 'N/A'} / {record.gender || 'N/A'}</span></div>
            {hasIdentifiedTooth && (
              <div><span style={{ color: '#64748b', fontWeight: 600, display: 'block', marginBottom: '2px' }}>Target Tooth</span><span style={{ fontWeight: 700, fontSize: '12px' }}>{record.toothInfo}</span></div>
            )}
            <div><span style={{ color: '#64748b', fontWeight: 600, display: 'block', marginBottom: '2px' }}>Previous Treatment</span><span style={{ fontWeight: 700, fontSize: '12px' }}>{record.previousTreatments || 'None Reported'}</span></div>
            <div><span style={{ color: '#64748b', fontWeight: 600, display: 'block', marginBottom: '2px' }}>Image Modality</span><span style={{ fontWeight: 700, fontSize: '12px' }}>Digital Periapical Radiograph (RVG)</span></div>
            <div><span style={{ color: '#64748b', fontWeight: 600, display: 'block', marginBottom: '2px' }}>Image Quality</span><span style={{ fontWeight: 700, fontSize: '12px' }}>{demographicsQualityText}</span></div>
            <div style={hasIdentifiedTooth ? undefined : { gridColumn: 'span 2' }}>
              <span style={{ color: '#64748b', fontWeight: 600, display: 'block', marginBottom: '2px' }}>Evaluation Status</span>
              <span style={{
                fontWeight: 700,
                fontSize: '11px',
                padding: '2px 8px',
                borderRadius: '4px',
                display: 'inline-block',
                background: statusBadgeBg,
                color: statusBadgeColor,
                border: statusBadgeBorder
              }}>
                {statusBadgeLabel}
              </span>
            </div>
          </div>
        </div>

        {/* SECTION II: SIDE-BY-SIDE RADIOGRAPHIC IMAGING (ORIGINAL + RED OVERLAY) */}
        <div style={{ marginBottom: '20px' }}>
          <div style={{ fontWeight: 700, fontSize: '12px', color: '#0f172a', marginBottom: '10px', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px' }}>
            RADIOGRAPHIC SCAN &amp; SEGMENTATION VIEW
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', alignItems: 'stretch' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '12px' }}>
              <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '220px' }}>
                <img
                  src={originalImgSrc}
                  alt="Original Dental X-Ray"
                  style={{ width: 'auto', maxWidth: '100%', height: 'auto', maxHeight: '220px', objectFit: 'contain', display: 'block', borderRadius: '6px', margin: '0 auto' }}
                  crossOrigin={originalImgSrc.startsWith('http') ? 'anonymous' : undefined}
                  onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_XRAY_DATA_URI; }}
                />
              </div>
              <div style={{ fontSize: '11px', color: '#475569', marginTop: '8px', fontWeight: 600, textAlign: 'center' }}>
                Original Dental X-Ray
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '12px' }}>
              <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '220px' }}>
                {overlaySrc ? (
                  <img
                    src={overlaySrc}
                    alt="Red Segmentation Highlight Overlay"
                    style={{ width: 'auto', maxWidth: '100%', height: 'auto', maxHeight: '220px', objectFit: 'contain', display: 'block', borderRadius: '6px', margin: '0 auto' }}
                    crossOrigin={overlaySrc.startsWith('http') ? 'anonymous' : undefined}
                  />
                ) : (
                  <div style={{ fontSize: '11px', color: '#64748b', textAlign: 'center', padding: '24px 12px', fontStyle: 'italic' }}>
                    Red segmentation overlay was not generated for this scan.
                  </div>
                )}
              </div>
              <div style={{ fontSize: '11px', color: '#475569', marginTop: '8px', fontWeight: 600, textAlign: 'center' }}>
                Red Segmentation Highlight Overlay (Experimental)
              </div>
            </div>
          </div>
        </div>

        {/* SECTION III: CLINICAL RISK ASSESSMENT */}
        <div style={{ marginBottom: '20px' }}>
          <div style={{ fontWeight: 700, fontSize: '12px', color: '#0f172a', marginBottom: '8px', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px' }}>
            CLINICAL RISK ASSESSMENT
          </div>
          {assessment.isFailed || !assessment.overallRisk ? (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', padding: '12px 14px', fontSize: '11.5px', color: '#991b1b', lineHeight: '1.5' }}>
              <strong>Inference Failed:</strong> Automated ML inference could not be completed after automatic retry. No overall risk assessment was generated for this scan. Please re-run analysis from the X-Ray Auditor.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '10px 12px' }}>
                <div style={{ fontWeight: 700, fontSize: '11px', color: '#0f172a', marginBottom: '4px' }}>Overall Risk Assessment</div>
                <div style={{ fontWeight: 700, fontSize: '11px', color: getAssessmentToneStyle(assessment.overallRisk.tone).color, marginBottom: '5px' }}>
                  {assessment.overallRisk.status}
                </div>
                <div style={{ fontSize: '10.5px', color: '#475569', lineHeight: '1.45' }}>
                  {assessment.overallRisk.description}
                </div>
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '10px 12px' }}>
                <div style={{ fontWeight: 700, fontSize: '11px', color: '#0f172a', marginBottom: '4px' }}>Tooth Alignment Risk</div>
                <div style={{ fontWeight: 700, fontSize: '11px', color: getAssessmentToneStyle(assessment.toothAlignment.tone).color, marginBottom: '5px' }}>
                  {assessment.toothAlignment.status}
                </div>
                <div style={{ fontSize: '10.5px', color: '#475569', lineHeight: '1.45' }}>
                  {assessment.toothAlignment.description}
                </div>
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '10px 12px' }}>
                <div style={{ fontWeight: 700, fontSize: '11px', color: '#0f172a', marginBottom: '4px' }}>Clinical Diagnosis</div>
                <div style={{ fontWeight: 700, fontSize: '11px', color: getAssessmentToneStyle(assessment.clinicalDiagnosis.tone).color, marginBottom: '5px' }}>
                  {assessment.clinicalDiagnosis.status}
                </div>
                <div style={{ fontSize: '10.5px', color: '#475569', lineHeight: '1.45' }}>
                  {assessment.clinicalDiagnosis.description}
                </div>
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '10px 12px' }}>
                <div style={{ fontWeight: 700, fontSize: '11px', color: '#0f172a', marginBottom: '4px' }}>Procedural Risk Status</div>
                <div style={{ fontWeight: 700, fontSize: '11px', color: getAssessmentToneStyle(assessment.proceduralRisk.tone).color, marginBottom: '5px' }}>
                  {assessment.proceduralRisk.status}
                </div>
                <div style={{ fontSize: '10.5px', color: '#475569', lineHeight: '1.45' }}>
                  {assessment.proceduralRisk.description}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* SECTION IV: EXPERIMENTAL AI SEGMENTATION */}
        {showExperimentalSection && (
          <div style={{ marginBottom: '20px', padding: '12px 14px', background: '#f8fafc', border: '1px dashed #94a3b8', borderRadius: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '6px', marginBottom: '10px' }}>
              <span style={{ fontWeight: 700, fontSize: '12px', color: '#0f172a' }}>EXPERIMENTAL AI SEGMENTATION</span>
              <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#e2e8f0', color: '#334155' }}>Research Output Only</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: '6px 12px', fontSize: '11.5px', color: '#334155', lineHeight: '1.5' }}>
              <span style={{ fontWeight: 700, color: '#0f172a' }}>AI Pipeline Status:</span>
              <span>{aiPipelineStatusText}</span>

              <span style={{ fontWeight: 700, color: '#0f172a' }}>Segmentation Model:</span>
              <span>{segModelText}</span>

              <span style={{ fontWeight: 700, color: '#0f172a' }}>Segmentation Target:</span>
              <span>{segTargetText}</span>

              <span style={{ fontWeight: 700, color: '#0f172a' }}>Maximum Pixel Prediction Probability:</span>
              <span style={{ fontWeight: 700, color: '#0f172a' }}>{maxProbabilityPct || 'Not Available'}</span>

              <span style={{ fontWeight: 700, color: '#0f172a' }}>Segmented Mask Pixel Count:</span>
              <span>{maskPixelCountText}</span>

              <span style={{ fontWeight: 700, color: '#0f172a' }}>Model Input Resolution:</span>
              <span>{modelInputResolutionText}</span>

              {imageQuality && (
                <>
                  <span style={{ fontWeight: 700, color: '#0f172a' }}>Image Quality Rating:</span>
                  <span>{imageQuality.rating} ({imageQuality.exposureStatus})</span>

                  <span style={{ fontWeight: 700, color: '#0f172a' }}>Original Resolution:</span>
                  <span>{imageQuality.resolution}</span>

                  <span style={{ fontWeight: 700, color: '#0f172a' }}>Sharpness / Brightness / Contrast:</span>
                  <span>Laplacian {imageQuality.laplacianVariance.toFixed(1)} • Mean {imageQuality.brightnessMean.toFixed(1)} • Std {imageQuality.contrastStd.toFixed(1)}</span>

                  <span style={{ fontWeight: 700, color: '#0f172a' }}>Exposure Clipping:</span>
                  <span>Dark (&lt;15): {imageQuality.underexposedPercent.toFixed(1)}% • Bright (&gt;240): {imageQuality.overexposedPercent.toFixed(1)}%</span>
                </>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #e2e8f0', fontSize: '11.5px' }}>
              <span style={{ fontWeight: 700, color: '#0f172a' }}>Overall Risk Status:</span>
              {assessment.isFailed || !assessment.overallRisk ? (
                <span style={{ fontWeight: 700, fontSize: '10.5px', padding: '2px 8px', borderRadius: '999px', ...getAssessmentToneStyle('danger') }}>
                  Analysis Failed
                </span>
              ) : (
                <span style={{ fontWeight: 700, fontSize: '10.5px', padding: '2px 8px', borderRadius: '999px', ...getAssessmentToneStyle(assessment.overallRisk.tone) }}>
                  {assessment.overallRisk.status}
                </span>
              )}
            </div>

            <div
              style={{
                marginTop: '8px',
                padding: '8px 10px',
                borderRadius: '6px',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderLeft: `3px solid ${
                  assessment.isFailed || !assessment.overallRisk
                    ? '#b91c1c'
                    : getAssessmentToneStyle(assessment.overallRisk.tone).color
                }`,
                fontSize: '11px',
                lineHeight: '1.45'
              }}
            >
              <div style={{ fontWeight: 700, color: '#475569', marginBottom: '2px' }}>Identified Finding</div>
              {assessment.isFailed || !assessment.overallRisk ? (
                <div style={{ color: '#b91c1c', fontWeight: 600 }}>
                  Unavailable — Automated inference failed. Please re-run analysis or review manually.
                </div>
              ) : (
                <>
                  <div style={{ fontWeight: 700, color: getAssessmentToneStyle(assessment.overallRisk.tone).color, marginBottom: '2px' }}>
                    {assessment.overallRisk.suspectedFinding || assessment.overallRisk.status}
                  </div>
                  <div style={{ color: '#475569' }}>
                    {assessment.overallRisk.recommendedAction}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* SECTION V: DIAGNOSTIC FINDINGS (ONLY CONFIRMED CLINICAL FINDINGS) */}
        {clinicalFindings.length > 0 && (
          <div style={{ marginBottom: '24px' }}>
            <div style={{ fontWeight: 700, fontSize: '12px', color: '#0f172a', marginBottom: '8px', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px' }}>DETAILED ENDODONTIC FINDINGS</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '8px', background: '#f8fafc', borderBottom: '2px solid #cbd5e1', color: '#475569', fontWeight: 700, width: '30%' }}>Diagnostic Parameter</th>
                  <th style={{ textAlign: 'left', padding: '8px', background: '#f8fafc', borderBottom: '2px solid #cbd5e1', color: '#475569', fontWeight: 700, width: '20%' }}>Status</th>
                  <th style={{ textAlign: 'left', padding: '8px', background: '#f8fafc', borderBottom: '2px solid #cbd5e1', color: '#475569', fontWeight: 700, width: '50%' }}>Clinical Observation &amp; Recommendation</th>
                </tr>
              </thead>
              <tbody>
                {clinicalFindings.map((d, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '8px', fontWeight: 600, color: '#334155' }}>{d.finding}</td>
                    <td style={{ padding: '8px' }}>
                      <span style={{ fontWeight: 700, color: d.status === 'Optimal' || d.status === 'None' ? '#059669' : (d.status === 'Analysis Failed' || record.riskLevel === 'High' ? '#dc2626' : '#d97706') }}>
                        {d.status}
                      </span>
                    </td>
                    <td style={{ padding: '8px', color: '#475569', lineHeight: '1.4' }}>{d.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* HOSPITAL SIGN-OFF & FOOTER */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 'auto', borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
          <div style={{ fontSize: '10.5px', color: '#64748b', maxWidth: '58%' }}>
            AI-assisted experimental findings — clinical verification required.
          </div>
          <div style={{ fontSize: '11px', color: '#0f172a', fontWeight: 600 }}>
            Attending Clinician Signature: ______________________ ({record.doctorName || userProfile.name})
          </div>
        </div>
      </div>
    </div>
  );
}
