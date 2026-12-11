import { AnalysisRecord } from '../services/api';

export interface ClinicalAssessmentCard {
  status: string;
  description: string;
  tone: 'info' | 'neutral' | 'danger' | 'success' | 'warning';
}

export interface OverallRiskAssessmentCard extends ClinicalAssessmentCard {
  suspectedFinding: string | null;
  recommendedAction: string;
  analysisStatus: 'Analysis Complete' | 'Analysis Failed';
}

export interface HistoryRowSummary {
  identifiedFinding: string;
  findingTone: ClinicalAssessmentCard['tone'];
  overallRiskStatus: string;
  overallRiskTone: ClinicalAssessmentCard['tone'];
  maxProbabilityText: string;
  analysisStatus: 'Completed' | 'Failed';
  analysisStatusTone: 'success' | 'danger';
  searchableText: string;
}

export interface DerivedAssessmentSummary {
  isFailed: boolean;
  isPending: boolean;
  analysisStatus: 'Analysis Complete' | 'Analysis Failed';
  maxProbabilityPct: string | null;
  overallRisk: OverallRiskAssessmentCard | null;
  toothAlignment: ClinicalAssessmentCard;
  clinicalDiagnosis: ClinicalAssessmentCard;
  proceduralRisk: ClinicalAssessmentCard;
  historyRow: HistoryRowSummary;
}

