import { ChangeDetectionStrategy, Component, input, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CodeViewerComponent } from './code-viewer';
import { MatIconModule } from '@angular/material/icon';

interface MarkdownSegment {
  type: 'text' | 'code' | 'table' | 'quote' | 'list' | 'header';
  content: string;
  language?: string; // for code blocks
  level?: number; // for headers
  listType?: 'bullet' | 'ordered' | 'task';
  listItems?: { text: string; checked?: boolean }[];
  tableData?: { headers: string[]; rows: string[][] };
}

@Component({
  selector: 'app-markdown-renderer',
  standalone: true,
  imports: [CommonModule, CodeViewerComponent, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-3 text-zinc-100 text-sm leading-relaxed max-w-full overflow-hidden select-text">
      @for (segment of segments(); track $index) {
        @switch (segment.type) {
          @case ('code') {
            <app-code-viewer [code]="segment.content" [language]="segment.language || 'text'"></app-code-viewer>
          }

          @case ('header') {
            <div [ngClass]="{
              'text-2xl font-display font-bold mt-4 mb-2 text-zinc-100 border-b border-zinc-200 pb-1': segment.level === 1,
              'text-xl font-display font-semibold mt-3 mb-1.5 text-zinc-100': segment.level === 2,
              'text-lg font-display font-semibold mt-2 mb-1 text-zinc-100': segment.level === 3,
              'text-base font-semibold mt-2 mb-1 text-zinc-100': (segment.level || 4) > 3
            }">
              {{ segment.content }}
            </div>
          }

          @case ('quote') {
            <blockquote class="border-l-4 border-indigo-600 bg-zinc-100 px-4 py-3 rounded-r-xl italic my-3 text-zinc-100">
              <p [innerHTML]="parseInlineStyles(segment.content)"></p>
            </blockquote>
          }

          @case ('table') {
            @if (segment.tableData) {
              <div class="my-4 border border-zinc-200 rounded-xl overflow-hidden shadow-xs max-w-full overflow-x-auto bg-white">
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr class="bg-zinc-50 border-b border-zinc-200">
                      @for (header of segment.tableData.headers; track $index) {
                        <th class="p-3 font-semibold text-zinc-100 border-r border-zinc-200/50">{{ header }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of segment.tableData.rows; track $index) {
                      <tr class="hover:bg-zinc-50 border-b border-zinc-200/50">
                        @for (cell of row; track $index) {
                          <td class="p-3 text-zinc-100 border-r border-zinc-200/20" [innerHTML]="parseInlineStyles(cell)"></td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }

          @case ('list') {
            @if (segment.listType === 'task') {
              <ul class="space-y-1.5 pl-1 my-3">
                @for (item of segment.listItems; track $index) {
                  <li class="flex items-start gap-2.5">
                    <button class="mt-0.5 flex items-center justify-center h-4 w-4 rounded border text-xs cursor-default"
                      [ngClass]="item.checked ? 'border-indigo-600 bg-indigo-50 text-emerald-600' : 'border-zinc-300 bg-white text-zinc-400'">
                      @if (item.checked) {
                        <mat-icon class="scale-50 text-emerald-600">check</mat-icon>
                      }
                    </button>
                    <span [class.line-through]="item.checked" [class.text-zinc-400]="item.checked" class="text-zinc-100"
                          [innerHTML]="parseInlineStyles(item.text)"></span>
                  </li>
                }
              </ul>
            } @else if (segment.listType === 'ordered') {
              <ol class="list-decimal pl-6 space-y-1 my-3 text-zinc-100">
                @for (item of segment.listItems; track $index) {
                  <li [innerHTML]="parseInlineStyles(item.text)"></li>
                }
              </ol>
            } @else {
              <ul class="list-disc pl-6 space-y-1 my-3 text-zinc-100">
                @for (item of segment.listItems; track $index) {
                  <li [innerHTML]="parseInlineStyles(item.text)"></li>
                }
              </ul>
            }
          }

          @case ('text') {
            <p class="whitespace-pre-wrap leading-relaxed mb-1 text-zinc-100" [innerHTML]="parseInlineStyles(segment.content)"></p>
          }
        }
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
export class MarkdownRendererComponent {
  content = input.required<string>();

  segments = computed<MarkdownSegment[]>(() => {
    const raw = this.content();
    if (!raw) return [{ type: 'text', content: '' }];

    const blocks: MarkdownSegment[] = [];
    
    // Split content by ``` to isolate code blocks
    const parts = raw.split('```');
    
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      
      if (i % 2 === 1) {
        // This is a code block
        const firstNewLineIdx = part.indexOf('\n');
        let language = 'text';
        let code = part;
        
        if (firstNewLineIdx !== -1) {
          language = part.substring(0, firstNewLineIdx).trim().toLowerCase();
          code = part.substring(firstNewLineIdx + 1);
        }
        
        // Trim trailing newline of code
        if (code.endsWith('\n')) {
          code = code.slice(0, -1);
        }
        
        blocks.push({
          type: 'code',
          content: code,
          language: language || 'text'
        });
      } else {
        // This is standard markdown content, parse other structural elements (tables, lists, headers, quotes)
        if (!part) continue;
        
        const lines = part.split('\n');
        let currentTextLines: string[] = [];
        
        const flushText = () => {
          if (currentTextLines.length > 0) {
            blocks.push({
              type: 'text',
              content: currentTextLines.join('\n')
            });
            currentTextLines = [];
          }
        };

        let lineIdx = 0;
        while (lineIdx < lines.length) {
          const line = lines[lineIdx];
          const trimmed = line.trim();

          // 1. Headers
          if (trimmed.startsWith('#')) {
            flushText();
            const match = trimmed.match(/^(#{1,6})\s+(.*)$/);
            if (match) {
              blocks.push({
                type: 'header',
                level: match[1].length,
                content: match[2]
              });
            } else {
              currentTextLines.push(line);
            }
            lineIdx++;
          }
          // 2. Blockquotes
          else if (trimmed.startsWith('>')) {
            flushText();
            const quoteLines: string[] = [];
            while (lineIdx < lines.length && lines[lineIdx].trim().startsWith('>')) {
              // Strip leading '>' and one space
              const contentLine = lines[lineIdx].trim().substring(1).replace(/^\s/, '');
              quoteLines.push(contentLine);
              lineIdx++;
            }
            blocks.push({
              type: 'quote',
              content: quoteLines.join('\n')
            });
          }
          // 3. Tables
          else if (trimmed.startsWith('|')) {
            flushText();
            const tableLines: string[] = [];
            while (lineIdx < lines.length && lines[lineIdx].trim().startsWith('|')) {
              tableLines.push(lines[lineIdx].trim());
              lineIdx++;
            }

            if (tableLines.length >= 2) {
              // Parse headers (row 0)
              const rawHeaders = tableLines[0].split('|').slice(1, -1).map(h => h.trim());
              // Row 1 is divider (|---|---|)
              const rows: string[][] = [];
              for (let r = 2; r < tableLines.length; r++) {
                rows.push(tableLines[r].split('|').slice(1, -1).map(c => c.trim()));
              }
              blocks.push({
                type: 'table',
                content: '',
                tableData: {
                  headers: rawHeaders,
                  rows
                }
              });
            } else {
              // Not a real table, treat as normal text
              currentTextLines.push(...tableLines);
            }
          }
          // 4. Task Lists
          else if (trimmed.startsWith('- [ ]') || trimmed.startsWith('- [x]') || trimmed.startsWith('- [X]')) {
            flushText();
            const listItems: { text: string; checked: boolean }[] = [];
            while (lineIdx < lines.length) {
              const currentTrim = lines[lineIdx].trim();
              const taskMatch = currentTrim.match(/^-\s+\[([ xX])\]\s+(.*)$/);
              if (taskMatch) {
                listItems.push({
                  text: taskMatch[2],
                  checked: taskMatch[1] !== ' '
                });
                lineIdx++;
              } else {
                break;
              }
            }
            blocks.push({
              type: 'list',
              content: '',
              listType: 'task',
              listItems
            });
          }
          // 5. Bullet Lists
          else if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('+ ')) {
            flushText();
            const listItems: { text: string }[] = [];
            while (lineIdx < lines.length) {
              const currentTrim = lines[lineIdx].trim();
              const bulletMatch = currentTrim.match(/^[-*+]\s+(.*)$/);
              if (bulletMatch && !currentTrim.includes('[ ]') && !currentTrim.includes('[x]')) {
                listItems.push({ text: bulletMatch[1] });
                lineIdx++;
              } else {
                break;
              }
            }
            blocks.push({
              type: 'list',
              content: '',
              listType: 'bullet',
              listItems
            });
          }
          // 6. Ordered Lists
          else if (/^\d+\.\s+/.test(trimmed)) {
            flushText();
            const listItems: { text: string }[] = [];
            while (lineIdx < lines.length) {
              const currentTrim = lines[lineIdx].trim();
              const orderMatch = currentTrim.match(/^(\d+)\.\s+(.*)$/);
              if (orderMatch) {
                listItems.push({ text: orderMatch[2] });
                lineIdx++;
              } else {
                break;
              }
            }
            blocks.push({
              type: 'list',
              content: '',
              listType: 'ordered',
              listItems
            });
          }
          // 7. Regular Text Lines
          else {
            currentTextLines.push(line);
            lineIdx++;
          }
        }
        flushText();
      }
    }

    return blocks;
  });

  parseInlineStyles(text: string): string {
    if (!text) return '';

    let escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Code blocks inline: `code`
    escaped = escaped.replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-zinc-100 text-pink-600 font-mono text-xs border border-zinc-200/50">$1</code>');

    // Bold: **text**
    escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-zinc-100">$1</strong>');

    // Italic: *text*
    escaped = escaped.replace(/\*([^*]+)\*/g, '<em class="italic text-zinc-100">$1</em>');

    // Links: [label](url)
    escaped = escaped.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" class="text-emerald-600 hover:text-emerald-800 underline font-medium cursor-pointer" referrerpolicy="no-referrer">$1</a>');

    // Autolink URLs: http/https
    escaped = escaped.replace(/(?<!href=")(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" class="text-emerald-600 hover:text-emerald-800 underline font-medium cursor-pointer" referrerpolicy="no-referrer">$1</a>');

    return escaped;
  }
}
