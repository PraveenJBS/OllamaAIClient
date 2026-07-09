import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Attachment } from '../interfaces/ollama.interface';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-attachment-preview-card',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="group relative flex items-center gap-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 pr-4 max-w-sm shrink-0 select-none shadow-xs overflow-hidden transition-all hover:bg-zinc-50/50 dark:hover:bg-zinc-850/50">
      
      <!-- Icon/Preview Container -->
      <div class="h-11 w-11 rounded-lg bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center overflow-hidden shrink-0 border border-zinc-200 dark:border-zinc-800 relative">
        @if (attachment().type === 'image' && attachment().previewUrl) {
          <button type="button" (click)="onImageClick()" class="h-full w-full p-0 bg-transparent border-none cursor-pointer flex items-center justify-center focus:outline-none" title="View Image">
            <img [src]="attachment().previewUrl" alt="Thumbnail" referrerpolicy="no-referrer"
                 class="h-full w-full object-cover hover:scale-105 transition-transform" />
          </button>
        } @else if (attachment().type === 'audio') {
          <mat-icon class="text-emerald-600 dark:text-emerald-400">audiotrack</mat-icon>
        } @else if (attachment().type === 'video') {
          <mat-icon class="text-emerald-600 dark:text-emerald-400">video_library</mat-icon>
        } @else if (attachment().type === 'pdf') {
          <mat-icon class="text-red-500">picture_as_pdf</mat-icon>
        } @else if (attachment().type === 'code') {
          <mat-icon class="text-emerald-600 dark:text-emerald-400">integration_instructions</mat-icon>
        } @else if (attachment().type === 'document') {
          <mat-icon class="text-blue-500">description</mat-icon>
        } @else {
          <mat-icon class="text-zinc-500 dark:text-zinc-400">insert_drive_file</mat-icon>
        }
      </div>

      <!-- File Meta & Content details -->
      <div class="flex-1 min-w-0">
        <span class="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 truncate pr-3">{{ attachment().name }}</span>
        <div class="flex items-center gap-2 mt-0.5">
          <span class="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">{{ formatSize(attachment().size) }}</span>
          @if (attachment().type === 'code') {
            <span class="text-[9px] bg-indigo-50 dark:bg-indigo-950/40 text-emerald-600 dark:text-emerald-400 font-mono font-medium px-1.5 py-0.2 rounded border border-indigo-100 dark:border-indigo-900/50 capitalize">
              {{ attachment().language || 'code' }}
            </span>
          } @else if (attachment().type === 'audio') {
            <span class="text-[9px] bg-indigo-50 dark:bg-indigo-950/40 text-emerald-600 dark:text-emerald-400 font-mono font-medium px-1.5 py-0.2 rounded border border-indigo-100 dark:border-indigo-900/50">
              Voice Recorder
            </span>
          }
        </div>
      </div>

      <!-- Embedded Playback for Audio inline preview -->
      @if (attachment().type === 'audio' && attachment().previewUrl) {
        <button (click)="toggleAudioPlay()" class="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-200 cursor-pointer mr-1">
          <mat-icon class="scale-90">{{ isAudioPlaying() ? 'pause' : 'play_arrow' }}</mat-icon>
        </button>
        <audio #audioPlayer [src]="attachment().previewUrl" class="hidden" (ended)="onAudioEnded()"></audio>
      }

      <!-- Playback for Video -->
      @if (attachment().type === 'video' && attachment().previewUrl) {
        <button (click)="viewVideo.emit(attachment())" class="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-200 cursor-pointer mr-1" title="Play Video">
          <mat-icon class="scale-90">play_circle_outline</mat-icon>
        </button>
      }

      <!-- Remove Button (Only visible if showRemove is true) -->
      @if (showRemove()) {
        <button (click)="remove.emit(attachment().id)" 
                class="absolute top-1.5 right-1.5 h-5 w-5 rounded-md flex items-center justify-center bg-zinc-100 dark:bg-zinc-800 hover:bg-red-500 border border-zinc-200 dark:border-zinc-750 hover:border-transparent text-zinc-500 dark:text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 transition-all cursor-pointer shadow-xs">
          <mat-icon class="text-xs scale-75">close</mat-icon>
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `
})
export class AttachmentPreviewCardComponent {
  attachment = input.required<Attachment>();
  showRemove = input<boolean>(true);

  remove = output<string>();
  viewImage = output<Attachment>();
  viewVideo = output<Attachment>();

  isAudioPlaying = signal<boolean>(false);

  formatSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  onImageClick(): void {
    this.viewImage.emit(this.attachment());
  }

  toggleAudioPlay(): void {
    const player = document.querySelector('audio') as HTMLAudioElement;
    if (player) {
      if (this.isAudioPlaying()) {
        player.pause();
        this.isAudioPlaying.set(false);
      } else {
        player.play();
        this.isAudioPlaying.set(true);
      }
    }
  }

  onAudioEnded(): void {
    this.isAudioPlaying.set(false);
  }
}