export function getAssessmentToneStyle(tone: ClinicalAssessmentCard['tone']) {
  switch (tone) {
    case 'danger':
      return { background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' };
    case 'warning':
      return { background: '#fef3c7', color: '#b45309', border: '1px solid #fcd34d' };
    case 'success':
      return { background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0' };
    case 'info':
      return { background: '#eff6ff', color: '#1e3a8a', border: '1px solid #bfdbfe' };
    case 'neutral':
    default:
      return { background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1' };
  }
}

const formatPercentFromUnit = (val: number | null | undefined): string | null => {
  if (typeof val !== 'number' || Number.isNaN(val)) return null;
  return `${Math.min(100, Math.max(0, val * 100)).toFixed(2)}%`;
};

export function deriveClinicalAssessmentSummary(
  record: Partial<AnalysisRecord> | null | undefined
): DerivedAssessmentSummary {
  const riskUpper = String(record?.riskLevel || 'Pending').toUpperCase();
  const badgeUpper = String(record?.badgeText || '').toUpperCase();

  const isFailed =
    badgeUpper === 'ANALYSIS FAILED' ||
    badgeUpper === 'AI ERROR' ||
    riskUpper === 'ANALYSIS FAILED' ||
    riskUpper === 'FAILED' ||
    riskUpper === 'ERROR';

  const isPending =
    !isFailed &&
    (riskUpper === 'PENDING' ||
      riskUpper === 'UNKNOWN' ||
      record?.confidence === null ||
      record?.confidence === undefined ||
      record.confidence <= 0 ||
      badgeUpper === 'PENDING' ||
      badgeUpper === 'CLINICAL DIAGNOSIS PENDING' ||
      badgeUpper === 'EXPERIMENTAL INSTRUMENT SEGMENTATION' ||
      badgeUpper === 'AI INTEGRATION PENDING');

  const isLowRisk =
    !isFailed &&
    !isPending &&
    (record?.riskLevel === 'Low' || record?.riskLevel === 'Normal' || record?.badgeText === 'AI Validated');
  const isHighRisk = !isFailed && !isPending && record?.riskLevel === 'High';
  const isMediumRisk =
    !isFailed && !isPending && (record?.riskLevel === 'Medium' || record?.riskLevel === 'Moderate');

  const expSeg = record?.experimentalSegmentation || null;
  const maskPixels = typeof expSeg?.maskPixels === 'number' ? expSeg.maskPixels : null;
  const regionCount = typeof expSeg?.regionCount === 'number' ? expSeg.regionCount : null;
  const largestRegionPixels = typeof expSeg?.largestRegionPixels === 'number' ? expSeg.largestRegionPixels : null;
  const coveragePct =
    typeof expSeg?.maskCoveragePercent === 'number'
      ? `${expSeg.maskCoveragePercent.toFixed(2)}%`
      : maskPixels !== null && typeof expSeg?.inputSize === 'number' && expSeg.inputSize > 0
        ? `${((100 * maskPixels) / (expSeg.inputSize * expSeg.inputSize)).toFixed(2)}%`
        : null;

  const rawMaxProb =
    typeof record?.maxProbability === 'number' ? record.maxProbability : expSeg?.maxProbability;
  const maxProbabilityPct = formatPercentFromUnit(rawMaxProb);
  const meanMaskProbPct = formatPercentFromUnit(expSeg?.meanMaskProbability);
  const toothAxis = expSeg?.toothAxis || null;

  // 0. Overall Risk Assessment (ONLY two states when inference succeeds; null on failure)
  let overallRisk: OverallRiskAssessmentCard | null = null;
  if (!isFailed) {
    if (!isPending) {
      if (isHighRisk || isMediumRisk) {
        const findingName = record?.badgeText || 'Clinical Risk Flagged';
        overallRisk = {
          status: 'Potential Risk Detected',
          description: `Suspected finding: ${findingName}.`,
          suspectedFinding: findingName,
          recommendedAction: 'Targeted clinical and radiographic evaluation recommended.',
          analysisStatus: 'Analysis Complete',
          tone: isHighRisk ? 'danger' : 'warning'
        };
      } else {
        overallRisk = {
          status: 'No Risk Signal Detected by Current Model',
          description: 'Current instrument-separation model recorded no risk signal.',
          suspectedFinding: 'No Separated Instrument Detected',
          recommendedAction: 'Routine manual radiographic review recommended for canal anatomy and non-instrument findings.',
          analysisStatus: 'Analysis Complete',
          tone: 'success'
        };
      }
    } else if ((maskPixels !== null && maskPixels > 0) || (maskPixels === null && Boolean(record?.overlayUrl || expSeg?.overlayUrl))) {
      const regionSummary =
        maskPixels !== null
          ? ` (mask: ${maskPixels} px${regionCount !== null ? `, ${regionCount} region${regionCount === 1 ? '' : 's'}` : ''})`
          : '';
      overallRisk = {
        status: 'Potential Risk Detected',
        description: 'Suspected finding: Potential Instrument Separation (region highlighted by U-Net).',
        suspectedFinding: 'Potential Instrument Separation',
        recommendedAction: `Targeted endodontic review of the highlighted region recommended${regionSummary}.`,
        analysisStatus: 'Analysis Complete',
        tone: 'warning'
      };
    } else {
      overallRisk = {
        status: 'No Risk Signal Detected by Current Model',
        description: 'No highlighted instrument-separation region detected by the current U-Net model.',
        suspectedFinding: 'No Separated Instrument Detected',
        recommendedAction: 'Manual clinical and radiographic review required for canal anatomy and non-instrument findings.',
        analysisStatus: 'Analysis Complete',
        tone: 'success'
      };
    }
  }

  // 1. Tooth Alignment Risk (does NOT override successful U-Net segmentation)
  let toothAlignment: ClinicalAssessmentCard = {
    status: 'Axis Extraction Unsuccessful',
    description: 'OpenCV PCA orientation was not recorded for this historical scan.',
    tone: 'neutral'
  };
  if (isFailed) {
    toothAlignment = {
      status: 'Axis Extraction Unsuccessful',
      description: 'Analysis failed before PCA orientation could be measured.',
      tone: 'danger'
    };
  } else if (toothAxis?.status === 'Experimental Axis Measured' && typeof toothAxis.measuredAngleDeg === 'number') {
    toothAlignment = {
      status: `Experimental Orientation: ${toothAxis.measuredAngleDeg.toFixed(2)}°`,
      description: 'Principal axis angle relative to image vertical (uncalibrated).',
      tone: 'info'
    };
  } else if (toothAxis?.status === 'Axis Extraction Unsuccessful') {
    toothAlignment = {
      status: 'Axis Extraction Unsuccessful',
      description: toothAxis.reason || 'Reliable single-tooth contour could not be isolated.',
      tone: 'neutral'
    };
  }

  // 2. Clinical Diagnosis
  let clinicalDiagnosis: ClinicalAssessmentCard = {
    status: 'Pending Validation',
    description: 'Segmentation counts were not recorded on this historical scan.',
    tone: 'neutral'
  };
  if (isFailed) {
    clinicalDiagnosis = {
      status: 'Analysis Failed',
      description: 'Inference could not be completed.',
      tone: 'danger'
    };
  } else if (!isPending) {
    clinicalDiagnosis = {
      status: `${record?.badgeText || 'Assessed'}${record?.confidence != null ? ` (${record.confidence}% Confidence)` : ''}`,
      description: 'Recorded assessment from validated model output.',
      tone: isHighRisk ? 'danger' : isMediumRisk ? 'warning' : 'success'
    };
  } else if (maskPixels !== null && maskPixels > 0) {
    const parts: string[] = ['Experimental Potential Instrument Separation'];
    if (regionCount !== null) parts.push(`Regions: ${regionCount}`);
    if (largestRegionPixels !== null) parts.push(`Largest: ${largestRegionPixels} px`);
    if (maxProbabilityPct) parts.push(`Max prob: ${maxProbabilityPct}`);
    if (meanMaskProbPct) parts.push(`Mean: ${meanMaskProbPct}`);

    clinicalDiagnosis = {
      status: 'Highlighted Region Detected',
      description: `${parts.join(' • ')}.`,
      tone: 'info'
    };
  } else if (maskPixels === 0) {
    clinicalDiagnosis = {
      status: 'No Highlighted Region Detected',
      description: `Experimental scan summary • Regions: 0 • Largest: 0 px • Max prob: ${maxProbabilityPct || 'Not Available'} • Mean: N/A.`,
      tone: 'neutral'
    };
  }

  // 3. Procedural Risk Status
  let proceduralRisk: ClinicalAssessmentCard = {
    status: 'Manual Radiographic Review Required',
    description: 'Segmentation coverage was not recorded on this historical scan.',
    tone: 'neutral'
  };
  if (isFailed) {
    proceduralRisk = {
      status: 'Unavailable',
      description: 'Could not evaluate procedural status due to inference error.',
      tone: 'danger'
    };
  } else if (!isPending) {
    proceduralRisk = {
      status: isHighRisk ? 'High Risk' : isMediumRisk ? 'Moderate Risk' : isLowRisk ? 'Normal / Low Risk' : (record?.riskLevel || 'Assessed'),
      description: 'Recorded procedural risk classification.',
      tone: isHighRisk ? 'danger' : isMediumRisk ? 'warning' : 'success'
    };
  } else if (maskPixels !== null && maskPixels > 0) {
    const pParts: string[] = [`Mask: ${maskPixels} px`];
    if (coveragePct) pParts.push(`Coverage: ${coveragePct}`);
    if (largestRegionPixels !== null) pParts.push(`Largest: ${largestRegionPixels} px`);

    proceduralRisk = {
      status: 'Highlighted Region Requires Review',
      description: `${pParts.join(' • ')}.`,
      tone: 'info'
    };
  } else if (maskPixels === 0) {
    proceduralRisk = {
      status: 'Manual Radiographic Review Required',
      description: `Mask: 0 px • Coverage: ${coveragePct || '0.00%'} • Largest: 0 px.`,
      tone: 'neutral'
    };
  }

  const analysisStatus: 'Analysis Complete' | 'Analysis Failed' = isFailed ? 'Analysis Failed' : 'Analysis Complete';

  let historyRow: HistoryRowSummary;
  if (isFailed || !overallRisk) {
    historyRow = {
      identifiedFinding: 'Failed',
      findingTone: 'danger',
      overallRiskStatus: 'Failed',
      overallRiskTone: 'danger',
      maxProbabilityText: '—',
      analysisStatus: 'Failed',
      analysisStatusTone: 'danger',
      searchableText: `${record?.patientId || ''} ${record?.patientName || ''} ${record?.toothInfo || ''} Failed`.toLowerCase()
    };
  } else {
    const isDetected = overallRisk.status === 'Potential Risk Detected';
    const identifiedFinding = isDetected
      ? overallRisk.suspectedFinding || 'Potential Instrument Separation'
      : 'No Region Highlighted';
    const maxProbabilityText =
      maxProbabilityPct ||
      (!isPending && typeof record?.confidence === 'number' ? `${record.confidence}%` : 'N/A');

    historyRow = {
      identifiedFinding,
      findingTone: isDetected ? overallRisk.tone : 'neutral',
      overallRiskStatus: overallRisk.status,
      overallRiskTone: overallRisk.tone,
      maxProbabilityText,
      analysisStatus: 'Completed',
      analysisStatusTone: 'success',
      searchableText: `${record?.patientId || ''} ${record?.patientName || ''} ${record?.toothInfo || ''} ${record?.badgeText || ''} ${identifiedFinding} ${overallRisk.status} Completed`.toLowerCase()
    };
  }

  return {
    isFailed,
    isPending,
    analysisStatus,
    maxProbabilityPct,
    overallRisk,
    toothAlignment,
    clinicalDiagnosis,
    proceduralRisk,
    historyRow
  };
}
