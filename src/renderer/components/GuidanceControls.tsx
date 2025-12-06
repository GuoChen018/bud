import { useState, useEffect } from 'react';
import './GuidanceControls.css';

interface GuidanceControlsProps {
  onPause: () => void;
  onResume: () => void;
  onSkip: () => void;
  onStop: () => void;
  currentStep: number;
  totalSteps: number;
  isPaused: boolean;
}

export default function GuidanceControls({
  onPause,
  onResume,
  onSkip,
  onStop,
  currentStep,
  totalSteps,
  isPaused,
}: GuidanceControlsProps) {
  const progress = totalSteps > 0 ? ((currentStep + 1) / totalSteps) * 100 : 0;

  return (
    <div className="guidance-controls">
      {/* Progress bar */}
      <div className="guidance-progress">
        <div className="progress-bar">
          <div 
            className="progress-fill" 
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="progress-text">
          Step {currentStep + 1} of {totalSteps}
        </div>
      </div>

      {/* Control buttons */}
      <div className="guidance-buttons">
        <button
          className="guidance-btn guidance-btn-secondary"
          onClick={isPaused ? onResume : onPause}
          title={isPaused ? 'Resume' : 'Pause'}
        >
          {isPaused ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              <path d="M3 2l10 6-10 6z" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              <rect x="4" y="2" width="3" height="12" />
              <rect x="9" y="2" width="3" height="12" />
            </svg>
          )}
          {isPaused ? 'Resume' : 'Pause'}
        </button>

        <button
          className="guidance-btn guidance-btn-secondary"
          onClick={onSkip}
          title="Skip this step"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="M3 2l8 6-8 6V2zm9 0v12h2V2h-2z" />
          </svg>
          Skip
        </button>

        <button
          className="guidance-btn guidance-btn-danger"
          onClick={onStop}
          title="Exit guidance mode"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <rect x="2" y="2" width="12" height="12" />
          </svg>
          Exit
        </button>
      </div>
    </div>
  );
}

