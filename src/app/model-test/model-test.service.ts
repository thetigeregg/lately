import { Injectable } from '@angular/core';
import { LocalLLM } from '@capacitor/local-llm';
import type { ModelTestCase } from './cases';
import {
  EXTRACTION_INSTRUCTIONS,
  buildExtractionPrompt,
  parseExtraction,
  type ParseResult,
} from './extraction';
import { scoreExtraction, type CaseScore } from './score';

export interface CaseResult {
  testCase: ModelTestCase;
  seconds: number;
  reply: string;
  /** `failed` = the model returned an error, such as a refusal. */
  status: ParseResult['status'] | 'failed';
  /** Why there's no score. */
  reason: string | null;
  score: CaseScore | null;
}

const TIMEOUT_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class ModelTestService {
  async availability(): Promise<string> {
    try {
      return (await LocalLLM.systemAvailability()).status;
    } catch (error: unknown) {
      return errorText(error);
    }
  }

  async run(testCase: ModelTestCase): Promise<CaseResult> {
    const started = performance.now();
    const seconds = (): number => (performance.now() - started) / 1000;

    let reply: string;
    try {
      // No sessionId: every note gets a fresh session, so notes can't affect each other.
      const response = await withTimeout(
        LocalLLM.prompt({
          instructions: EXTRACTION_INSTRUCTIONS,
          prompt: buildExtractionPrompt(testCase.talkedTo, testCase.note),
          options: { temperature: 0, maximumOutputTokens: 800 },
        })
      );
      reply = response.text;
    } catch (error: unknown) {
      const reason = errorText(error);
      return { testCase, seconds: seconds(), reply: '', status: 'failed', reason, score: null };
    }

    const elapsed = seconds();
    const parsed = parseExtraction(reply);
    return parsed.status === 'invalid'
      ? { testCase, seconds: elapsed, reply, status: 'invalid', reason: parsed.reason, score: null }
      : {
          testCase,
          seconds: elapsed,
          reply,
          status: parsed.status,
          reason: null,
          score: scoreExtraction(testCase, parsed.extraction),
        };
  }
}

export interface Totals {
  usable: number;
  threadsRight: number;
  threadsExpected: number;
  peopleRight: number;
  peopleExpected: number;
  averageSeconds: number;
}

/** Notes without a usable answer count as having found nothing. */
export function totals(results: readonly CaseResult[]): Totals {
  const sum = (value: (result: CaseResult) => number): number =>
    results.reduce((total, result) => total + value(result), 0);
  return {
    usable: results.filter((result) => result.score).length,
    threadsRight: sum((result) => result.score?.threadsRight ?? 0),
    threadsExpected: sum((result) => result.testCase.threads.length),
    peopleRight: sum((result) => result.score?.peopleRight ?? 0),
    peopleExpected: sum((result) => result.testCase.people.length),
    averageSeconds: results.length > 0 ? sum((result) => result.seconds) / results.length : 0,
  };
}

export function buildReport(results: readonly CaseResult[]): string {
  const t = totals(results);
  const lines = [
    `Lately model test: ${String(t.usable)}/${String(results.length)} usable, ` +
      `threads ${String(t.threadsRight)}/${String(t.threadsExpected)}, ` +
      `people ${String(t.peopleRight)}/${String(t.peopleExpected)}, ` +
      `average ${t.averageSeconds.toFixed(1)}s`,
  ];
  for (const result of results) {
    lines.push('', `[${result.testCase.id}] ${result.status}, ${result.seconds.toFixed(1)}s`);
    if (result.reason) {
      lines.push(`reason: ${result.reason}`);
    }
    lines.push(...(result.score?.problems ?? []).map((problem) => `- ${problem}`));
    if (result.reply) {
      lines.push(result.reply.trim());
    }
  }
  return lines.join('\n');
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('no answer after 60 seconds'));
    }, TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => {
    clearTimeout(timer);
  });
}
