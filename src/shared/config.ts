import Store from 'electron-store';
import { LLMConfig, OverlayConfig } from './types';

const configStore = new Store();

export const defaultLLMConfig: LLMConfig = {
  provider: 'openai',
  model: 'gpt-4o-mini', // Much cheaper than gpt-4o!
  enableWebSearch: true,
};

export const defaultOverlayConfig: OverlayConfig = {
  hotkey: 'CommandOrControl+/',
  position: 'cursor',
  width: 240, // Matches empty input size: 200 (min) + 20 (padding) + 20 (margin)
  height: 61, // Matches empty input size: 41 (line height + padding) + 20 (container padding)
};

export function getLLMConfig(): LLMConfig {
  const stored = configStore.get('llm', {});
  return {
    ...defaultLLMConfig,
    ...(typeof stored === 'object' && stored !== null ? stored : {}),
  };
}

export function setLLMConfig(config: Partial<LLMConfig>): void {
  const current = getLLMConfig();
  configStore.set('llm', { ...current, ...config });
}

export function getOverlayConfig(): OverlayConfig {
  const stored = configStore.get('overlay', {});
  return {
    ...defaultOverlayConfig,
    ...(typeof stored === 'object' && stored !== null ? stored : {}),
  };
}

export function setOverlayConfig(config: Partial<OverlayConfig>): void {
  const current = getOverlayConfig();
  configStore.set('overlay', { ...current, ...config });
}

