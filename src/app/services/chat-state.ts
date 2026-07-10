import { Injectable, signal, computed, effect, inject } from '@angular/core';
import { 
  OllamaSettings, 
  OllamaModel, 
  Message, 
  Attachment, 
  ChatConversation 
} from '../interfaces/ollama.interface';
import { OllamaApiService } from './ollama-api';

@Injectable({
  providedIn: 'root'
})
export class ChatStateService {
  private ollamaApi = inject(OllamaApiService);

  // Settings
  readonly settings = signal<OllamaSettings>({
    ollamaUrl: 'http://localhost:11434',
    selectedModel: '',
    temperature: 0.8,
    topP: 0.9,
    topK: 40,
    maxTokens: 2048,
    contextLength: 4096,
    streamMode: true,
    keepAlive: '5m',
    theme: 'dark'
  });

  // Models
  readonly recommendedModels = signal<string[]>(['deepseek-r1:8b', 'qwen2.5-coder:7b', 'qwen2.5vl:7b', 'qwen3:8b']);
  readonly models = signal<OllamaModel[]>([]);
  readonly loadingModels = signal<boolean>(false);
  readonly modelError = signal<string | null>(null);

  // Compute a unified list of options for dropdown lists in both main app and settings
  readonly dropdownModels = computed(() => {
    const pulled = this.models();
    const recommended = this.recommendedModels();
    const seen = new Set<string>();
    const options: { name: string; isPulled: boolean; size?: number }[] = [];
    // 1. Add pulled models
    for (const m of pulled) {
      options.push({ name: m.name, isPulled: true, size: m.size });
      seen.add(m.name);
      seen.add(m.name.split(':')[0]);
    }
    // 2. Add recommended models that are not pulled
    for (const rec of recommended) {
      const isPulled = pulled.some(m => 
        m.name === rec || 
        m.name.split(':')[0] === rec || 
        m.name.replace(':latest', '') === rec
      );
      if (!isPulled && !seen.has(rec)) {
        options.push({ name: rec, isPulled: false });
        seen.add(rec);
      }
    }
    return options;
  });

  // Conversations and Messages
  readonly conversations = signal<ChatConversation[]>([]);
  readonly activeConversationId = signal<string | null>(null);
  readonly searchQuery = signal<string>('');
  readonly isGenerating = signal<boolean>(false);

  // Temp input attachments
  readonly tempAttachments = signal<Attachment[]>([]);
  readonly isDragOver = signal<boolean>(false);

  // Audio Recording State
  readonly isRecording = signal<boolean>(false);
  readonly recordingDuration = signal<number>(0);
  readonly recordingPaused = signal<boolean>(false);
  
  // Abort controller for streaming
  private activeAbortController: AbortController | null = null;
  
  // Audio Recording Internals
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private recordingTimer: ReturnType<typeof setInterval> | null = null;
  
  // Speech to Text Internals
  private speechRecognition: unknown = null;
  readonly transcribedText = signal<string>('');

  // Model Pulling State
  readonly isPullingModel = signal<boolean>(false);
  readonly pullProgress = signal<number>(0);
  readonly pullStatus = signal<string>('');
  readonly pullError = signal<string | null>(null);
  private pullAbortController: AbortController | null = null;

  // Active message details computed
  readonly activeConversation = computed(() => {
    const id = this.activeConversationId();
    if (!id) return null;
    return this.conversations().find(c => c.id === id) || null;
  });

  readonly filteredMessages = computed(() => {
    const active = this.activeConversation();
    if (!active) return [];
    const query = this.searchQuery().toLowerCase().trim();
    if (!query) return active.messages;
    return active.messages.filter(m => m.content.toLowerCase().includes(query));
  });

