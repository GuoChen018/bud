import { useState, useEffect } from 'react';
import './GuideCursor.css';

export default function GuideCursor() {
  const [message, setMessage] = useState<string>('Preparing guidance...');
  const [isVisible, setIsVisible] = useState<boolean>(true);
  const [stepInfo, setStepInfo] = useState<string>('');
  // Initialize position at center of screen to avoid cursor shifting from top-left
  const [position, setPosition] = useState<{ x: number; y: number }>(() => ({
    x: Math.round(window.innerWidth / 2),
    y: Math.round(window.innerHeight / 2)
  }));

  useEffect(() => {
    // Listen for position + message updates from main process
    const handleUpdatePosition = (_event: any, data: { x: number; y: number; message: string; stepInfo?: string }) => {
      setPosition({ x: data.x, y: data.y });
      setMessage(data.message);
      if (data.stepInfo) {
        setStepInfo(data.stepInfo);
      }
      setIsVisible(true);
    };

    // Listen for message-only updates from main process (legacy)
    const handleUpdateMessage = (_event: any, data: string | { message: string; stepInfo?: string }) => {
      if (typeof data === 'string') {
        setMessage(data);
      } else {
        setMessage(data.message);
        if (data.stepInfo) {
          setStepInfo(data.stepInfo);
        }
      }
      setIsVisible(true);
    };

    // Register IPC listeners
    const cleanupPosition = window.electronAPI?.onUpdateCursorPosition?.(handleUpdatePosition);
    const cleanupMessage = window.electronAPI?.onUpdateCursorMessage?.(handleUpdateMessage);
    
    return () => {
      cleanupPosition?.();
      cleanupMessage?.();
    };
  }, []);

  const handleNext = () => {
    if (window.electronAPI?.skipStep) {
      window.electronAPI.skipStep();
    }
  };

  const handleExit = () => {
    if (window.electronAPI?.stopGuidance) {
      window.electronAPI.stopGuidance();
    }
  };

  // Toggle click-through when mouse enters/leaves the interactive area
  const handleMouseEnter = () => {
    window.electronAPI?.guideCursorMouseEnter?.();
  };

  const handleMouseLeave = () => {
    window.electronAPI?.guideCursorMouseLeave?.();
  };

  if (!isVisible) {
    return null;
  }

  // Hide buttons during loading/detecting states
  const isLoading = message.includes('Preparing') || 
                    message.includes('Finding') || 
                    message.includes('Detecting') || 
                    message.includes('Analyzing');

  // Calculate if tooltip should flip to the left side
  const tooltipWidth = 340; // Approximate width of the tooltip
  const cursorOffset = 24;
  const screenWidth = window.innerWidth;
  const wouldOverflowRight = position.x + cursorOffset + tooltipWidth > screenWidth - 20;
  
  // Also check vertical overflow
  const tooltipHeight = 200; // Approximate max height
  const screenHeight = window.innerHeight;
  const wouldOverflowBottom = position.y + 8 + tooltipHeight > screenHeight - 20;

  return (
    <div className="guide-cursor-container">
      {/* Custom cursor pointer - from Figma */}
      <div 
        className="guide-cursor-pointer"
        style={{
          left: `${position.x}px`,
          top: `${position.y}px`
        }}
      >
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <filter id="filter0_d_1005_3937" x="0" y="0" width="25.7363" height="25.4858" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
              <feFlood floodOpacity="0" result="BackgroundImageFix"/>
              <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
              <feOffset dy="1"/>
              <feGaussianBlur stdDeviation="1"/>
              <feComposite in2="hardAlpha" operator="out"/>
              <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.08 0"/>
              <feBlend mode="normal" in2="BackgroundImageFix" result="effect1_dropShadow_1005_3937"/>
              <feBlend mode="normal" in="SourceGraphic" in2="effect1_dropShadow_1005_3937" result="shape"/>
            </filter>
          </defs>
          <g filter="url(#filter0_d_1005_3937)">
            <path d="M10.088 19.8563L4.08274 4.34995C3.77266 3.54928 4.5613 2.76063 5.37205 3.06064L21.0735 8.87084C21.9083 9.17977 21.9539 10.333 21.146 10.7058L15.1625 13.4667C14.9452 13.567 14.7712 13.741 14.672 13.9572L11.9403 19.9115C11.5715 20.7154 10.4074 20.6807 10.088 19.8563Z" fill="#1570EF"/>
            <path d="M3.14459 4.70634C2.52491 3.1053 4.10187 1.52841 5.72304 2.12789L21.4248 7.9381C23.0944 8.5559 23.1858 10.8623 21.5705 11.6082L15.5863 14.3691L12.8553 20.3234C12.1176 21.9313 9.78852 21.862 9.14991 20.213L3.14459 4.70634Z" stroke="white" strokeWidth="2"/>
          </g>
        </svg>
      </div>

      {/* Message bubble with controls - flips to left side if would overflow right */}
      <div 
        className={`guide-message-bubble ${isLoading ? 'loading' : ''} ${wouldOverflowRight ? 'flip-left' : ''}`}
        style={{
          left: wouldOverflowRight 
            ? `${position.x - tooltipWidth - 8}px` 
            : `${position.x + cursorOffset}px`,
          top: wouldOverflowBottom 
            ? `${position.y - tooltipHeight + 40}px` 
            : `${position.y + 8}px`
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        {/* Only show step info when not in loading state */}
        {stepInfo && !isLoading && (
          <div className="bubble-step-info">{stepInfo}</div>
        )}
        <div className="bubble-content">
          {message}
        </div>
        
        {!isLoading && (
          <div className="bubble-actions">
            {/* Hide Next button on last step - parse "Step X of Y" format */}
            {(() => {
              const match = stepInfo.match(/Step\s+(\d+)\s+of\s+(\d+)/i);
              if (!match) return null; // Don't show Next if we can't parse step info
              const currentStep = parseInt(match[1]);
              const totalSteps = parseInt(match[2]);
              const isLastStep = currentStep >= totalSteps;
              return !isLastStep ? (
                <button className="bubble-btn bubble-btn-next" onClick={handleNext}>
                  Next →
                </button>
              ) : null;
            })()}
            <button className="bubble-btn bubble-btn-exit" onClick={handleExit}>
              {(() => {
                const match = stepInfo.match(/Step\s+(\d+)\s+of\s+(\d+)/i);
                return match && parseInt(match[1]) >= parseInt(match[2]) ? 'Done' : 'Exit';
              })()}
            </button>
          </div>
        )}
        
        <div className="bubble-arrow"></div>
      </div>
    </div>
  );
}

