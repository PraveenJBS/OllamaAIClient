import { Injectable } from '@angular/core';
import { OllamaTagsResponse, OllamaSettings } from '../interfaces/ollama.interface';

@Injectable({
  providedIn: 'root'
})
export class OllamaApiService {
  /**
   * Fetches the list of installed Ollama models.
   */
  async getModels(baseUrl: string): Promise<OllamaTagsResponse> {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/api/tags`);
    if (!response.ok) {
      throw new Error(`Failed to fetch models from Ollama: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * Sends a chat request to Ollama and yields stream updates or returns the final response.
   */
  async *streamChat(
    baseUrl: string,
    model: string,
    messages: { role: string; content: string; images?: string[] }[],
    settings: OllamaSettings,
    abortSignal?: AbortSignal
  ): AsyncGenerator<{ content: string; done: boolean; raw?: string }> {
    const formattedUrl = `${baseUrl.replace(/\/$/, '')}/api/chat`;

    // Map system parameters
    const options: Record<string, number | boolean | string> = {};
    if (settings.temperature !== 0.8) options['temperature'] = settings.temperature;
    if (settings.topP !== 0.9) options['top_p'] = settings.topP;
    if (settings.topK !== 40) options['top_k'] = settings.topK;
    if (settings.maxTokens !== 2048) options['num_predict'] = settings.maxTokens;
    if (settings.contextLength !== 2048) options['num_ctx'] = settings.contextLength;

    const requestBody = {
      model,
      messages,
      stream: settings.streamMode,
      options,
      keep_alive: settings.keepAlive
    };

    const response = await fetch(formattedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody),
      signal: abortSignal
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Ollama Chat Error (${response.status}): ${errText || response.statusText}`);
    }

    if (!settings.streamMode) {
      const data = await response.json();
      yield {
        content: data.message?.content || '',
        done: true
      };
      return;
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Response body is not readable for streaming.');
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || ''; // keep incomplete line in buffer

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          try {
            const parsed = JSON.parse(trimmed);
            const contentChunk = parsed.message?.content || '';
            const isDone = parsed.done === true;

            yield {
              content: contentChunk,
              done: isDone,
              raw: trimmed
            };
          } catch (err) {
            console.warn('Failed to parse NDJSON line from Ollama stream:', line, err);
          }
        }
      }

      // Handle residual buffer
      if (buffer.trim()) {
        try {
          const parsed = JSON.parse(buffer.trim());
          yield {
            content: parsed.message?.content || '',
            done: parsed.done === true
          };
        } catch {
          // ignore parsing error for trailing line
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * Non-chat direct generation (e.g., POST /api/generate)
   */
  async *streamGenerate(
    baseUrl: string,
    model: string,
    prompt: string,
    settings: OllamaSettings,
    images?: string[],
    abortSignal?: AbortSignal
  ): AsyncGenerator<{ content: string; done: boolean }> {
    const formattedUrl = `${baseUrl.replace(/\/$/, '')}/api/generate`;

    const options: Record<string, number | boolean | string> = {};
    if (settings.temperature !== 0.8) options['temperature'] = settings.temperature;
    if (settings.topP !== 0.9) options['top_p'] = settings.topP;
    if (settings.topK !== 40) options['top_k'] = settings.topK;
    if (settings.maxTokens !== 2048) options['num_predict'] = settings.maxTokens;
    if (settings.contextLength !== 2048) options['num_ctx'] = settings.contextLength;

    const requestBody = {
      model,
      prompt,
      images,
      stream: settings.streamMode,
      options,
      keep_alive: settings.keepAlive
    };

    const response = await fetch(formattedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody),
      signal: abortSignal
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Ollama Generate Error (${response.status}): ${errText || response.statusText}`);
    }

    if (!settings.streamMode) {
      const data = await response.json();
      yield {
        content: data.response || '',
        done: true
      };
      return;
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Response body is not readable for streaming.');
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          try {
            const parsed = JSON.parse(trimmed);
            yield {
              content: parsed.response || '',
              done: parsed.done === true
            };
          } catch {
            // ignore JSON error on stream chunk
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * Pulls a model from the Ollama library.
   */
  async *pullModel(
    baseUrl: string,
    modelName: string,
    abortSignal?: AbortSignal
  ): AsyncGenerator<{ status: string; completed?: number; total?: number; done: boolean }> {
    const formattedUrl = `${baseUrl.replace(/\/$/, '')}/api/pull`;
    
    const response = await fetch(formattedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: modelName, stream: true }),
      signal: abortSignal
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Pull Model Error (${response.status}): ${errText || response.statusText}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Response body is not readable.');
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          try {
            const parsed = JSON.parse(trimmed);
            yield {
              status: parsed.status || '',
              completed: parsed.completed,
              total: parsed.total,
              done: parsed.status === 'success' || parsed.done === true
            };
          } catch {
            // ignore JSON parsing errors
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}