  constructor() {
    this.loadFromLocalStorage();
    
    // Apply theme whenever it changes
    effect(() => {
      const currentTheme = this.settings().theme;
      this.applyTheme(currentTheme);
    });

    // Auto load models when url changes
    effect(() => {
      const url = this.settings().ollamaUrl;
      console.debug('Ollama endpoint changed. Refreshing models for:', url);
      this.fetchModels();
    });

    // Setup speech recognition if available in browser
    this.initSpeechRecognition();
  }

  // --- Local Storage Persistence ---
  private loadFromLocalStorage(): void {
    try {
      if (typeof window !== 'undefined') {
        const savedSettings = localStorage.getItem('ollama_client_settings');
        if (savedSettings) {
          const parsed = JSON.parse(savedSettings);
          this.settings.set({ ...this.settings(), ...parsed });
        }

        const savedConversations = localStorage.getItem('ollama_client_conversations');
        if (savedConversations) {
          const parsedConvs = JSON.parse(savedConversations) as ChatConversation[];
          // Parse dates
          const decoded: ChatConversation[] = parsedConvs.map(c => ({
            ...c,
            createdAt: new Date(c.createdAt),
            messages: c.messages.map(m => ({
              ...m,
              timestamp: new Date(m.timestamp)
            }))
          }));
          this.conversations.set(decoded);
          
          if (decoded.length > 0) {
            this.activeConversationId.set(decoded[0].id);
          }
        }
      }
    } catch (e) {
      console.error('Failed to load data from LocalStorage', e);
    }
  }

  private saveSettingsToLocalStorage(settings: OllamaSettings): void {
    if (typeof window !== 'undefined') {
      localStorage.setItem('ollama_client_settings', JSON.stringify(settings));
    }
  }

  private saveConversationsToLocalStorage(): void {
    if (typeof window !== 'undefined') {
      localStorage.setItem('ollama_client_conversations', JSON.stringify(this.conversations()));
    }
  }

  updateSettings(newSettings: Partial<OllamaSettings>): void {
    this.settings.update(s => {
      const updated = { ...s, ...newSettings };
      this.saveSettingsToLocalStorage(updated);
      return updated;
    });
  }

  // --- Theme Management ---
  private applyTheme(theme: 'light' | 'dark' | 'system'): void {
    if (typeof window === 'undefined') return;
    const root = window.document.documentElement;
    root.classList.remove('light', 'dark');

    if (theme === 'system') {
      const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.classList.add(isDark ? 'dark' : 'light');
    } else {
      root.classList.add(theme);
    }
  }

  // --- Model API Handlers ---
  async fetchModels(): Promise<void> {
    this.loadingModels.set(true);
    this.modelError.set(null);
    try {
      const url = this.settings().ollamaUrl;
      const response = await this.ollamaApi.getModels(url);
      this.models.set(response.models);
      
      // Select model if not set or if current model is not in list (protecting unpulled selections)
      const currentSelected = this.settings().selectedModel;
      const recommended = this.recommendedModels();
      if (response.models.length > 0) {
        const found = response.models.some(m => m.name === currentSelected || m.model === currentSelected);
        const isRecommended = recommended.includes(currentSelected);
        // Do not overwrite if it is currently set to a valid placeholder recommended model
        if (!currentSelected || (!found && !isRecommended)) {
          // Default to first recommended model that is present, or first available pulled model
          const firstAvailableRecommended = recommended.find(rec => response.models.some(m => m.name === rec || m.model === rec));
          const nextModel = firstAvailableRecommended || response.models[0].name;
          this.updateSettings({ selectedModel: nextModel });
        }
      } else {
        // If no models pulled yet and nothing selected, default to the first recommended model as a placeholder so they can pull it
        if (!currentSelected && recommended.length > 0) {
          this.updateSettings({ selectedModel: recommended[0] });
        }
      }
    } catch (err) {
      const error = err as Error;
      this.modelError.set(error.message || 'Could not connect to Ollama. Ensure it is running locally.');
      this.models.set([]);
    } finally {
      this.loadingModels.set(false);
    }
  }

