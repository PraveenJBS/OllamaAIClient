export interface OllamaModelDetails {
  parent_model: string;
  format: string;
  family: string;
  families: string[] | null;
  parameter_size: string;
  quantization_level: string;
}

export interface OllamaModel {
  name: string;
  model: string;
  modified_at: string;
  size: number;
  digest: string;
  details: OllamaModelDetails;
}

export interface OllamaTagsResponse {
  models: OllamaModel[];
}

export interface OllamaSettings {
  ollamaUrl: string;
  selectedModel: string;
  temperature: number;
  topP: number;
  topK: number;
  maxTokens: number;
  contextLength: number;
  streamMode: boolean;
  keepAlive: string;
  theme: 'light' | 'dark' | 'system';
}

export interface Attachment {
  id: string;
  name: string;
  type: 'image' | 'pdf' | 'document' | 'text' | 'code' | 'audio' | 'video';
  size: number;
  content: string; // For images: base64 without prefix. For text/code: full text content.
  previewUrl: string;
  progress: number;
  duration?: number;
  resolution?: string;
  language?: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  status: 'sending' | 'success' | 'error' | 'stopped';
  attachments: Attachment[];
  isPinned: boolean;
  isEdited?: boolean;
}

export interface ChatConversation {
  id: string;
  title: string;
  messages: Message[];
  createdAt: Date;
}
