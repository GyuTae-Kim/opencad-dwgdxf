import type { Plugin } from 'vite';

/** site/commands/commands.json(tests/commands/catalog.ts CommandData) */
export interface CommandPageData {
  count: number;
  tryCount: number;
  top: { alias: string; name: string }[];
  categories: { id: string; title: string; commands: { name: string; title: string; aliases: string[]; try: boolean; note?: string }[] }[];
}

export function renderCommandPage(html: string, data: CommandPageData): string;
export function commandPage(data: CommandPageData): Plugin;