  // --- Conversation Actions ---
  createNewConversation(title = 'New Conversation'): string {
    const id = crypto.randomUUID();
    const newConv: ChatConversation = {
      id,
      title,
      messages: [],
      createdAt: new Date()
    };

    this.conversations.update(c => [newConv, ...c]);
    this.activeConversationId.set(id);
    this.saveConversationsToLocalStorage();
    return id;
  }

  deleteConversation(id: string): void {
    this.conversations.update(convs => convs.filter(c => c.id !== id));
    this.saveConversationsToLocalStorage();

    if (this.activeConversationId() === id) {
      const remaining = this.conversations();
      if (remaining.length > 0) {
        this.activeConversationId.set(remaining[0].id);
      } else {
        this.createNewConversation();
      }
    }
  }

  clearAllConversations(): void {
    this.conversations.set([]);
    this.createNewConversation();
  }

  deleteMessage(messageId: string): void {
    const activeId = this.activeConversationId();
    if (!activeId) return;

    this.conversations.update(convs => convs.map(c => {
      if (c.id === activeId) {
        return {
          ...c,
          messages: c.messages.filter(m => m.id !== messageId)
        };
      }
      return c;
    }));
    this.saveConversationsToLocalStorage();
  }

  togglePinMessage(messageId: string): void {
    const activeId = this.activeConversationId();
    if (!activeId) return;

    this.conversations.update(convs => convs.map(c => {
      if (c.id === activeId) {
        return {
          ...c,
          messages: c.messages.map(m => m.id === messageId ? { ...m, isPinned: !m.isPinned } : m)
        };
      }
      return c;
    }));
    this.saveConversationsToLocalStorage();
  }

  // --- File Upload & Processing ---
  async processFiles(files: FileList): Promise<void> {
    const attachments: Attachment[] = [];

    for (const file of Array.from(files)) {
      const id = crypto.randomUUID();
      const type = this.detectFileType(file);
      
      let content = '';
      let previewUrl = '';

      if (type === 'image') {
        content = await this.fileToBase64(file);
        previewUrl = `data:${file.type};base64,${content}`;
      } else if (type === 'text' || type === 'code') {
        content = await this.fileToText(file);
        previewUrl = ''; // Text files don't need rich image previews
      } else if (type === 'audio' || type === 'video') {
        previewUrl = URL.createObjectURL(file);
      } else {
        // PDF or Documents - read text as metadata or full text parsing
        content = await this.fileToText(file).catch(() => 'Binary document content');
        previewUrl = '';
      }

      attachments.push({
        id,
        name: file.name,
        type,
        size: file.size,
        content,
        previewUrl,
        progress: 100,
        language: this.detectLanguage(file.name)
      });
    }

    this.tempAttachments.update(current => [...current, ...attachments]);
  }

  private detectFileType(file: File): 'image' | 'pdf' | 'document' | 'text' | 'code' | 'audio' | 'video' {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const mime = file.type.toLowerCase();

    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime.startsWith('video/')) return 'video';
    if (ext === 'pdf' || mime.includes('pdf')) return 'pdf';

    const docExts = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp'];
    if (docExts.includes(ext)) return 'document';

    const codeExts = [
      'ts', 'js', 'html', 'css', 'scss', 'java', 'cs', 'cpp', 'c', 'py', 'php', 'go', 'rs', 
      'sql', 'graphql', 'kotlin', 'swift', 'sh', 'bat', 'yml', 'yaml', 'json', 'xml', 'md'
    ];
    if (codeExts.includes(ext)) return 'code';

    const textExts = ['txt', 'csv', 'log', 'ini', 'conf'];
    if (textExts.includes(ext)) return 'text';

