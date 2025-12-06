import OpenAI from 'openai';
import { getLLMConfig } from '../shared/config';
import { ChatMessage } from '../shared/types';

let openaiClient: OpenAI | null = null;

function getOpenAIClient(): OpenAI {
  const config = getLLMConfig();
  
  if (!config.apiKey) {
    throw new Error('OpenAI API key not configured');
  }
  
  if (!openaiClient || openaiClient.apiKey !== config.apiKey) {
    openaiClient = new OpenAI({
      apiKey: config.apiKey,
    });
  }
  
  return openaiClient;
}

export async function* streamChatResponse(
  messages: ChatMessage[],
  imageBase64?: string
): AsyncGenerator<string, void, unknown> {
  const config = getLLMConfig();
  
  if (config.provider === 'openai') {
    const client = getOpenAIClient();
    
    const formatMessages = messages.map(msg => ({
      role: msg.role,
      content: msg.role === 'user' && msg.image
        ? [
            { type: 'text' as const, text: msg.content },
            { type: 'image_url' as const, image_url: { url: `data:image/png;base64,${msg.image}` } }
          ]
        : msg.content,
    }));

    if (imageBase64) {
      const lastMessage = formatMessages[formatMessages.length - 1];
      if (typeof lastMessage.content === 'string') {
        formatMessages[formatMessages.length - 1] = {
          ...lastMessage,
          content: [
            { type: 'text' as const, text: lastMessage.content as string },
            { type: 'image_url' as const, image_url: { url: `data:image/png;base64,${imageBase64}` } }
          ],
        };
      }
    }

    // Check if this is an actionable question that needs step-by-step guidance
    const lastUserMessage = messages[messages.length - 1]?.content?.toLowerCase() || '';
    const isActionableQuestion = lastUserMessage.includes('how') || 
                                 lastUserMessage.includes('where') ||
                                 lastUserMessage.includes('find') ||
                                 lastUserMessage.includes('open') ||
                                 lastUserMessage.includes('settings') ||
                                 lastUserMessage.includes('render') || 
                                 lastUserMessage.includes('create') ||
                                 lastUserMessage.includes('make') ||
                                 lastUserMessage.includes('add');
    
    // Add system message - structured steps for actionable questions
    const systemPrompt = isActionableQuestion
      ? `You are a helpful assistant. Give click instructions.

EXAMPLE:
1. {{Render > Render Image}} Click Render menu then Render Image (or press F12)

FORMAT:
1. {{what to click}} explanation (mention shortcut inline if exists)

RULES:
- Start each step with {{button/menu name}}
- Keyboard shortcuts go INLINE in parentheses, NOT as separate steps
- NEVER mention positions (top, bottom, left, right)
- Usually just 1-2 steps needed`
      : 'You are a helpful assistant. Keep responses SHORT and CONCISE - maximum 2-3 sentences. Get straight to the point. No unnecessary details or citations. Never include [1], [2] or similar bracketed numbers.';
    
    const messagesWithSystem = [
      {
        role: 'system',
        content: systemPrompt
      },
      ...formatMessages
    ];

    const stream = await client.chat.completions.create({
      model: config.model || 'gpt-4o',
      messages: messagesWithSystem as any,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || '';
      if (content) {
        yield content;
      }
    }
  } else {
    throw new Error(`Provider ${config.provider} not yet implemented`);
  }
}

export async function shouldUseWebSearch(query: string): Promise<boolean> {
  const config = getLLMConfig();
  if (!config.enableWebSearch) {
    return false;
  }

  // Simple heuristic: check for keywords that suggest need for current info
  const searchKeywords = [
    'latest', 'new', 'update', 'version', 'recent', 'current',
    '2024', '2025', 'blender', 'tutorial', 'how to', 'what is',
  ];
  
  const lowerQuery = query.toLowerCase();
  return searchKeywords.some(keyword => lowerQuery.includes(keyword));
}

