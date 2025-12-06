import { useState, useEffect, useRef } from 'react';
import './ScreenCapture.css';

interface ScreenCaptureProps {
  onComplete: (imageBase64: string) => void;
  onCancel: () => void;
}

export default function ScreenCapture({ onComplete, onCancel }: ScreenCaptureProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [endPos, setEndPos] = useState({ x: 0, y: 0 });
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      // Once in capture mode, any click starts dragging (no need to hold Control)
      setIsDragging(true);
      setStartPos({ x: e.clientX, y: e.clientY });
      setEndPos({ x: e.clientX, y: e.clientY });
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        setEndPos({ x: e.clientX, y: e.clientY });
      }
    };

    const handleMouseUp = async (e: MouseEvent) => {
      if (isDragging) {
        const x = Math.min(startPos.x, endPos.x);
        const y = Math.min(startPos.y, endPos.y);
        const width = Math.abs(endPos.x - startPos.x);
        const height = Math.abs(endPos.y - startPos.y);

        if (width > 10 && height > 10) {
          try {
            // Get the device pixel ratio (2x on Retina displays)
            const scale = window.devicePixelRatio || 1;
            
            // Convert client coordinates to screen coordinates, then scale for Retina
            const screenX = Math.round((x + window.screenX) * scale);
            const screenY = Math.round((y + window.screenY) * scale);
            const scaledWidth = Math.round(width * scale);
            const scaledHeight = Math.round(height * scale);
            
            const imageBase64 = await window.electronAPI.captureScreenRegion({
              x: screenX,
              y: screenY,
              width: scaledWidth,
              height: scaledHeight,
            });
            onComplete(imageBase64);
          } catch (error) {
            console.error('Capture error:', error);
            onCancel();
          }
        } else {
          onCancel();
        }
      }
      setIsDragging(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDragging, startPos, endPos, onComplete, onCancel]);

  // For rendering, we need to convert screen coordinates to viewport coordinates
  // Since the overlay is fullscreen, we can use screen coordinates directly
  const selectionBox = isDragging
    ? {
        left: Math.min(startPos.x, endPos.x),
        top: Math.min(startPos.y, endPos.y),
        width: Math.abs(endPos.x - startPos.x),
        height: Math.abs(endPos.y - startPos.y),
      }
    : null;

  return (
    <div className="screen-capture-overlay" ref={overlayRef}>
      {selectionBox && (
        <div
          className="selection-box"
          style={{
            left: `${selectionBox.left}px`,
            top: `${selectionBox.top}px`,
            width: `${selectionBox.width}px`,
            height: `${selectionBox.height}px`,
          }}
        />
      )}
    </div>
  );
}

