import { ChangeDetectionStrategy, Component, inject, signal, ElementRef, ViewChild, effect, computed, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { ChatStateService } from './services/chat-state';
import { ChatMessageComponent } from './components/chat-message';
import { SettingsOverlayComponent } from './components/settings-overlay';
import { ImagePreviewComponent } from './components/image-preview';
import { VideoPlayerComponent } from './components/video-player';
import { AttachmentPreviewCardComponent } from './components/attachment-preview-card';
import { Attachment } from './interfaces/ollama.interface';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatIconModule,
    ChatMessageComponent,
    SettingsOverlayComponent,
    ImagePreviewComponent,
    VideoPlayerComponent,
    AttachmentPreviewCardComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  state = inject(ChatStateService);

  @ViewChild('scrollContainer') private scrollContainer!: ElementRef<HTMLDivElement>;
  @ViewChild('promptArea') private promptArea!: ElementRef<HTMLTextAreaElement>;

  // UI state signals
  readonly promptText = signal<string>('');
  readonly showSettings = signal<boolean>(false);
  readonly showSearch = signal<boolean>(false);
  readonly sidebarOpen = signal<boolean>(false);
  readonly isScrollAtBottom = signal<boolean>(true);
  
  // Selected attachment previews
  readonly selectedPreviewImage = signal<Attachment | null>(null);
  readonly selectedPreviewVideo = signal<Attachment | null>(null);

  // Computed helper to check if selected model is already pulled
  readonly isCurrentModelPulled = computed(() => {
    const selected = this.state.settings().selectedModel;
    if (!selected) return true;
    return this.state.models().some(m => m.name === selected || m.name.split(':')[0] === selected);
  });

  // Computed helper to check if there are any temporary image attachments
  readonly hasImageAttachment = computed(() => {
    return this.state.tempAttachments().some(att => att.type === 'image');
  });

  // Computed helper to check if the currently selected model supports images/multimodal vision
  readonly isCurrentModelVisionCapable = computed(() => {
    const selected = this.state.settings().selectedModel;
    if (!selected) return false;
    const nameLower = selected.toLowerCase();
    return nameLower.includes('vision') || 
           nameLower.includes('vl') || 
           nameLower.includes('llava') || 
           nameLower.includes('bakllava') || 
           nameLower.includes('moondream') || 
           nameLower.includes('minicpm') ||
           nameLower.includes('mllama');
  });

  // Suggestions
  readonly suggestions = [
    {
      title: 'Analyze SQL query',
      text: 'Explain the runtime complexity of this query and optimize it for indexes:\nSELECT * FROM orders WHERE user_id = 42 ORDER BY created_at DESC;',
      icon: 'database'
    },
    {
      title: 'Draft landing copy',
      text: 'Write an engaging, high-converting product description copy for a local, secure AI interface that preserves developer privacy.',
      icon: 'edit'
    },
    {
      title: 'Write a Python server',
      text: 'Create a lightweight, standalone Python web server using FastAPI that exposes an endpoint to list directory contents.',
      icon: 'code'
    },
    {
      title: 'Design CSS card',
      text: 'Write some tailwind CSS utility class combinations to style a dark-mode card with backdrop-blur, subtle borders, and linear gradients.',
      icon: 'palette'
    }
  ];

  constructor() {
    // Scroll to bottom automatically when new messages are added or streaming, ONLY if we are already at bottom
    effect(() => {
      const messages = this.state.filteredMessages();
      if (messages.length > 0) {
        const lastMsg = messages[messages.length - 1];
        const isUserMessage = lastMsg && lastMsg.role === 'user';
        
        // Run after DOM has updated
        setTimeout(() => {
          if (isUserMessage || untracked(this.isScrollAtBottom)) {
            this.scrollToBottom();
          }
        }, 50);
      }
    });
  }

  // Helper to check if model is pulled
  hasModel(modelName: string): boolean {
    return this.state.models().some(m => m.name === modelName || m.name.split(':')[0] === modelName);
  }

  // --- Send Message ---
  handleSend(): void {
    if (this.state.isGenerating()) {
      this.state.stopGeneration();
      return;
    }

    const text = this.promptText();
    const attachmentsCount = this.state.tempAttachments().length;
    
    if (!text.trim() && attachmentsCount === 0 && !this.state.transcribedText().trim()) return;

    this.state.sendMessage(text);
    this.promptText.set('');
    
    // Reset textarea height
    if (this.promptArea) {
      this.promptArea.nativeElement.style.height = 'auto';
    }

    // Force scroll down when sending message
    this.isScrollAtBottom.set(true);
    setTimeout(() => this.scrollToBottom(), 50);
  }

  // --- Edit User Message ---
  onEditMessage(event: { id: string; content: string }): void {
    this.state.editMessageAndRegenerate(event.id, event.content);
    // Force scroll down on edit message
    this.isScrollAtBottom.set(true);
    setTimeout(() => this.scrollToBottom(), 50);
  }

  // --- Keyboard & Input Actions ---
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.handleSend();
    }
  }

  autoResizeTextarea(): void {
    const area = this.promptArea.nativeElement;
    area.style.height = 'auto';
    area.style.height = Math.min(area.scrollHeight, 200) + 'px';
  }

  applySuggestion(text: string): void {
    this.promptText.set(text);
    setTimeout(() => {
      this.promptArea.nativeElement.focus();
      this.autoResizeTextarea();
    }, 50);
  }

  // --- File Input Triggers ---
  triggerFileInput(inputEl: HTMLInputElement): void {
    inputEl.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.state.processFiles(input.files);
      input.value = ''; // Reset
    }
  }

  // --- Drag and Drop Handlers ---
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.state.isDragOver.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.state.isDragOver.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.state.isDragOver.set(false);

    if (event.dataTransfer && event.dataTransfer.files) {
      this.state.processFiles(event.dataTransfer.files);
    }
  }

  // --- Recording Actions ---
  toggleVoiceRecording(): void {
    if (this.state.isRecording()) {
      this.state.stopRecording();
    } else {
      this.state.startRecording().catch(err => {
        alert('Microphone access denied or not available: ' + err.message);
      });
    }
  }

  // --- Scroll Helpers ---
  onScroll(): void {
    if (!this.scrollContainer) return;
    const el = this.scrollContainer.nativeElement;
    // Check if scrolled near bottom (generous margin of 150px to prevent race conditions during content updates)
    const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    this.isScrollAtBottom.set(isAtBottom);
  }

  scrollToBottom(): void {
    if (!this.scrollContainer) return;
    const el = this.scrollContainer.nativeElement;
    el.scrollTop = el.scrollHeight;
    this.isScrollAtBottom.set(true);
  }

  // --- Settings Selectors ---
  changeModel(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.state.updateSettings({ selectedModel: select.value });
  }

  // --- Conversation Selectors & Creation ---
  createNewChat(): void {
    const emptyConv = this.state.conversations().find(c => c.messages.length === 0);
    if (emptyConv) {
      this.state.activeConversationId.set(emptyConv.id);
    } else {
      this.state.createNewConversation();
    }
    this.isScrollAtBottom.set(true);
    this.sidebarOpen.set(false);
    setTimeout(() => this.scrollToBottom(), 50);
  }

  selectConversation(id: string): void {
    this.state.activeConversationId.set(id);
    this.isScrollAtBottom.set(true);
    this.sidebarOpen.set(false);
    // Smooth scroll to bottom after layout updates
    setTimeout(() => {
      this.scrollToBottom();
    }, 100);
  }

  // --- Voice timer format ---
  formatTimer(seconds: number): string {
    const min = Math.floor(seconds / 60);
    const sec = seconds % 60;
    return `${min}:${sec.toString().padStart(2, '0')}`;
  }
}
