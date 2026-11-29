import * as prettier from 'prettier/standalone';
import prettierPluginEstree from 'prettier/plugins/estree';
import prettierPluginBabel from 'prettier/plugins/babel';
import prettierPluginTypescript from 'prettier/plugins/typescript';
import prettierPluginHtml from 'prettier/plugins/html';
import prettierPluginPostcss from 'prettier/plugins/postcss';
import prettierPluginMarkdown from 'prettier/plugins/markdown';
import prettierPluginYaml from 'prettier/plugins/yaml';

const estree = (prettierPluginEstree as any)?.default || prettierPluginEstree;
const babel = (prettierPluginBabel as any)?.default || prettierPluginBabel;
const typescript = (prettierPluginTypescript as any)?.default || prettierPluginTypescript;
const html = (prettierPluginHtml as any)?.default || prettierPluginHtml;
const postcss = (prettierPluginPostcss as any)?.default || prettierPluginPostcss;
const markdown = (prettierPluginMarkdown as any)?.default || prettierPluginMarkdown;
const yaml = (prettierPluginYaml as any)?.default || prettierPluginYaml;

export interface PrettierWorkerRequest {
  id: string | number;
  text: string;
  language: string;
  options?: Record<string, any>;
}

export interface PrettierWorkerResponse {
  id: string | number;
  formatted?: string;
  error?: string;
}

self.addEventListener('message', async (e: MessageEvent<PrettierWorkerRequest>) => {
  const { id, text, language, options } = e.data || {};

  if (typeof text !== 'string') {
    self.postMessage({ id, error: 'Text must be a string' } as PrettierWorkerResponse);
    return;
  }

  try {
    let parser = 'babel';
    const plugins: any[] = [estree];

    const lang = (language || '').toLowerCase().trim();

    switch (lang) {
      case 'typescript':
      case 'ts':
      case 'tsx':
        parser = 'typescript';
        plugins.push(typescript);
        break;

      case 'javascript':
      case 'js':
      case 'jsx':
      case 'mjs':
      case 'cjs':
        parser = 'babel';
        plugins.push(babel);
        break;

      case 'json':
      case 'jsonc':
        parser = 'json';
        plugins.push(babel);
        break;

      case 'json5':
        parser = 'json5';
        plugins.push(babel);
        break;

      case 'html':
      case 'htm':
        parser = 'html';
        plugins.push(html);
        break;

      case 'css':
        parser = 'css';
        plugins.push(postcss);
        break;

      case 'scss':
        parser = 'scss';
        plugins.push(postcss);
        break;

      case 'less':
        parser = 'less';
        plugins.push(postcss);
        break;

      case 'markdown':
      case 'md':
        parser = 'markdown';
        plugins.push(markdown);
        break;

      case 'yaml':
      case 'yml':
        parser = 'yaml';
        plugins.push(yaml);
        break;

      default:
        parser = 'babel';
        plugins.push(babel);
        break;
    }

    const formatFn = prettier.format || (prettier as any).default?.format;
    const formatted = await formatFn(text, {
      parser,
      plugins,
      semi: options?.semi ?? true,
      singleQuote: options?.singleQuote ?? true,
      tabWidth: options?.tabWidth ?? 2,
      useTabs: options?.useTabs ?? false,
      trailingComma: options?.trailingComma ?? 'es5',
      bracketSpacing: options?.bracketSpacing ?? true,
      printWidth: options?.printWidth ?? 80,
      ...options,
    });

    self.postMessage({ id, formatted } as PrettierWorkerResponse);
  } catch (err: any) {
    self.postMessage({
      id,
      error: err?.message || 'Prettier formatting failed',
      formatted: text,
    } as PrettierWorkerResponse);
  }
});

