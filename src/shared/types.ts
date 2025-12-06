export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  image?: string; // base64 image data
  timestamp: number;
}

export interface LLMConfig {
  provider: 'openai' | 'claude' | 'local';
  apiKey?: string;
  anthropicApiKey?: string; // For Claude Computer Use in Guide Me mode
  model?: string;
  enableWebSearch: boolean;
  webSearchApiKey?: string;
}

export interface OverlayConfig {
  hotkey: string;
  position: 'cursor' | 'center' | 'top-right';
  width: number;
  height: number;
}

export interface ScreenCaptureRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

