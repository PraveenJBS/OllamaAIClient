import { ChangeDetectionStrategy, Component, input, signal, computed, inject } from '@angular/core';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-code-viewer',
  standalone: true,
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="my-4 border border-zinc-200 rounded-xl overflow-hidden bg-[#1e1e1e] shadow-md font-mono text-sm max-w-full">
      <!-- Header -->
      <div class="flex items-center justify-between px-4 py-2 bg-[#2d2d2d] border-b border-white/5 text-zinc-400 text-xs">
        <div class="flex items-center gap-2">
          <mat-icon class="text-xs text-emerald-400 scale-75">code</mat-icon>
          <span class="font-semibold uppercase tracking-wider text-zinc-300">{{ language() || 'code' }}</span>
        </div>
        <div class="flex items-center gap-3">
          <!-- Word Wrap Toggle -->
          <button (click)="toggleWordWrap()" 
                  class="flex items-center gap-1 hover:text-white transition-colors cursor-pointer text-[10px]" 
                  title="Toggle Word Wrap">
            <mat-icon class="text-sm scale-90">{{ wordWrap() ? 'wrap_text' : 'format_align_left' }}</mat-icon>
          </button>
          
          <!-- Collapse/Expand -->
          <button (click)="toggleCollapsed()" 
                  class="flex items-center gap-1 hover:text-white transition-colors cursor-pointer text-[10px]" 
                  title="Toggle Collapse">
            <mat-icon class="text-sm scale-90">{{ isCollapsed() ? 'unfold_more' : 'unfold_less' }}</mat-icon>
          </button>

          <!-- Copy Button -->
          <button (click)="copyCode()" 
                  class="flex items-center gap-1 hover:text-white transition-colors cursor-pointer text-[10px]" 
                  [title]="copyTooltip()">
            <mat-icon class="text-sm scale-90">{{ isCopied() ? 'check' : 'content_copy' }}</mat-icon>
            <span>{{ isCopied() ? 'Copied' : 'Copy' }}</span>
          </button>
        </div>
      </div>

      <!-- JSON collapsible / CSV Table / Standard Code View -->
      @if (!isCollapsed()) {
        @if (isJson() && jsonTreeData()) {
          <div class="p-4 overflow-x-auto text-zinc-300 max-h-96">
            <div class="pl-2">
              <pre class="whitespace-pre-wrap font-mono text-emerald-300 text-xs">{{ jsonTreeData() }}</pre>
            </div>
          </div>
        } @else if (isCsv() && csvRows().length > 0) {
          <div class="overflow-x-auto max-h-96">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="bg-[#2d2d2d] border-b border-zinc-800">
                  @for (header of csvHeaders(); track $index) {
                    <th class="p-2 font-semibold text-zinc-300 border-r border-zinc-800">{{ header }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of csvRows(); track $index) {
                  <tr class="hover:bg-zinc-800/30 border-b border-zinc-800/40">
                    @for (cell of row; track $index) {
                      <td class="p-2 text-zinc-400 border-r border-zinc-850 whitespace-nowrap">{{ cell }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <!-- Standard Code with Line Numbers -->
          <div class="flex max-h-120 overflow-auto" [class.whitespace-pre-wrap]="wordWrap()" [class.whitespace-pre]="!wordWrap()">
            <!-- Line Numbers -->
            <div class="select-none text-right px-3 py-3 bg-[#151515] text-zinc-600 border-r border-zinc-800/50 text-xs min-w-[3rem]">
              @for (line of lines(); track $index) {
                <div class="h-5 leading-5">{{ $index + 1 }}</div>
              }
            </div>
            
            <!-- Code text -->
            <div class="flex-1 py-3 px-4 overflow-x-auto text-xs leading-5">
              @for (line of lines(); track $index) {
                <div class="h-5 leading-5 text-zinc-300 hover:bg-zinc-800/40 px-1 rounded-sm" [innerHTML]="highlightingLine(line)">
                </div>
              }
            </div>
          </div>
        }
      } @else {
        <div class="px-4 py-2 text-xs text-zinc-500 italic bg-[#181818]">
          Code block collapsed ({{ lines().length }} lines)
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
  `
})
export class CodeViewerComponent {
  private clipboard = inject(Clipboard);

  code = input.required<string>();
  language = input<string>('typescript');

  isCollapsed = signal<boolean>(false);
  wordWrap = signal<boolean>(true);
  isCopied = signal<boolean>(false);
  copyTooltip = signal<string>('Copy code to clipboard');

  // Parsed representation
  lines = computed(() => {
    return this.code().split('\n');
  });

  isJson = computed(() => {
    return this.language().toLowerCase() === 'json';
  });

  isCsv = computed(() => {
    return this.language().toLowerCase() === 'csv';
  });

  jsonTreeData = computed(() => {
    if (!this.isJson()) return null;
    try {
      const parsed = JSON.parse(this.code());
      return JSON.stringify(parsed, null, 2);
    } catch {
      return this.code();
    }
  });

  csvHeaders = computed<string[]>(() => {
    if (!this.isCsv()) return [];
    const firstLine = this.lines()[0];
    if (!firstLine) return [];
    return this.parseCsvLine(firstLine);
  });

  csvRows = computed<string[][]>(() => {
    if (!this.isCsv()) return [];
    const allLines = this.lines();
    if (allLines.length <= 1) return [];
    return allLines.slice(1)
      .filter(line => line.trim().length > 0)
      .map(line => this.parseCsvLine(line));
  });

  private parseCsvLine(line: string): string[] {
    // Simple CSV parser supporting quotes
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  }

  toggleCollapsed(): void {
    this.isCollapsed.update(v => !v);
  }

  toggleWordWrap(): void {
    this.wordWrap.update(v => !v);
  }

  copyCode(): void {
    this.clipboard.copy(this.code());
    this.isCopied.set(true);
    this.copyTooltip.set('Copied!');
    setTimeout(() => {
      this.isCopied.set(false);
      this.copyTooltip.set('Copy code to clipboard');
    }, 2000);
  }

  highlightingLine(line: string): string {
    if (!line) return '&nbsp;';
    
    // Safely escape line HTML
    const escaped = line
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Define tokens to match. Order is important (comments & strings first).
    // All inner groups MUST be non-capturing (?:...) to preserve group index mapping.
    const tokens = [
      { type: 'comment', regex: /(?:\/\/.*|\/\*\*.*?\*\/)/ },
      { type: 'string', regex: /(?:"[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'|`[^`\\]*(?:\\.[^`\\]*)*`)/ },
      { type: 'number', regex: /\b\d+(?:\.\d+)?\b/ },
      { type: 'keyword', regex: /\b(?:const|let|var|function|class|import|export|from|return|if|else|for|while|switch|case|break|continue|true|false|null|undefined|async|await|try|catch|finally|public|private|readonly|constructor|interface|type|extends|implements|new|void|number|string|boolean|any)\b/ },
      { type: 'builtin', regex: /\b(?:console|log|error|warn|info|window|document|process|global|require|module|exports|Object|Array|String|Number|Boolean|Function|Promise|Map|Set)\b/ }
    ];

    // Combine into a master regex with capturing groups for each type
    const masterRegex = new RegExp(
      tokens.map(t => `(${t.regex.source})`).join('|'),
      'g'
    );

    return escaped.replace(masterRegex, (match, ...groups) => {
      // Find which capturing group matched
      const matchIndex = groups.findIndex((g, idx) => g !== undefined && idx < tokens.length);
      if (matchIndex === -1) return match;

      const type = tokens[matchIndex].type;
      
      switch (type) {
        case 'comment':
          return `<span class="text-zinc-500 italic">${match}</span>`;
        case 'string':
          // Keep string content colored emerald
          return `<span class="text-emerald-400">${match}</span>`;
        case 'number':
          return `<span class="text-amber-400">${match}</span>`;
        case 'keyword':
          return `<span class="text-rose-400 font-semibold">${match}</span>`;
        case 'builtin':
          return `<span class="text-blue-400 font-medium">${match}</span>`;
        default:
          return match;
      }
    });
  }
}
