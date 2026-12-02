import type { Block } from './types.js';

/**
 * Stream-aware block parser for the Videohub Ethernet protocol.
 * Buffers arbitrary chunks across TCP packet boundaries and yields complete Block objects.
 */
export class StreamParser {
  private buffer: string = '';

  /**
   * Feed an incoming data chunk into the parser and return all complete Blocks parsed.
   */
  public feed(chunk: string): Block[] {
    this.buffer += chunk;
    const blocks: Block[] = [];

    while (true) {
      // Find delimiter: a blank line (\r?\n\r?\n or \n\n)
      const match = this.buffer.match(/^(.*?)(?:\r?\n\r?\n)/s);
      if (!match || match[0] === undefined || match[1] === undefined) {
        break;
      }

      const fullMatch = match[0];
      const rawBlockContent = match[1];
      this.buffer = this.buffer.slice(fullMatch.length);

      const block = this.parseRawBlock(rawBlockContent);
      if (block) {
        blocks.push(block);
      }
    }

    return blocks;
  }

  /**
   * Parse a single block string (content preceding the double newline).
   */
  private parseRawBlock(raw: string): Block | null {
    const trimmed = raw.trim();
    if (!trimmed) {
      return null;
    }

    const lines = trimmed.split(/\r?\n/);
    const firstLine = lines[0]?.trim();
    if (!firstLine) {
      return null;
    }

    // Special replies without colon
    if (firstLine === 'ACK' || firstLine === 'NAK') {
      return {
        name: firstLine,
        lines: [],
      };
    }

    // Standard block header ends with a colon
    let blockName = firstLine;
    if (blockName.endsWith(':')) {
      blockName = blockName.slice(0, -1).trim();
    }

    const bodyLines = lines.slice(1).map((l) => l.trim()).filter((l) => l.length > 0);

    return {
      name: blockName,
      lines: bodyLines,
    };
  }

  /**
   * Reset internal buffer (e.g. upon socket reset or disconnect).
   */
  public reset(): void {
    this.buffer = '';
  }

  /**
   * Get the unparsed buffer contents (for debugging / diagnostics).
   */
  public getPendingBuffer(): string {
    return this.buffer;
  }
}
