/**
 * Tests for the CLI config file loader.
 */

import {
  chmodSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultConfigFilePath,
  loadConfigFile,
} from '../../src/cli/config-file.js';

const KEYS = [
  'DUOLINGO_USERNAME',
  'DUOLINGO_JWT',
  'DUOLINGO_REGION',
  'NODE_OPTIONS_TEST',
];

describe('loadConfigFile', () => {
  let dir: string;
  let stderr: ReturnType<typeof vi.spyOn>;

  function writeConfig(content: string, mode = 0o600): string {
    const path = join(dir, 'config');
    writeFileSync(path, content);
    chmodSync(path, mode);
    return path;
  }

  function warnings(): string {
    return stderr.mock.calls.map((c: unknown[]) => String(c[0])).join('');
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'duolingo-config-'));
    stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    for (const key of KEYS) Reflect.deleteProperty(process.env, key);
  });

  afterEach(() => {
    chmodSync(dir, 0o700);
    rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
    for (const key of KEYS) Reflect.deleteProperty(process.env, key);
  });

  it('defaults to ~/.config/duolingo/config', () => {
    expect(defaultConfigFilePath()).toBe(
      join(homedir(), '.config', 'duolingo', 'config'),
    );
  });

  it('does nothing when the file does not exist', () => {
    loadConfigFile(join(dir, 'missing'));
    expect(stderr).not.toHaveBeenCalled();
  });

  it('loads the known keys and skips comments, blanks and junk', () => {
    const path = writeConfig(
      [
        '# comment',
        '',
        '  DUOLINGO_USERNAME = first  ',
        'DUOLINGO_JWT=a=b=c',
        'DUOLINGO_REGION=cn',
        '=no-key',
        'no equals sign',
      ].join('\n'),
    );

    loadConfigFile(path);

    expect(process.env.DUOLINGO_USERNAME).toBe('first');
    expect(process.env.DUOLINGO_JWT).toBe('a=b=c');
    expect(process.env.DUOLINGO_REGION).toBe('cn');
    expect(stderr).not.toHaveBeenCalled();
  });

  it('ignores unknown keys with a warning', () => {
    const path = writeConfig(
      ['NODE_OPTIONS_TEST=--require evil.js', '__proto__=polluted'].join('\n'),
    );

    loadConfigFile(path);

    expect(process.env.NODE_OPTIONS_TEST).toBeUndefined();
    expect(Object.hasOwn(process.env, '__proto__')).toBe(false);
    expect(warnings()).toContain(
      `ignoring unknown key NODE_OPTIONS_TEST in config file ${path}`,
    );
    expect(warnings()).toContain('ignoring unknown key __proto__');
  });

  const full = 'DUOLINGO_USERNAME=file\nDUOLINGO_REGION=cn\nDUOLINGO_JWT=first';

  it.each(['DUOLINGO_REGION=cn', 'DUOLINGO_JWT=second', 'DUOLINGO_USERNAME='])(
    'rejects duplicates %s',
    (line) => {
      expect(() => {
        loadConfigFile(writeConfig(full + '\n' + line));
      }).toThrow('config');
      expect(process.env.DUOLINGO_JWT).toBeUndefined();
    },
  );

  it('requires a complete matching environment or none', () => {
    const path = writeConfig(full);
    process.env.DUOLINGO_REGION = 'cn';
    expect(() => {
      loadConfigFile(path);
    }).toThrow('config');
    process.env.DUOLINGO_USERNAME = 'environment';
    expect(() => {
      loadConfigFile(path);
    }).toThrow('config');
    expect(process.env.DUOLINGO_JWT).toBeUndefined();
    process.env.DUOLINGO_JWT = 'second';
    loadConfigFile(path);
    expect(process.env.DUOLINGO_JWT).toBe('second');
    process.env.DUOLINGO_REGION = 'global';
    expect(() => {
      loadConfigFile(path);
    }).toThrow('config');
  });

  it.each([
    'DUOLINGO_REGION=cn',
    'DUOLINGO_USERNAME=file\nDUOLINGO_JWT=first',
    full.replace('cn', 'bad'),
    full.replace('first', ''),
  ])('requires explicit complete file settings %s', (content) => {
    expect(() => {
      loadConfigFile(writeConfig(content));
    }).toThrow('config');
    expect(process.env.DUOLINGO_USERNAME).toBeUndefined();
  });

  it('rejects an empty file with implicit global credentials', () => {
    process.env.DUOLINGO_USERNAME = 'environment';
    process.env.DUOLINGO_JWT = 'second';
    expect(() => {
      loadConfigFile(writeConfig(''));
    }).toThrow('config');
  });

  it('rejects untrusted files and unreadable paths', () => {
    expect(() => {
      loadConfigFile(dir);
    }).toThrow('config');
    const path = writeConfig(full, 0o644);
    expect(() => {
      loadConfigFile(path);
    }).toThrow('config');
    const link = join(dir, 'link');
    symlinkSync(path, link);
    expect(() => {
      loadConfigFile(link);
    }).toThrow('config');
    chmodSync(path, 0o600);
    vi.spyOn(process, 'getuid').mockReturnValue(-1);
    expect(() => {
      loadConfigFile(path);
    }).toThrow('config');
  });
});
