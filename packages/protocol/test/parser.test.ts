import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StreamParser } from '../src/parser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('StreamParser', () => {
  it('parses a single block with header and lines', () => {
    const parser = new StreamParser();
    const blocks = parser.feed('PROTOCOL PREAMBLE:\nVersion: 2.8\n\n');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      name: 'PROTOCOL PREAMBLE',
      lines: ['Version: 2.8'],
    });
  });

  it('parses multiple blocks in a single chunk', () => {
    const parser = new StreamParser();
    const chunk = 'PING:\n\nACK\n\nVIDEO OUTPUT LOCKS:\n0 U\n1 O\n\n';
    const blocks = parser.feed(chunk);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]?.name).toBe('PING');
    expect(blocks[1]?.name).toBe('ACK');
    expect(blocks[2]?.name).toBe('VIDEO OUTPUT LOCKS');
    expect(blocks[2]?.lines).toEqual(['0 U', '1 O']);
  });

  it('buffers partial blocks across chunk boundaries', () => {
    const parser = new StreamParser();
    expect(parser.feed('VIDEO OUTPUT ')).toEqual([]);
    expect(parser.feed('ROUTING:\n0 ')).toEqual([]);
    expect(parser.feed('5\n1 6\n')).toEqual([]);
    const blocks = parser.feed('\n');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      name: 'VIDEO OUTPUT ROUTING',
      lines: ['0 5', '1 6'],
    });
  });

  it('handles CRLF (\\r\\n) transparently', () => {
    const parser = new StreamParser();
    const chunk = 'CONFIGURATION:\r\nTake Mode: true\r\n\r\n';
    const blocks = parser.feed(chunk);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.name).toBe('CONFIGURATION');
    expect(blocks[0]?.lines).toEqual(['Take Mode: true']);
  });

  it('clears buffer on reset()', () => {
    const parser = new StreamParser();
    parser.feed('INCOMPLETE BLOCK:');
    expect(parser.getPendingBuffer()).toBe('INCOMPLETE BLOCK:');
    parser.reset();
    expect(parser.getPendingBuffer()).toBe('');
  });

  // Fuzz testing: slice the 40x40 fixture at every single byte index offset
  it('yields identical blocks when sliced at any arbitrary byte offset', () => {
    const fixturePath = path.resolve(__dirname, 'fixtures/vh-40x40-12g.txt');
    const fixture = fs.readFileSync(fixturePath, 'utf8');

    // Reference parse (in one single feed)
    const refParser = new StreamParser();
    const goldenBlocks = refParser.feed(fixture);
    expect(goldenBlocks.length).toBeGreaterThan(5);

    // Test slicing at every byte index across the full length
    for (let i = 1; i < fixture.length; i++) {
      const chunk1 = fixture.slice(0, i);
      const chunk2 = fixture.slice(i);

      const splitParser = new StreamParser();
      const blocks1 = splitParser.feed(chunk1);
      const blocks2 = splitParser.feed(chunk2);
      const totalBlocks = [...blocks1, ...blocks2];

      expect(totalBlocks).toEqual(goldenBlocks);
    }
  });

  it('handles 1-byte chunk streams (extreme packet fragmentation)', () => {
    const text = 'PING:\n\nACK\n\n';
    const parser = new StreamParser();
    const result: any[] = [];
    for (const char of text) {
      const blocks = parser.feed(char);
      result.push(...blocks);
    }
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('PING');
    expect(result[1].name).toBe('ACK');
  });
});
