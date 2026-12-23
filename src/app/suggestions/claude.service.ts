import { Injectable, inject } from '@angular/core';
import type Anthropic from '@anthropic-ai/sdk';
import { ClaudeKeyService } from './claude-key.service';
import { INSTRUCTIONS, REPLY_SCHEMA } from './note-reader';

const MODEL = 'claude-haiku-5-5';
const TIMEOUT_MS = 30_000;

/** The only place that talks to Claude. Errors say what I can do about them. */
@Injectable({ providedIn: 'root' })
export class ClaudeService {
  private readonly keys = inject(ClaudeKeyService);

  /** Checks a key without spending anything. */
  async check(key: string): Promise<void> {
    await this.run(key, (client) => client.models.retrieve(MODEL));
  }

  /** Sends one message about a note and returns the reply, as JSON. */
  async readNote(message: string): Promise<string> {
    const key = this.keys.key();
    if (!key) {
      throw new Error('Add your Claude key in Settings first.');
    }
    const reply = await this.run(key, (client) =>
      client.messages.create({
        model: MODEL,
        max_tokens: 8000,
        system: INSTRUCTIONS,
        messages: [{ role: 'user', content: message }],
        output_config: {
          effort: 'medium',
          format: { type: 'json_schema', schema: REPLY_SCHEMA },
        },
      })
    );
    if (reply.stop_reason === 'refusal') {
      throw new Error("Claude wouldn't read this note. You can still add follow-ups yourself.");
    }
    if (reply.stop_reason !== 'end_turn') {
      throw new Error("Claude didn't finish reading this note. Try again.");
    }
    return reply.content.flatMap((block) => (block.type === 'text' ? block.text : [])).join('');
  }

  private async run<T>(key: string, request: (client: Anthropic) => Promise<T>): Promise<T> {
    // Loaded on first use, since most of the time it isn't needed.
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    try {
      return await request(
        new Anthropic({
          apiKey: key,
          // Meant to keep keys out of public web pages. This one is mine, on my phone.
          dangerouslyAllowBrowser: true,
          timeout: TIMEOUT_MS,
          maxRetries: 1,
        })
      );
    } catch (error: unknown) {
      if (error instanceof Anthropic.APIConnectionError) {
        throw new Error("Couldn't reach Claude. Check your connection and try again.", {
          cause: error,
        });
      }
      if (
        error instanceof Anthropic.AuthenticationError ||
        error instanceof Anthropic.PermissionDeniedError
      ) {
        throw new Error("Claude didn't accept the key. Check it in Settings.", { cause: error });
      }
      if (error instanceof Anthropic.APIError && /credit balance/i.test(error.message)) {
        throw new Error('Your Claude account is out of credit. Add some in the Claude Console.', {
          cause: error,
        });
      }
      throw new Error('Claude had a problem. Try again in a moment.', { cause: error });
    }
  }
}
