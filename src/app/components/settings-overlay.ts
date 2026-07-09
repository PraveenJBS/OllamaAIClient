import { ChangeDetectionStrategy, Component, inject, output, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChatStateService } from '../services/chat-state';
import { MatIconModule } from '@angular/material/icon';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';

@Component({
  selector: 'app-settings-overlay',
  standalone: true,
  imports: [CommonModule, MatIconModule, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 backdrop-blur-xs p-4 w-full border-none cursor-default" (click)="closeOverlay.emit()" (keyup.escape)="closeOverlay.emit()">
      <!-- Settings Panel -->
      <div class="w-full max-w-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-left" 
           (click)="$event.stopPropagation()"
           tabindex="0"
           role="dialog"
           aria-modal="true"
           (keyup.escape)="closeOverlay.emit()">
        
        <!-- Header -->
        <div class="flex items-center justify-between px-6 py-4 bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800/60">
          <div class="flex items-center gap-2">
            <mat-icon class="text-emerald-600 dark:text-emerald-400">settings</mat-icon>
            <h2 class="text-lg font-display font-bold text-zinc-900 dark:text-zinc-50 tracking-tight">Ollama Configuration & Settings</h2>
          </div>
          <button (click)="closeOverlay.emit()" class="text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg cursor-pointer transition-colors">
            <mat-icon>close</mat-icon>
          </button>
        </div>

        <!-- Content (Scrollable) -->
        <div class="flex-1 overflow-y-auto p-6 space-y-6">
          
          <!-- Connection Status Info -->
          <div class="p-4 rounded-xl border flex items-start gap-3"
               [ngClass]="state.modelError() ? 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900 text-amber-850 dark:text-amber-300' : 'bg-emerald-50 dark:bg-emerald-950/10 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'">
            <mat-icon class="mt-0.5">{{ state.modelError() ? 'warning' : 'cloud_done' }}</mat-icon>
            <div class="text-xs">
              <span class="font-bold uppercase tracking-wider block mb-0.5">
                {{ state.modelError() ? 'Ollama Connection Failed' : 'Ollama Core Online' }}
              </span>
              <p class="text-zinc-650 dark:text-zinc-300 leading-normal">
                {{ state.modelError() ? state.modelError() : 'Successfully connected to Ollama core service. ' + state.models().length + ' models are fully indexed and ready.' }}
              </p>
            </div>
          </div>

          <!-- Settings Form -->
          <form [formGroup]="settingsForm" (ngSubmit)="saveSettings()" class="space-y-5">
            <!-- Ollama URL & Model Selector -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label for="ollamaUrl" class="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">Ollama Server Endpoint</label>
                <div class="relative">
                  <input id="ollamaUrl" type="text" formControlName="ollamaUrl" 
                         class="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-1 focus:ring-indigo-500/20 rounded-xl px-3 py-2.5 text-sm text-zinc-800 dark:text-zinc-100 outline-none transition-all font-mono" />
                  <button type="button" (click)="state.fetchModels()" title="Refresh connection"
                          class="absolute right-2.5 top-2 text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer p-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded">
                    <mat-icon class="scale-90">refresh</mat-icon>
                  </button>
                </div>
              </div>

              <div>
                <label for="selectedModel" class="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">Default Active Model</label>
                <select id="selectedModel" formControlName="selectedModel" 
                        class="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-1 focus:ring-indigo-500/20 rounded-xl px-3 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 outline-none transition-all font-sans">
                  @for (model of state.models(); track model.digest) {
                    <option [value]="model.name" class="bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100">{{ model.name }} ({{ (model.size / 1024 / 1024 / 1024).toFixed(2) }} GB)</option>
                  }
                  @if (!hasModel('qwen2.5-coder:7b')) {
                    <option value="qwen2.5-coder:7b" class="bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400">qwen2.5-coder:7b (Pull Required)</option>
                  }
                  @if (!hasModel('deepseek-r1:8b')) {
                    <option value="deepseek-r1:8b" class="bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400">deepseek-r1:8b (Pull Required)</option>
                  }
                  @if (state.models().length === 0 && hasModel('qwen2.5-coder:7b') && hasModel('deepseek-r1:8b')) {
                    <option value="" class="bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400">No models available</option>
                  }
                </select>
              </div>
            </div>

            <!-- Parameters Grid -->
            <div class="border-t border-zinc-200 dark:border-zinc-800 pt-5">
              <h3 class="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-4">Inference Hyperparameters</h3>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                
                <!-- Temperature -->
                <div class="space-y-1.5">
                  <div class="flex justify-between text-xs font-medium">
                    <span class="text-zinc-500 dark:text-zinc-400">Temperature (Creativity)</span>
                    <span class="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{{ settingsForm.get('temperature')?.value }}</span>
                  </div>
                  <input type="range" formControlName="temperature" min="0" max="2" step="0.1" 
                         class="w-full accent-indigo-600 dark:accent-indigo-400 bg-zinc-100 dark:bg-zinc-850 h-1.5 rounded-lg cursor-pointer" />
                </div>

                <!-- Top P -->
                <div class="space-y-1.5">
                  <div class="flex justify-between text-xs font-medium">
                    <span class="text-zinc-500 dark:text-zinc-400">Top P (Nucleus Sampling)</span>
                    <span class="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{{ settingsForm.get('topP')?.value }}</span>
                  </div>
                  <input type="range" formControlName="topP" min="0" max="1" step="0.05" 
                         class="w-full accent-indigo-600 dark:accent-indigo-400 bg-zinc-100 dark:bg-zinc-850 h-1.5 rounded-lg cursor-pointer" />
                </div>

                <!-- Top K -->
                <div class="space-y-1.5">
                  <div class="flex justify-between text-xs font-medium">
                    <span class="text-zinc-500 dark:text-zinc-400">Top K</span>
                    <span class="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{{ settingsForm.get('topK')?.value }}</span>
                  </div>
                  <input type="range" formControlName="topK" min="1" max="100" step="1" 
                         class="w-full accent-indigo-600 dark:accent-indigo-400 bg-zinc-100 dark:bg-zinc-850 h-1.5 rounded-lg cursor-pointer" />
                </div>

                <!-- Keep Alive -->
                <div>
                  <label for="keepAlive" class="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">Keep Alive Duration</label>
                  <input id="keepAlive" type="text" formControlName="keepAlive" placeholder="e.g. 5m, 10m, -1"
                         class="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-1 focus:ring-indigo-500/20 rounded-xl px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100 outline-none transition-all font-mono" />
                </div>

                <!-- Max Tokens -->
                <div>
                  <label for="maxTokens" class="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">Max Tokens Output</label>
                  <input id="maxTokens" type="number" formControlName="maxTokens" 
                         class="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-1 focus:ring-indigo-500/20 rounded-xl px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100 outline-none transition-all font-mono" />
                </div>

                <!-- Context Length -->
                <div>
                  <label for="contextLength" class="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">Context Length (Window)</label>
                  <input id="contextLength" type="number" formControlName="contextLength" 
                         class="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-1 focus:ring-indigo-500/20 rounded-xl px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100 outline-none transition-all font-mono" />
                </div>
              </div>
            </div>

            <!-- Streaming toggle and Theme Selector -->
            <div class="border-t border-zinc-200 dark:border-zinc-800 pt-5 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
              <!-- Theme -->
              <div>
                <span class="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">App Theme Preference</span>
                <div class="grid grid-cols-3 gap-2 bg-zinc-100 dark:bg-zinc-950 p-1 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                  @for (t of ['light', 'dark', 'system']; track t) {
                    <button type="button" (click)="setTheme(t)"
                            class="py-1.5 px-3 rounded-lg text-xs font-medium capitalize transition-all cursor-pointer"
                            [ngClass]="settingsForm.get('theme')?.value === t ? 'bg-white dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400 border border-zinc-200 dark:border-zinc-700 shadow-xs' : 'text-zinc-500 dark:text-zinc-400 border border-transparent hover:text-zinc-800 dark:hover:text-zinc-200'">
                      {{ t }}
                    </button>
                  }
                </div>
              </div>

              <!-- Stream mode -->
              <div class="flex items-center justify-between bg-zinc-50 dark:bg-zinc-950/50 p-3 border border-zinc-200 dark:border-zinc-800 rounded-xl mt-4">
                <div>
                  <span class="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block">Stream Responses</span>
                  <span class="text-[10px] text-zinc-400 dark:text-zinc-500">Enable text generation typing-effect</span>
                </div>
                <button type="button" (click)="toggleStream()"
                        class="w-12 h-6 rounded-full p-1 transition-colors duration-200 cursor-pointer outline-none"
                        [ngClass]="settingsForm.get('streamMode')?.value ? 'bg-emerald-600 dark:bg-indigo-500' : 'bg-zinc-200 dark:bg-zinc-800'">
                  <div class="w-4 h-4 rounded-full bg-white transition-transform duration-200"
                       [ngClass]="settingsForm.get('streamMode')?.value ? 'translate-x-6' : 'translate-x-0'"></div>
                </button>
              </div>
            </div>

            <div class="pt-2 flex justify-end gap-3 border-t border-zinc-200 dark:border-zinc-800 pt-5">
              <button type="button" (click)="closeOverlay.emit()" 
                      class="px-4 py-2 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-850 transition-colors cursor-pointer">
                Cancel
              </button>
              <button type="submit" 
                      class="px-5 py-2 bg-emerald-600 hover:bg-indigo-500 dark:bg-indigo-650 dark:hover:bg-emerald-600 rounded-xl text-xs font-semibold text-white shadow-xs transition-all cursor-pointer">
                Save & Apply Settings
              </button>
            </div>
          </form>

          <!-- Pull New Model Section -->
          <div class="border-t border-zinc-200 dark:border-zinc-800 pt-5 space-y-4">
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Pull Model from Ollama Library</h3>
              <p class="text-[11px] text-zinc-500 dark:text-zinc-400 leading-normal mt-1">
                Download models directly from the official library registry (e.g., <code class="text-pink-600 dark:text-pink-400 font-mono">deepseek-r1:1.5b</code>, <code class="text-pink-600 dark:text-pink-400 font-mono">qwen2.5-coder:7b</code>, <code class="text-pink-550 dark:text-pink-450 font-mono">llama3</code>).
              </p>
            </div>

            @if (!state.isPullingModel()) {
              <div class="flex gap-2">
                <input id="pullInput" type="text" #pullInput placeholder="e.g. qwen2.5-coder:7b"
                       class="flex-1 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-1 focus:ring-indigo-500/20 rounded-xl px-3 py-2 text-xs text-zinc-800 dark:text-zinc-100 outline-none font-mono" />
                <button type="button" (click)="pullModel(pullInput.value); pullInput.value = ''"
                        class="px-4 py-2 bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-850 rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer transition-colors flex items-center gap-1">
                  <mat-icon class="scale-75 text-zinc-600 dark:text-zinc-450">cloud_download</mat-icon>
                  Pull Model
                </button>
              </div>
            } @else {
              <div class="bg-zinc-50 dark:bg-zinc-950/40 p-4 border border-zinc-200 dark:border-zinc-800 rounded-xl space-y-3">
                <div class="flex items-center justify-between text-xs">
                  <div class="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold">
                    <mat-icon class="animate-spin text-xs">sync</mat-icon>
                    <span class="font-mono font-medium">{{ state.pullStatus() }}</span>
                  </div>
                  <span class="font-mono font-bold text-zinc-600 dark:text-zinc-400">{{ state.pullProgress() }}%</span>
                </div>
                
                <!-- Progress bar container -->
                <div class="w-full bg-zinc-200 dark:bg-zinc-800 rounded-full h-2 overflow-hidden border border-zinc-200 dark:border-zinc-750">
                  <div class="bg-emerald-600 dark:bg-indigo-400 h-full rounded-full transition-all duration-300"
                       [style.width.%]="state.pullProgress()"></div>
                </div>

                <div class="flex justify-end">
                  <button type="button" (click)="state.cancelPullModel()"
                          class="px-3 py-1 bg-red-50 hover:bg-red-100 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-lg text-[10px] font-bold cursor-pointer transition-all">
                    Cancel Download
                  </button>
                </div>
              </div>
            }

            @if (state.pullError()) {
              <p class="text-xs text-red-600 dark:text-red-400 mt-1 flex items-center gap-1 font-medium">
                <mat-icon class="scale-75 text-red-600 dark:text-red-400">error_outline</mat-icon>
                Error: {{ state.pullError() }}
              </p>
            }
          </div>

          <!-- Utility/Dangerous Actions -->
          <div class="border-t border-zinc-200 dark:border-zinc-800 pt-5 space-y-4">
            <h3 class="text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400">Client Administration</h3>
            <div class="flex items-center justify-between bg-red-50 dark:bg-red-950/10 border border-red-100 dark:border-red-900/40 p-4 rounded-xl">
              <div>
                <span class="text-xs font-semibold text-red-800 dark:text-red-300 block">Clear Conversation Logs</span>
                <span class="text-[10px] text-zinc-500 dark:text-zinc-400 leading-normal block max-w-md">Irreversibly delete all chat records from client-side Local Storage.</span>
              </div>
              <button type="button" (click)="confirmClearLogs()"
                      class="px-4 py-2 bg-white dark:bg-zinc-900 hover:bg-red-600 text-red-600 hover:text-white rounded-xl text-xs font-bold border border-red-200 dark:border-red-800 hover:border-transparent cursor-pointer transition-all flex items-center gap-1 shadow-xs">
                <mat-icon class="scale-75">{{ showConfirmDelete() ? 'check' : 'delete_forever' }}</mat-icon>
                {{ showConfirmDelete() ? 'Double Click to Confirm' : 'Wipe Database' }}
              </button>
            </div>
          </div>

        </div>
      </div>
    </button>
  `,
  styles: `
    :host {
      display: block;
    }
  `
})
export class SettingsOverlayComponent implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  state = inject(ChatStateService);

  closeOverlay = output<void>();

  settingsForm!: FormGroup;
  showConfirmDelete = signal<boolean>(false);
  private deleteTimeout: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    const s = this.state.settings();
    this.settingsForm = this.fb.group({
      ollamaUrl: [s.ollamaUrl, [Validators.required]],
      selectedModel: [s.selectedModel],
      temperature: [s.temperature],
      topP: [s.topP],
      topK: [s.topK],
      maxTokens: [s.maxTokens],
      contextLength: [s.contextLength],
      keepAlive: [s.keepAlive],
      streamMode: [s.streamMode],
      theme: [s.theme]
    });
  }

  hasModel(modelName: string): boolean {
    return this.state.models().some(m => m.name === modelName || m.name.split(':')[0] === modelName);
  }

  saveSettings(): void {
    if (this.settingsForm.valid) {
      this.state.updateSettings(this.settingsForm.value);
      this.closeOverlay.emit();
    }
  }

  setTheme(theme: string): void {
    this.settingsForm.patchValue({ theme });
  }

  toggleStream(): void {
    const current = this.settingsForm.get('streamMode')?.value;
    this.settingsForm.patchValue({ streamMode: !current });
  }

  pullModel(modelName: string): void {
    if (modelName.trim()) {
      this.state.pullNewModel(modelName);
    }
  }

  confirmClearLogs(): void {
    if (this.showConfirmDelete()) {
      this.state.clearAllConversations();
      this.showConfirmDelete.set(false);
      if (this.deleteTimeout) clearTimeout(this.deleteTimeout);
      this.closeOverlay.emit();
    } else {
      this.showConfirmDelete.set(true);
      this.deleteTimeout = setTimeout(() => {
        this.showConfirmDelete.set(false);
      }, 4000); // 4 second confirm window
    }
  }

  ngOnDestroy(): void {
    if (this.deleteTimeout) {
      clearTimeout(this.deleteTimeout);
    }
  }
}
