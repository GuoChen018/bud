import Tesseract from 'tesseract.js';
import screenshot from 'screenshot-desktop';
// Note: opencv.js requires special setup in Node.js - we'll use a simpler approach
// For now, we'll focus on the OCR pipeline which works immediately

let ocrWorker: Tesseract.Worker | null = null;

/**
 * Initialize the OCR worker
 */
export async function initVisionDetection(): Promise<void> {
  console.log('🔧 Initializing vision detection (OCR)...');
  try {
    ocrWorker = await Tesseract.createWorker('eng');
    console.log('✅ Vision detection initialized');
  } catch (error) {
    console.error('❌ Failed to initialize vision detection:', error);
  }
}

/**
 * Find text on screen using OCR
 * Uses Tesseract to read all text and find matching text with coordinates
 */
export async function findTextOnScreen(searchText: string): Promise<{ x: number; y: number } | null> {
  if (!ocrWorker) {
    console.warn('OCR worker not initialized, initializing now...');
    await initVisionDetection();
  }

  if (!ocrWorker) {
    console.error('Failed to initialize OCR worker');
    return null;
  }

  try {
    const startTime = Date.now();
    console.log(`🔍 OCR: Searching for text "${searchText}"...`);
    
    // Capture screenshot
    const imageBuffer = await screenshot({ format: 'png' });
    
    // Run OCR
    const result = await ocrWorker.recognize(imageBuffer);
    
    const ocrTime = Date.now() - startTime;
    console.log(`⏱️ OCR completed in ${ocrTime}ms`);
    
    // Find matching text (case-insensitive)
    const searchLower = searchText.toLowerCase();
    // Access words array - use type assertion for Tesseract.js compatibility
    const words = (result.data as any).words || [];
    for (const word of words) {
      const wordText = word.text || '';
      const wordConfidence = word.confidence || 0;
      if (wordText.toLowerCase().includes(searchLower) && wordConfidence > 60) {
        const bbox = word.bbox || {};
        const x = (bbox.x0 || 0) + ((bbox.x1 || 0) - (bbox.x0 || 0)) / 2;
        const y = (bbox.y0 || 0) + ((bbox.y1 || 0) - (bbox.y0 || 0)) / 2;
        
        // Validate coordinates are reasonable (not at 0,0)
        if (x > 10 && y > 10) {
          console.log(`✅ OCR: Found "${wordText}" at (${Math.round(x)}, ${Math.round(y)}) with ${wordConfidence}% confidence`);
          return { x, y };
        }
      }
    }
    
    console.log(`❌ OCR: Text "${searchText}" not found`);
    return null;
  } catch (error) {
    console.error('Error during OCR text search:', error);
    return null;
  }
}

/**
 * Template matching for known icons/buttons
 * Note: OpenCV.js requires complex setup in Node.js environment
 * For now, this is a placeholder that returns null
 * Can be implemented later with proper OpenCV.js setup or native modules
 */
export async function findByTemplate(templatePath: string): Promise<{ x: number; y: number } | null> {
  console.log(`⚠️ Template matching not yet implemented for: ${templatePath}`);
  // TODO: Implement OpenCV template matching
  // This requires either:
  // 1. OpenCV.js properly configured for Node.js
  // 2. Native OpenCV bindings (opencv4nodejs)
  // 3. Python bridge for OpenCV operations
  return null;
}

/**
 * Cleanup the OCR worker
 */
export async function cleanupVisionDetection(): Promise<void> {
  if (ocrWorker) {
    console.log('🧹 Cleaning up vision detection...');
    await ocrWorker.terminate();
    ocrWorker = null;
    console.log('✅ Vision detection cleaned up');
  }
}

