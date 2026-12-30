import type { View } from './view.js';
import type { Page } from '../client/china-pagination.js';

export function literal(value: string) {
  return value
    .replace(/[\t\r\n]/g, ' ')
    .replace(/[\\`*_{}[\]<>#|~!&]/g, '\\$&');
}

// Keys come only from the fixed projections. No upstream record is rendered.
function lines(data: object, indent = ''): string[] {
  return Object.entries(data).flatMap(([key, value]: [string, unknown]) => {
    // Keep the original group index without printing hundreds of empty rows.
    if (Array.isArray(value) && !value.length && Array.isArray(data)) return [];
    const prefix = indent + '- ' + literal(key) + ': ';
    if (key === 'next_offset' && value === null)
      return [prefix + 'end of results'];
    if (value !== null && typeof value === 'object') {
      const children = lines(value, indent + '  ');
      return children.length ? [prefix, ...children] : [prefix + '[]'];
    }
    return [
      prefix +
        (typeof value === 'string'
          ? literal(value)
          : value == null
            ? 'unknown'
            : JSON.stringify(value)),
    ];
  });
}
export function projection(title: string, data: object): View {
  return { data, markdown: () => ['# ' + title, ...lines(data)].join('\n') };
}
export function paging({ offset, limit }: Page) {
  return offset === undefined && limit === undefined
    ? undefined
    : { offset, limit };
}
