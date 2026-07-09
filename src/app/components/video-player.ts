import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Attachment } from '../interfaces/ollama.interface';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-video-player',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-50 flex flex-col bg-zinc-950/98 backdrop-blur-md transition-opacity duration-300">
      <!-- Header / Toolbar -->
      <div class="flex items-center justify-between p-4 bg-zinc-900 border-b border-zinc-800 text-zinc-100 select-none shadow-md">
        <div class="flex items-center gap-2">
          <mat-icon class="text-emerald-500">video_library</mat-icon>
          <span class="text-sm font-semibold truncate">{{ attachment().name }}</span>
        </div>
        <div class="flex items-center gap-3">
          <span class="text-xs font-mono text-zinc-400">Duration: {{ attachment().duration || '0' }}s</span>
          @if (attachment().resolution) {
            <span class="text-xs font-mono text-zinc-300 bg-zinc-800 px-1.5 py-0.5 rounded">{{ attachment().resolution }}</span>
          }
          <!-- Divider -->
          <div class="w-[1px] h-5 bg-zinc-800"></div>

          <!-- Close button -->
          <button (click)="closeOverlay.emit()" class="p-1.5 hover:bg-red-600 hover:text-white rounded-lg transition-all cursor-pointer text-zinc-400" title="Close Player">
            <mat-icon>close</mat-icon>
          </button>
        </div>
      </div>

      <!-- Video Canvas Area -->
      <button type="button" class="flex-1 flex items-center justify-center p-6 bg-zinc-950 border-none outline-none cursor-default w-full" (click)="closeOverlay.emit()" (keyup.escape)="closeOverlay.emit()">
        <div class="relative max-w-4xl w-full aspect-video rounded-xl overflow-hidden shadow-2xl border border-zinc-800 bg-black pointer-events-auto"
             (click)="$event.stopPropagation()"
             (keydown)="$event.stopPropagation()"
             tabindex="-1">
          <video [src]="attachment().previewUrl" 
                 controls 
                 autoplay 
                 class="w-full h-full object-contain"
                 (loadedmetadata)="onMetadataLoaded($event)">
          </video>
        </div>
      </button>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `
})
export class VideoPlayerComponent {
  attachment = input.required<Attachment>();

  closeOverlay = output<void>();

  videoWidth = signal<number>(0);
  videoHeight = signal<number>(0);

  onMetadataLoaded(event: Event): void {
    const video = event.target as HTMLVideoElement;
    if (video) {
      this.videoWidth.set(video.videoWidth);
      this.videoHeight.set(video.videoHeight);
    }
  }
}
