import { describe, expect, it } from 'vitest';
import {
  conflictStrategySchema,
  folderTreeSchema,
  moveRequestSchema,
  pathNameSchema,
  relativePathSchema,
} from './files.schema.ts';

describe('relativePathSchema', () => {
  it('accepts the root and nested POSIX paths', () => {
    for (const value of ['', 'Rock', 'Rock/1990s/Live']) {
      expect(relativePathSchema.parse(value)).toBe(value);
    }
  });

  it.each(['../outside', 'Rock/../../etc', '/etc/passwd', 'C:/music', 'Rock\\1990s', 'a\0b'])(
    'rejects %j',
    (value) => {
      expect(relativePathSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('pathNameSchema', () => {
  it('trims a normal name', () => {
    expect(pathNameSchema.parse('  New folder ')).toBe('New folder');
  });

  it.each(['', '   ', 'a/b', 'a\\b', '..', '.', 'my..folder', 'nul\0'])('rejects %j', (value) => {
    expect(pathNameSchema.safeParse(value).success).toBe(false);
  });
});

describe('folderTreeSchema', () => {
  it('parses a nested tree', () => {
    const tree = { name: 'Music', path: '', children: [{ name: 'Jazz', path: 'Jazz', children: [] }] };
    expect(folderTreeSchema.parse(tree)).toEqual(tree);
  });
});

describe('conflictStrategySchema', () => {
  it('accepts only replace, keepBoth and skip', () => {
    for (const value of ['replace', 'keepBoth', 'skip']) {
      expect(conflictStrategySchema.parse(value)).toBe(value);
    }
    expect(conflictStrategySchema.safeParse('overwrite').success).toBe(false);
  });
});

describe('moveRequestSchema', () => {
  it('requires at least one item and a safe destination', () => {
    expect(moveRequestSchema.safeParse({ items: [], destination: '' }).success).toBe(false);
    expect(moveRequestSchema.safeParse({ items: ['a.mp3'], destination: '../x' }).success).toBe(false);
    expect(moveRequestSchema.parse({ items: ['a.mp3'], destination: 'Rock' })).toEqual({
      items: ['a.mp3'],
      destination: 'Rock',
    });
  });
});
