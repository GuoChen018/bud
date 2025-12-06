import { tavily, TavilyClient } from '@tavily/core';
import { getLLMConfig } from '../shared/config';

let tavilyClient: TavilyClient | null = null;

function getTavilyClient(): TavilyClient {
  const config = getLLMConfig();
  if (!config.webSearchApiKey) {
    throw new Error('Tavily API key not configured');
  }
  
  if (!tavilyClient) {
    tavilyClient = tavily({ apiKey: config.webSearchApiKey });
  }
  
  return tavilyClient;
}

export interface WebSearchResult {
  title: string;
  url: string;
  content: string;
}

export async function searchWeb(query: string): Promise<WebSearchResult[]> {
  try {
    const client = getTavilyClient();
    const response = await client.search(query, {
      maxResults: 5,
      searchDepth: 'advanced',
    });

    return response.results.map((result: any) => ({
      title: result.title || '',
      url: result.url || '',
      content: result.content || '',
    }));
  } catch (error) {
    console.error('Web search error:', error);
    return [];
  }
}

export function formatSearchResultsForLLM(results: WebSearchResult[]): string {
  if (results.length === 0) {
    return '';
  }

  const formatted = results.map((result) => {
    return `${result.title}\n${result.content.substring(0, 300)}`;
  }).join('\n\n');

  return `\n\n=== Web Search Context ===\n${formatted}\n\nUse the above information to answer. Do NOT include citation numbers or brackets in your response.`;
}