    return 'text';
  }

  private detectLanguage(fileName: string): string {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    const map: Record<string, string> = {
      js: 'javascript', ts: 'typescript', html: 'html', css: 'css', scss: 'scss',
      py: 'python', java: 'java', cs: 'csharp', cpp: 'cpp', c: 'c', sql: 'sql',
      rs: 'rust', go: 'go', php: 'php', kt: 'kotlin', swift: 'swift',
      json: 'json', xml: 'xml', yaml: 'yaml', yml: 'yaml', md: 'markdown', csv: 'csv'
    };
    return map[ext] || 'plaintext';
  }

  private fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const base64String = (reader.result as string).split(',')[1];
        resolve(base64String);
      };
      reader.onerror = error => reject(error);
    });
  }

  private fileToText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsText(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  }

  removeTempAttachment(id: string): void {
    const attachment = this.tempAttachments().find(a => a.id === id);
    if (attachment && attachment.previewUrl && attachment.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(attachment.previewUrl);
    }
    this.tempAttachments.update(current => current.filter(a => a.id !== id));
  }

  // --- Voice / Audio Recording ---
  private initSpeechRecognition(): void {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition || 
                      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    if (SpeechRec) {
      const RecConstructor = SpeechRec as new () => unknown;
      const rec = new RecConstructor();
      this.speechRecognition = rec;
      
      const recWithProps = rec as { 
        continuous: boolean; 
        interimResults: boolean; 
        lang: string; 
        onresult: (e: unknown) => void; 
        onerror: (e: unknown) => void;
      };
      
      recWithProps.continuous = true;
      recWithProps.interimResults = true;
      recWithProps.lang = 'en-US';

      recWithProps.onresult = (event: unknown) => {
        let finalTranscript = '';
        const ev = event as { 
          resultIndex: number; 
          results: { isFinal: boolean; 0: { transcript: string } }[] & { length: number } 
        };

        for (let i = ev.resultIndex; i < ev.results.length; ++i) {
          if (ev.results[i].isFinal) {
            finalTranscript += ev.results[i][0].transcript;
          }
        }

        if (finalTranscript) {
          this.transcribedText.update(t => t + ' ' + finalTranscript);
        }
      };

      recWithProps.onerror = (event: unknown) => {
        const ev = event as { error: string };
        console.warn('Speech recognition error:', ev.error);
      };
    }
  }

  async startRecording(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      throw new Error('Audio recording not supported in this environment.');
    }

    this.audioChunks = [];
    this.recordingDuration.set(0);
    this.recordingPaused.set(false);
    this.transcribedText.set('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.mediaRecorder = new MediaRecorder(stream);
      
      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          this.audioChunks.push(event.data);
        }
      };

      this.mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(this.audioChunks, { type: 'audio/webm' });
        const id = crypto.randomUUID();
        const base64Audio = await this.fileToBase64(new File([audioBlob], 'voice_record.webm'));
        const previewUrl = URL.createObjectURL(audioBlob);

        const voiceAttachment: Attachment = {
          id,
          name: `Voice Record (${this.recordingDuration()}s)`,
          type: 'audio',
          size: audioBlob.size,
          content: base64Audio,
          previewUrl,
          progress: 100,
          duration: this.recordingDuration()
        };

        this.tempAttachments.update(current => [...current, voiceAttachment]);
        
        // Stop stream tracks
        stream.getTracks().forEach(track => track.stop());
      };

      this.mediaRecorder.start(100);
      this.isRecording.set(true);

      // Start timer
      this.recordingTimer = setInterval(() => {
        if (!this.recordingPaused()) {
          this.recordingDuration.update(d => d + 1);
        }
      }, 1000);

      // Start speech-to-text if available
      if (this.speechRecognition) {
        try {
          (this.speechRecognition as { start: () => void }).start();
        } catch (e) {
          console.debug('Speech recognition already running', e);
        }
      }
    } catch (err) {
      console.error('Failed to access microphone', err);
      throw err;
    }
  }

  pauseRecording(): void {
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.pause();
      this.recordingPaused.set(true);
      if (this.speechRecognition) {
        (this.speechRecognition as { stop: () => void }).stop();
      }
    }
  }

  resumeRecording(): void {
    if (this.mediaRecorder && this.mediaRecorder.state === 'paused') {
      this.mediaRecorder.resume();
      this.recordingPaused.set(false);
      if (this.speechRecognition) {
        try {
          (this.speechRecognition as { start: () => void }).start();
        } catch (e) {
          console.debug('Speech recognition already running', e);
        }
      }
    }
  }

  cancelRecording(): void {
    if (this.recordingTimer) {
      clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
    
    if (this.mediaRecorder) {
      // Temporarily override stop action to discard recording
      this.mediaRecorder.onstop = () => {
        if (this.mediaRecorder) {
          const stream = this.mediaRecorder.stream;
          stream.getTracks().forEach(track => track.stop());
        }
      };
      this.mediaRecorder.stop();
    }

    if (this.speechRecognition) {
      (this.speechRecognition as { stop: () => void }).stop();
    }

    this.isRecording.set(false);
    this.recordingPaused.set(false);
    this.recordingDuration.set(0);
    this.transcribedText.set('');
  }

  stopRecording(): void {
    if (this.recordingTimer) {
      clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }

    if (this.mediaRecorder) {
      this.mediaRecorder.stop();
    }

    if (this.speechRecognition) {
      (this.speechRecognition as { stop: () => void }).stop();
    }

    this.isRecording.set(false);
    this.recordingPaused.set(false);
  }

  // --- Message Sending & Response Streaming ---
  async sendMessage(promptText: string): Promise<void> {
    let activeId = this.activeConversationId();
    if (!activeId) {
      activeId = this.createNewConversation();
    }

    const attachmentsToSend = [...this.tempAttachments()];
    this.tempAttachments.set([]); // clear temp inputs

    // Append transcribed text if we had any
    let finalPrompt = promptText.trim();
    if (this.transcribedText().trim()) {
      finalPrompt += '\n' + this.transcribedText().trim();
      this.transcribedText.set('');
    }

    if (!finalPrompt && attachmentsToSend.length === 0) return;

    // Create user message
    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: finalPrompt,
      timestamp: new Date(),
      status: 'success',
      attachments: attachmentsToSend,
      isPinned: false
    };

    // Update conversation locally
    this.conversations.update(convs => convs.map(c => {
      if (c.id === activeId) {
        // Auto rename conversation from first message if title was default
        const newTitle = c.title === 'New Conversation' ? (finalPrompt.substring(0, 30) || 'Attachment message') : c.title;
        return {
          ...c,
          title: newTitle,
          messages: [...c.messages, userMessage]
        };
      }
      return c;
    }));
    this.saveConversationsToLocalStorage();

    // Trigger AI streaming
    await this.triggerAiResponse(activeId);
  }

  async editMessageAndRegenerate(messageId: string, newContent: string): Promise<void> {
    const activeId = this.activeConversationId();
    if (!activeId) return;

    this.conversations.update(convs => convs.map(c => {
      if (c.id === activeId) {
        // Find index of message
        const idx = c.messages.findIndex(m => m.id === messageId);
        if (idx !== -1) {
          const updatedMsg = { ...c.messages[idx], content: newContent, isEdited: true };
          // Discard all subsequent messages (assistant responses) after this edited prompt
          const prunedMessages = c.messages.slice(0, idx);
          return {
            ...c,
            messages: [...prunedMessages, updatedMsg]
          };
        }
      }
      return c;
    }));
    this.saveConversationsToLocalStorage();

    await this.triggerAiResponse(activeId);
  }

  async regenerateLastResponse(): Promise<void> {
    const activeId = this.activeConversationId();
    if (!activeId) return;

    const conv = this.conversations().find(c => c.id === activeId);
    if (!conv || conv.messages.length === 0) return;

    // Remove the last message if it's from the assistant
    this.conversations.update(convs => convs.map(c => {
      if (c.id === activeId) {
        const lastMsg = c.messages[c.messages.length - 1];
        if (lastMsg.role === 'assistant') {
          return {
            ...c,
            messages: c.messages.slice(0, -1)
          };
        }
      }
      return c;
    }));

    await this.triggerAiResponse(activeId);
  }

  stopGeneration(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    this.isGenerating.set(false);

    // Set last message status to stopped
    const activeId = this.activeConversationId();
    if (activeId) {
      this.conversations.update(convs => convs.map(c => {
        if (c.id === activeId && c.messages.length > 0) {
          const last = c.messages[c.messages.length - 1];
          if (last.role === 'assistant' && last.status === 'sending') {
            const updated = [...c.messages];
            updated[updated.length - 1] = {
              ...last,
              status: 'stopped'
            };
            return { ...c, messages: updated };
          }
        }
        return c;
      }));
      this.saveConversationsToLocalStorage();
    }
  }

  private async triggerAiResponse(conversationId: string): Promise<void> {
    const currentConv = this.conversations().find(c => c.id === conversationId);
    if (!currentConv) return;

    // Check that we have a selected model
    const activeModel = this.settings().selectedModel;
    if (!activeModel) {
      this.appendErrorMessage(conversationId, 'No Ollama model selected. Please pull or select a model in settings.');
      return;
    }

    this.isGenerating.set(true);
    this.activeAbortController = new AbortController();

    // Create a placeholder assistant message
    const assistantMsgId = crypto.randomUUID();
    const assistantMessage: Message = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      status: 'sending',
      attachments: [],
      isPinned: false
    };

    this.conversations.update(convs => convs.map(c => {
      if (c.id === conversationId) {
        return {
          ...c,
          messages: [...c.messages, assistantMessage]
        };
      }
      return c;
    }));

    try {
      // Map all historic messages into the format required by Ollama
      // Format text attachments by appending content to standard prompt
      const formattedHistory = currentConv.messages.map(msg => {
        let textContent = msg.content;
        const images: string[] = [];

        // Format and append attachments content to user prompt
        msg.attachments.forEach(att => {
          if (att.type === 'image') {
            images.push(att.content); // Base64 for Ollama multimodal
          } else if (att.type === 'code' || att.type === 'text' || att.type === 'pdf' || att.type === 'document') {
            textContent += `\n\n[Attached File: ${att.name}]\n\`\`\`${att.language || ''}\n${att.content}\n\`\`\``;
          }
        });

        return {
          role: msg.role,
          content: textContent,
          ...(images.length > 0 ? { images } : {})
        };
      });

      // Add user's latest message with their attachments too, since it is not yet in currentConv
      const latestUserMsg = currentConv.messages[currentConv.messages.length - 1];
      let latestUserContent = latestUserMsg.content;
      const latestImages: string[] = [];
      latestUserMsg.attachments.forEach(att => {
        if (att.type === 'image') {
          latestImages.push(att.content);
        } else if (att.type === 'code' || att.type === 'text' || att.type === 'pdf' || att.type === 'document') {
          latestUserContent += `\n\n[Attached File: ${att.name}]\n\`\`\`${att.language || ''}\n${att.content}\n\`\`\``;
        }
      });

      // Assemble payload messages
      const payloadMessages = [
        ...formattedHistory.slice(0, -1),
        {
          role: 'user',
          content: latestUserContent,
          ...(latestImages.length > 0 ? { images: latestImages } : {})
        }
      ];

      const stream = this.ollamaApi.streamChat(
        this.settings().ollamaUrl,
        activeModel,
        payloadMessages,
        this.settings(),
        this.activeAbortController.signal
      );

      let fullContent = '';

      for await (const chunk of stream) {
        fullContent += chunk.content;
        
        // Dynamic state update of the active streaming message
        this.conversations.update(convs => convs.map(c => {
          if (c.id === conversationId) {
            return {
              ...c,
              messages: c.messages.map(m => {
                if (m.id === assistantMsgId) {
                  return {
                    ...m,
                    content: fullContent
                  };
                }
                return m;
              })
            };
          }
          return c;
        }));
      }

      // Mark message as successful
      this.conversations.update(convs => convs.map(c => {
        if (c.id === conversationId) {
          return {
            ...c,
            messages: c.messages.map(m => {
              if (m.id === assistantMsgId) {
                return {
                  ...m,
                  status: 'success'
                };
              }
              return m;
            })
          };
        }
        return c;
      }));
      this.saveConversationsToLocalStorage();

    } catch (err) {
      const error = err as Error;
      if (error.name === 'AbortError') {
        // Swallowed abort error
        return;
      }
      console.error('Error generating AI response:', error);
      
      const errorMsg = error.message || 'Generation Interrupted';
      const isConnectionError = errorMsg.toLowerCase().includes('failed to fetch') || 
                                errorMsg.toLowerCase().includes('networkerror') || 
                                errorMsg.toLowerCase().includes('fetch failed') ||
                                errorMsg.toLowerCase().includes('terminated');

      let displayMessage = '';
      if (isConnectionError) {
        displayMessage = `Failed to connect to Ollama at ${this.settings().ollamaUrl}. Make sure Ollama is active and that the model "${activeModel}" is pulled.`;
      } else {
        displayMessage = `Ollama Error: ${errorMsg}\n\n(Tip: If you uploaded an image, please verify that your selected model "${activeModel}" supports vision/multimodal inputs, e.g., 'llava'.)`;
      }

      // Update message with error details
      this.conversations.update(convs => convs.map(c => {
        if (c.id === conversationId) {
          return {
            ...c,
            messages: c.messages.map(m => {
              if (m.id === assistantMsgId) {
                return {
                  ...m,
                  status: 'error',
                  content: m.content ? m.content + `\n\n[Error: ${errorMsg}]` : displayMessage
                };
              }
              return m;
            })
          };
        }
        return c;
      }));
      this.saveConversationsToLocalStorage();
    } finally {
      this.isGenerating.set(false);
      this.activeAbortController = null;
    }
  }

  private appendErrorMessage(conversationId: string, text: string): void {
    const errorMsg: Message = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: text,
      timestamp: new Date(),
      status: 'error',
      attachments: [],
      isPinned: false
    };

    this.conversations.update(convs => convs.map(c => {
      if (c.id === conversationId) {
        return {
          ...c,
          messages: [...c.messages, errorMsg]
        };
      }
      return c;
    }));
    this.saveConversationsToLocalStorage();
  }

  async pullNewModel(modelName: string): Promise<void> {
    if (!modelName.trim()) return;
    this.isPullingModel.set(true);
    this.pullProgress.set(0);
    this.pullStatus.set('Starting pull...');
    this.pullError.set(null);
    this.pullAbortController = new AbortController();

    try {
      const stream = this.ollamaApi.pullModel(
        this.settings().ollamaUrl,
        modelName.trim(),
        this.pullAbortController.signal
      );

      for await (const update of stream) {
        this.pullStatus.set(update.status || 'Downloading...');
        if (update.completed && update.total) {
          const percent = Math.round((update.completed / update.total) * 100);
          this.pullProgress.set(percent);
        }
        if (update.done) {
          this.pullStatus.set('Model pulled successfully!');
          this.pullProgress.set(100);
          break;
        }
      }

      // Refresh list of models
      await this.fetchModels();
    } catch (err) {
      const error = err as Error;
      if (error.name === 'AbortError') {
        this.pullStatus.set('Pull cancelled.');
        return;
      }
      console.error('Error pulling model:', error);
      this.pullError.set(error.message || 'Failed to pull model.');
    } finally {
      this.isPullingModel.set(false);
      this.pullAbortController = null;
    }
  }

  cancelPullModel(): void {
    if (this.pullAbortController) {
      this.pullAbortController.abort();
      this.pullAbortController = null;
    }
    this.isPullingModel.set(false);
    this.pullStatus.set('Pull cancelled.');
  }
}
