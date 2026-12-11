import { useState } from 'react';
import { useThemeLang } from '../ThemeLangContext';
import { AppLogo } from './AppLogo';
import { ArrowRight } from 'lucide-react';
import img1 from '../../../app/src/main/res/drawable/onboarding_1_radiography.jpg';
import img2 from '../../../app/src/main/res/drawable/onboarding_2_root_canal.jpg';
import img3 from '../../../app/src/main/res/drawable/onboarding_3_ai_risk.jpg';

interface OnboardingProps {
  onComplete: () => void;
}

export default function Onboarding({ onComplete }: OnboardingProps) {
  const { t } = useThemeLang();
  const [page, setPage] = useState(0);

  const pages = [
    {
      title: 'AI-Powered Dental\nAnalysis',
      description: 'Leverage advanced machine learning to detect dental issues with high accuracy.',
      image: img1,
      imageRenderer: (src: string) => (
        <div className="onboarding-image-card">
          <img src={src} alt="AI Dental Diagnostics" />
        </div>
      )
    },
    {
      title: 'Smart X-ray\nEvaluation',
      description: 'Instantly process and evaluate X-rays to identify cavities and root canal needs.',
      image: img2,
      imageRenderer: (src: string) => (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div style={{ alignSelf: 'flex-end', marginBottom: '8px' }}>
            <div className="onboarding-badge scan-badge">
              <div className="badge-dot" /> SCANNING...
            </div>
          </div>
          <div className="onboarding-image-card" style={{ position: 'relative', flex: 1 }}>
            <img src={src} alt="X-Ray Analysis" />
            <div className="onboarding-badge" style={{ position: 'absolute', bottom: '16px', left: '16px' }}>
               🛡️ AI READY
            </div>
          </div>
        </div>
      )
    },
    {
      title: 'Improve Clinical\nAccuracy',
      description: 'Reduce diagnostic errors and provide better patient care with AI insights.',
      image: img3,
      imageRenderer: (src: string) => (
        <div className="onboarding-image-card" style={{ position: 'relative' }}>
          <img src={src} alt="Accuracy" />
          <div className="onboarding-badge" style={{ position: 'absolute', bottom: '40px', left: '10px' }}>
            🪄 99.8% Accuracy
          </div>
          <div className="onboarding-badge precision-badge" style={{ position: 'absolute', top: '20px', right: '10px' }}>
            <div className="badge-dot precision-dot" /> Precision Match
          </div>
        </div>
      )
    }
  ];

  const currentPage = pages[page];

  const handleNext = () => {
    if (page < 2) {
      setPage(page + 1);
    } else {
      localStorage.setItem('endovision_onboarded', 'true');
      onComplete();
    }
  };

  const handleSkip = () => {
    localStorage.setItem('endovision_onboarded', 'true');
    onComplete();
  };

  return (
    <div className="onboarding-wrapper">
      <div className="onboarding-container">
        {/* Top Bar */}
        <div className="onboarding-header">
          <div className="brand-section" style={{ marginBottom: 0 }}>
            <div className="brand-logo" style={{ color: 'var(--primary)' }}>
              <AppLogo size={32} />
            </div>
            <span className="brand-name">EndoVision AI</span>
          </div>
          {page < 2 ? (
            <button className="btn-skip" onClick={handleSkip}>{t('SKIP')}</button>
          ) : (
            <div style={{ width: '48px' }} />
          )}
        </div>

        {/* Content Area */}
        <div className="onboarding-content-area">
          {/* Image Content */}
          <div className="onboarding-image-area">
            {currentPage.imageRenderer(currentPage.image)}
          </div>

          {/* Text Content */}
          <div className="onboarding-text-area">
            <h1 className="onboarding-title" style={{ whiteSpace: 'pre-line' }}>{t(currentPage.title)}</h1>
            <p className="onboarding-description">{t(currentPage.description)}</p>
          </div>
        </div>

        {/* Bottom Section */}
        <div className="onboarding-bottom-section">
          {/* Pager Dots */}
          <div className="onboarding-dots">
            {[0, 1, 2].map(i => (
              <div key={i} className={`dot ${i === page ? 'active' : ''}`} />
            ))}
          </div>

          {/* Button */}
          <div className="onboarding-footer">
            <button className="btn btn-primary btn-next" onClick={handleNext}>
              {page === 2 ? t('Login') : t('Next')}
              <ArrowRight size={18} style={{ marginLeft: '8px' }} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
