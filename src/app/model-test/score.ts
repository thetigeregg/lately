import type { ExpectedThread, ModelTestCase } from './cases';
import type { ExtractedThread, Extraction } from './extraction';

export interface CaseScore {
  /** Threads found with the right person, time, and owner. */
  threadsRight: number;
  threadsExpected: number;
  peopleRight: number;
  peopleExpected: number;
  /** Everything wrong, in plain words. Extra threads are listed for a person to judge. */
  problems: string[];
}

export function scoreExtraction(testCase: ModelTestCase, extraction: Extraction): CaseScore {
  const problems: string[] = [];
  const unmatched = [...extraction.threads];
  let threadsRight = 0;

  for (const expected of testCase.threads) {
    const index = bestMatch(expected, unmatched);
    if (index < 0) {
      problems.push(`missed: ${expected.person}, ${expected.keywords[0]}`);
      continue;
    }

    const [found] = unmatched.splice(index, 1);
    const wrong = threadProblems(expected, found);
    if (wrong.length === 0) {
      threadsRight += 1;
    }
    problems.push(...wrong.map((problem) => `${expected.keywords[0]}: ${problem}`));
  }
  problems.push(...unmatched.map((thread) => `extra: ${thread.person}, ${thread.summary}`));

  const remaining = [...extraction.people];
  let peopleRight = 0;
  for (const expected of testCase.people) {
    const { relation } = expected;
    const right = remaining.findIndex(
      (person) =>
        sameName(person.name, expected.name) &&
        (!relation || relation.some((word) => includes(person.relation, word)))
    );
    if (right >= 0) {
      peopleRight += 1;
      remaining.splice(right, 1);
      continue;
    }
    const named = remaining.find((person) => sameName(person.name, expected.name));
    problems.push(
      named
        ? `${expected.name}: relation is ${named.relation ?? 'missing'}, not ${relation?.[0] ?? ''}`
        : `missed person: ${expected.name}`
    );
  }

  problems.push(
    ...remaining
      .filter((person) => !testCase.people.some((expected) => sameName(person.name, expected.name)))
      .map((person) => `extra person: ${person.name}`)
  );

  const source = `${testCase.talkedTo} ${testCase.note}`;
  const names = [
    ...extraction.threads.map((t) => t.person),
    ...extraction.people.map((p) => p.name),
  ];
  for (const name of new Set(names)) {
    if (!includes(source, name)) {
      problems.push(`not in the note: ${name || '(blank name)'}`);
    }
  }

  return {
    threadsRight,
    threadsExpected: testCase.threads.length,
    peopleRight,
    peopleExpected: testCase.people.length,
    problems,
  };
}

/** Prefers a match on the right person, so two similar threads don't swap. */
function bestMatch(expected: ExpectedThread, threads: ExtractedThread[]): number {
  const matches = (thread: ExtractedThread): boolean =>
    expected.keywords.some((keyword) => includes(thread.summary, keyword));
  const exact = threads.findIndex(
    (thread) => matches(thread) && sameName(thread.person, expected.person)
  );
  return exact >= 0 ? exact : threads.findIndex(matches);
}

function threadProblems(expected: ExpectedThread, found: ExtractedThread): string[] {
  const problems: string[] = [];
  if (!sameName(found.person, expected.person)) {
    problems.push(`person is ${found.person}, not ${expected.person}`);
  }
  if (!sameTime(found.when, expected.when)) {
    problems.push(`time is ${found.when ?? 'missing'}, not ${expected.when ?? 'empty'}`);
  }
  if (found.owner !== (expected.owner ?? 'them')) {
    problems.push(`owner is ${found.owner}`);
  }
  return problems;
}

/** The same time apart from leading words, so "in the spring" is "spring". */
function sameTime(found: string | null, expected: string | null): boolean {
  if (found === null || expected === null) {
    return found === expected;
  }
  const core = (text: string): string => normalize(text).replace(/^((on|in|at|by|the) )+/, '');
  return core(found) === core(expected);
}

function sameName(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

function includes(text: string | null, part: string): boolean {
  return text !== null && normalize(text).includes(normalize(part));
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[’‘]/g, "'").trim();
}
