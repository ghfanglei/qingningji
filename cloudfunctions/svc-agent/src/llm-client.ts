export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;
}

export interface ChatToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ChatCompletionResponse {
  content: string;
  toolCalls?: Array<{
    id: string;
    name: string;
    argumentsJson: string;
  }>;
}

export interface LlmClient {
  complete(input: {
    messages: ChatCompletionMessage[];
    tools?: ChatToolDefinition[];
    temperature?: number;
  }): Promise<ChatCompletionResponse>;
}

/**
 * 兼容 OpenAI Chat Completions 的大模型客户端（密钥与模型全量通过环境变量注入）。
 */
export function createEnvChatCompletionsClient(): LlmClient | null {
  const apiUrl = process.env.AI_REVIEW_API_URL?.trim();
  const apiKey = process.env.AI_REVIEW_API_KEY?.trim();
  const model = process.env.AI_REVIEW_MODEL?.trim() || 'gpt-4o-mini';

  if (!apiUrl || !apiKey) {
    return null;
  }

  return {
    async complete({ messages, tools, temperature = 0.2 }) {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          ...(tools && tools.length > 0 ? { tools } : {}),
          temperature,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM API request failed with status ${response.status}`);
      }

      const json = (await response.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{
              id: string;
              function: { name: string; arguments: string };
            }>;
          };
        }>;
      };

      const msg = json.choices?.[0]?.message;
      return {
        content: msg?.content ?? '',
        toolCalls: msg?.tool_calls?.map((tc) => ({
          id: tc.id,
          name: tc.function.name,
          argumentsJson: tc.function.arguments,
        })),
      };
    },
  };
}
