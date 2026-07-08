import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-image-preview',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-50 flex flex-col bg-zinc-950/98 backdrop-blur-md transition-opacity duration-300">
      <!-- Toolbar -->
      <div class="flex items-center justify-between p-4 bg-zinc-900 border-b border-zinc-800 text-zinc-100 select-none shadow-md">
        <span class="text-sm font-semibold truncate">{{ title() || 'Image Preview' }}</span>
        <div class="flex items-center gap-3">
          <!-- Zoom Out -->
          <button (click)="zoomOut()" class="p-1.5 hover:bg-zinc-800 rounded-lg cursor-pointer transition-colors text-zinc-400 hover:text-white" title="Zoom Out">
            <mat-icon>zoom_out</mat-icon>
          </button>
          
          <!-- Zoom Value -->
          <span class="text-xs font-mono text-zinc-400 min-w-[4ch] text-center">{{ (zoomLevel() * 100).toFixed(0) }}%</span>

          <!-- Zoom In -->
          <button (click)="zoomIn()" class="p-1.5 hover:bg-zinc-800 rounded-lg cursor-pointer transition-colors text-zinc-400 hover:text-white" title="Zoom In">
            <mat-icon>zoom_in</mat-icon>
          </button>

          <!-- Rotate -->
          <button (click)="rotate()" class="p-1.5 hover:bg-zinc-800 rounded-lg cursor-pointer transition-colors text-zinc-400 hover:text-white" title="Rotate">
            <mat-icon>rotate_right</mat-icon>
          </button>

          <!-- Download -->
          <button (click)="download()" class="p-1.5 hover:bg-zinc-800 rounded-lg cursor-pointer transition-colors text-zinc-400 hover:text-white" title="Download">
            <mat-icon>download</mat-icon>
          </button>

          <!-- Divider -->
          <div class="w-[1px] h-5 bg-zinc-800"></div>

          <!-- Close -->
          <button (click)="closeOverlay.emit()" class="p-1.5 hover:bg-red-600 hover:text-white rounded-lg transition-all cursor-pointer text-zinc-400" title="Close Preview">
            <mat-icon>close</mat-icon>
          </button>
        </div>
      </div>

      <!-- Image Canvas Area -->
      <button type="button" class="flex-1 flex items-center justify-center overflow-auto p-8 relative bg-transparent border-none cursor-default w-full" 
              (click)="onCanvasClick()" (keyup.escape)="onCanvasClick()">
        <div class="pointer-events-auto" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()" tabindex="-1">
          <img [src]="imageUrl()" 
               alt="Preview" 
               referrerpolicy="no-referrer"
               [style.transform]="'scale(' + zoomLevel() + ') rotate(' + rotation() + 'deg)'"
               class="max-w-full max-h-full object-contain transition-transform duration-200 select-none shadow-2xl rounded-lg border border-zinc-800"/>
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
export class ImagePreviewComponent {
  imageUrl = input.required<string>();
  title = input<string>('');

  closeOverlay = output<void>();

  zoomLevel = signal<number>(1);
  rotation = signal<number>(0);

  zoomIn(): void {
    this.zoomLevel.update(z => Math.min(z + 0.25, 4));
  }

  zoomOut(): void {
    this.zoomLevel.update(z => Math.max(z - 0.25, 0.5));
  }

  rotate(): void {
    this.rotation.update(r => (r + 90) % 360);
  }

  download(): void {
    const link = document.createElement('a');
    link.href = this.imageUrl();
    link.download = this.title() || 'downloaded_image';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  onCanvasClick(): void {
    // If clicking outside the image, close preview
    this.closeOverlay.emit();
  }
}
