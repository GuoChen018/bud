import screenshot from 'screenshot-desktop';
import sharp from 'sharp';
import { ScreenCaptureRegion } from '../shared/types';

export async function captureScreenRegion(region: ScreenCaptureRegion): Promise<string> {
  // Capture full screen
  const img = await screenshot();
  
  // Crop to region
  const cropped = await sharp(img)
    .extract({
      left: region.x,
      top: region.y,
      width: region.width,
      height: region.height,
    })
    .png()
    .toBuffer();
  
  // Convert to base64
  return cropped.toString('base64');
}

export async function captureFullScreen(): Promise<string> {
  const img = await screenshot();
  const buffer = await sharp(img).png().toBuffer();
  return buffer.toString('base64');
}

