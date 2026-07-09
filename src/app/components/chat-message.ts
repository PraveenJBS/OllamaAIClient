import { ChangeDetectionStrategy, Component, input, output, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Message, Attachment } from '../interfaces/ollama.interface';
import { MarkdownRendererComponent } from './markdown-renderer';
import { AttachmentPreviewCardComponent } from './attachment-preview-card';
import { MatIconModule } from '@angular/material/icon';
import { Clipboard } from '@angular/cdk/clipboard';

@Component({
  selector: 'app-chat-message',
  standalone: true,
  imports: [CommonModule, MarkdownRendererComponent, AttachmentPreviewCardComponent, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="group flex gap-4 p-2 rounded-2xl transition-all duration-300"
         [ngClass]="message().role === 'user' ? 'bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 shadow-xs' : 'bg-zinc-100/30 dark:bg-zinc-900/40 border border-zinc-200/60 dark:border-zinc-800/60 shadow-xs'">
      <!-- Avatar -->
      <div class="h-9 w-9 rounded-full flex items-center justify-center shrink-0 select-none font-sans font-bold text-xs"
           [ngClass]="message().role === 'user' ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300' : 'bg-emerald-600 text-white text-[10px]'">
        @if (message().role === 'user') {
          <mat-icon class="scale-90 text-zinc-600 dark:text-zinc-400">person</mat-icon>
        } @else {
          <!-- DeepSeek customized logo letter -->
          <span class="tracking-tighter font-semibold">DS</span>
        }
      </div>

      <!-- Message Content Area -->
      <div class="flex-1 min-w-0 space-y-3">
        <!-- Message Info Header -->
        <div class="flex items-center justify-between text-xs select-none mb-0">
          <div class="flex items-center gap-2">
            <span class="font-display font-bold tracking-tight text-zinc-700 dark:text-zinc-300" [ngClass]="message().role === 'user' ? 'text-zinc-700 dark:text-zinc-350' : 'text-emerald-600 dark:text-emerald-400'">
              {{ message().role === 'user' ? 'You' : 'DeepSeek AI' }}
            </span>
            <span class="text-[10px] text-zinc-400 dark:text-zinc-500 font-mono">{{ message().timestamp | date:'shortTime' }}</span>
            @if (message().isPinned) {
              <span class="flex items-center gap-0.5 text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-950/20 px-1.5 py-0.2 border border-amber-200/50 dark:border-amber-900/40 rounded-full font-semibold">
                <mat-icon class="text-xs scale-50">push_pin</mat-icon> Pin
              </span>
            }
            @if (message().isEdited) {
              <span class="text-[10px] text-zinc-400 dark:text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.2 rounded-full font-semibold">
                Edited
              </span>
            }
          </div>

          <!-- Quick Action Bar -->
          <div class="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <!-- Pin -->
            <button (click)="pin.emit(message().id)" class="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-zinc-400 dark:text-zinc-500 hover:text-amber-600 dark:hover:text-amber-500 cursor-pointer" title="Pin Message">
              <mat-icon class="text-sm scale-75">{{ message().isPinned ? 'push_pin' : 'push_pin_outlined' }}</mat-icon>
            </button>

            <!-- Copy -->
            <button (click)="copyContent()" class="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-zinc-400 dark:text-zinc-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer" title="Copy Content">
              <mat-icon class="text-sm scale-75">{{ isCopied() ? 'check' : 'content_copy' }}</mat-icon>
            </button>

            <!-- Edit (User Only) -->
            @if (message().role === 'user') {
              <button (click)="toggleEditing()" class="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-zinc-400 dark:text-zinc-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer" title="Edit Prompt">
                <mat-icon class="text-sm scale-75">edit</mat-icon>
              </button>
            }

            <!-- Regenerate (Last message or Assistant only) -->
            @if (message().role === 'assistant') {
              <button (click)="regenerate.emit()" class="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-zinc-400 dark:text-zinc-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer" title="Regenerate Response">
                <mat-icon class="text-sm scale-75">autorenew</mat-icon>
              </button>
            }

            <!-- Export -->
            <button (click)="exportMessage()" class="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-zinc-400 dark:text-zinc-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer" title="Export as Markdown File">
              <mat-icon class="text-sm scale-75">download</mat-icon>
            </button>

            <!-- Delete -->
            <button (click)="delete.emit(message().id)" class="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-rose-600 dark:hover:text-rose-400 rounded text-zinc-400 dark:text-zinc-500 cursor-pointer" title="Delete Message">
              <mat-icon class="text-sm scale-75">delete_outline</mat-icon>
            </button>
          </div>
        </div>

        <!-- Render Content / Editing Area -->
        @if (isEditing()) {
          <div class="space-y-2.5">
            <textarea #editArea class="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-1 focus:ring-indigo-500/20 rounded-xl p-3.5 text-zinc-800 dark:text-zinc-100 text-sm outline-none resize-y min-h-[80px]"
                      [value]="message().content"></textarea>
            <div class="flex items-center gap-2 justify-end">
              <button (click)="toggleEditing()" class="px-3 py-1.5 border border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg text-xs font-semibold cursor-pointer transition-colors">
                Cancel
              </button>
              <button (click)="saveEdit(editArea.value)" class="px-3.5 py-1.5 bg-emerald-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors shadow-sm">
                Save & Regenerate
              </button>
            </div>
          </div>
        } @else {
          <!-- Message markdown response -->
          @if (message().content) {
            <app-markdown-renderer [content]="message().content" class="text-zinc-800 dark:text-zinc-200 text-sm leading-relaxed block"></app-markdown-renderer>
          } @else if (message().status === 'sending') {
            <!-- Typing / Streaming pulse indicator -->
            <div class="flex items-center gap-1.5 py-2">
              <div class="h-2 w-2 rounded-full bg-indigo-400 animate-bounce" style="animation-delay: 0ms"></div>
              <div class="h-2 w-2 rounded-full bg-indigo-400 animate-bounce" style="animation-delay: 150ms"></div>
              <div class="h-2 w-2 rounded-full bg-indigo-400 animate-bounce" style="animation-delay: 300ms"></div>
            </div>
          }

          <!-- Attachments Row -->
          @if (message().attachments.length > 0) {
            <div class="flex flex-wrap gap-2.5 pt-2">
              @for (att of message().attachments; track att.id) {
                <app-attachment-preview-card [attachment]="att" 
                                              [showRemove]="false"
                                              (viewImage)="viewImage.emit($event)"
                                              (viewVideo)="viewVideo.emit($event)">
                </app-attachment-preview-card>
              }
            </div>
          }
        }

        <!-- Status Footer (for interrupted/errored/stopped states) -->
        @if (message().status === 'stopped' || message().status === 'error') {
          <div class="flex items-center gap-1.5 text-[10px] select-none font-mono font-medium pt-1"
               [ngClass]="message().status === 'error' ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-500 dark:text-zinc-400'">
            <mat-icon class="scale-50 text-[14px] leading-[14px]">
              {{ message().status === 'error' ? 'error_outline' : 'stop_circle' }}
            </mat-icon>
            <span>{{ message().status === 'error' ? 'Connection Interrupted' : 'Generation stopped by user' }}</span>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
  `
})
export class ChatMessageComponent {
  private clipboard = inject(Clipboard);

  message = input.required<Message>();

  delete = output<string>();
  pin = output<string>();
  edit = output<{ id: string; content: string }>();
  regenerate = output<void>();
  
  viewImage = output<Attachment>();
  viewVideo = output<Attachment>();

  isEditing = signal<boolean>(false);
  isCopied = signal<boolean>(false);

  toggleEditing(): void {
    this.isEditing.update(e => !e);
  }

  saveEdit(newVal: string): void {
    if (newVal.trim() && newVal.trim() !== this.message().content) {
      this.edit.emit({ id: this.message().id, content: newVal.trim() });
    }
    this.isEditing.set(false);
  }

  copyContent(): void {
    this.clipboard.copy(this.message().content);
    this.isCopied.set(true);
    setTimeout(() => {
      this.isCopied.set(false);
    }, 2000);
  }

  exportMessage(): void {
    const rawMarkdown = this.message().content;
    const blob = new Blob([rawMarkdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `DeepSeek_Response_${this.message().id.substring(0, 8)}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}
