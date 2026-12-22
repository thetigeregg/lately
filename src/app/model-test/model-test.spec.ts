import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { MODEL_TEST_CASES, type ModelTestCase } from './cases';
import { parseExtraction, type Extraction } from './extraction';
import { ModelTestPage } from './model-test.page';
import { ModelTestService, buildReport, totals } from './model-test.service';
import { scoreExtraction } from './score';

const llm = vi.hoisted(() => ({ prompt: vi.fn(), systemAvailability: vi.fn() }));
const clipboard = vi.hoisted(() => ({ write: vi.fn(() => Promise.resolve()) }));
vi.mock('@capacitor/local-llm', () => ({ LocalLLM: llm }));
vi.mock('@capacitor/clipboard', () => ({ Clipboard: clipboard }));

function caseById(id: string): ModelTestCase {
  const found = MODEL_TEST_CASES.find((testCase) => testCase.id === id);
  if (!found) {
    throw new Error(`no case ${id}`);
  }
  return found;
}

/** The answer a perfect model would give. */
function perfect(testCase: ModelTestCase): Extraction {
  return {
    threads: testCase.threads.map((thread) => ({
      person: thread.person,
      summary: thread.keywords[0],
      when: thread.when,
      owner: thread.owner ?? 'them',
    })),
    people: testCase.people.map((person) => ({
      name: person.name,
      relatedTo: null,
      relation: person.relation?.[0] ?? null,
    })),
  };
}

/** The same answer as the model would write it. */
function asReply({ threads, people }: Extraction): string {
  const entries = (owner: 'them' | 'me') =>
    threads
      .filter((thread) => thread.owner === owner)
      .map(({ person, summary, when }) => ({ person, summary, when }));
  return JSON.stringify({ news: entries('them'), myPromises: entries('me'), people });
}

describe('parseExtraction', () => {
  const json = '{"news":[],"myPromises":[],"people":[]}';

  it('accepts bare JSON, and marks wrapped JSON as repaired', () => {
    expect(parseExtraction(` ${json}\n`).status).toBe('valid');
    expect(parseExtraction('```json\n' + json + '\n```').status).toBe('repaired');
  });

  it.each([
    ['Sorry, I cannot help.', 'no JSON object'],
    ['{"news":[}', 'malformed'],
    ['{"news":[]}', 'not a list'],
    ['{"news":[{"person":"Sam"}],"myPromises":[],"people":[]}', 'a thread'],
    ['{"news":[],"myPromises":[],"people":[{"name":"Sam"}]}', 'a person'],
  ])('rejects %s', (reply, reason) => {
    expect(parseExtraction(reply)).toEqual({
      status: 'invalid',
      reason: expect.stringContaining(reason) as string,
    });
  });
});

it('tells my promises apart from their news', () => {
  const answer = perfect(caseById('promise'));
  expect(parseExtraction(asReply(answer))).toEqual({ status: 'valid', extraction: answer });
});

describe('scoreExtraction', () => {
  it.each(MODEL_TEST_CASES)('gives a perfect answer full marks: $id', (testCase) => {
    const score = scoreExtraction(testCase, perfect(testCase));
    expect(score.problems).toEqual([]);
    expect(score.threadsRight).toBe(testCase.threads.length);
    expect(score.peopleRight).toBe(testCase.people.length);
  });

  it('reports a wrong person, time, and owner', () => {
    const score = scoreExtraction(caseById('simple'), {
      threads: [{ person: 'Denver', summary: 'Job interview', when: null, owner: 'me' }],
      people: [],
    });
    expect(score.threadsRight).toBe(0);
    expect(score.problems).toEqual([
      'interview: person is Denver, not Sam',
      'interview: time is missing, not January 8',
      'interview: owner is me',
    ]);
  });

  it('rejects a time with extra words, but not a leading "on"', () => {
    const score = (when: string) =>
      scoreExtraction(caseById('correction'), {
        threads: [{ person: 'Ben', summary: 'flight', when, owner: 'them' }],
        people: [],
      }).threadsRight;
    expect(score('Tuesday, Thursday')).toBe(0);
    expect(score('on Thursday')).toBe(1);
  });

  it('reports a place listed as a person', () => {
    const score = scoreExtraction(caseById('simple'), {
      threads: [],
      people: [{ name: 'Denver', relatedTo: 'Sam', relation: 'location' }],
    });
    expect(score.problems).toContain('extra person: Denver');
  });

  it('reports missed, extra, and invented items', () => {
    const score = scoreExtraction(caseById('friend-of-friend'), {
      threads: [{ person: 'Zoe', summary: 'Went skiing', when: null, owner: 'them' }],
      people: [{ name: 'Dave', relatedTo: 'Sam', relation: 'cousin' }],
    });
    expect(score.problems).toEqual([
      'missed: Dave, baby',
      'extra: Zoe, Went skiing',
      'Dave: relation is cousin, not roommate',
      'not in the note: Zoe',
    ]);
  });
});

describe('ModelTestService', () => {
  const service = new ModelTestService();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('scores a good reply and counts failures as finding nothing', async () => {
    const simple = caseById('simple');
    llm.prompt.mockResolvedValueOnce({ text: asReply(perfect(simple)) });
    llm.prompt.mockRejectedValueOnce(new Error('guardrail'));
    llm.prompt.mockResolvedValueOnce({ text: 'no' });

    const results = [
      await service.run(simple),
      await service.run(simple),
      await service.run(simple),
    ];

    expect(results.map((result) => result.status)).toEqual(['valid', 'failed', 'invalid']);
    expect(totals(results)).toMatchObject({ usable: 1, threadsRight: 1, threadsExpected: 3 });
    expect(buildReport(results)).toContain('reason: guardrail');
  });

  it('reports why the model is unavailable', async () => {
    llm.systemAvailability.mockRejectedValueOnce(new Error('not implemented'));
    expect(await service.availability()).toBe('not implemented');
  });
});

describe('ModelTestPage', () => {
  it('runs every note, then copies the report', async () => {
    llm.prompt.mockResolvedValue({ text: '{"news":[],"myPromises":[],"people":[]}' });
    TestBed.overrideComponent(ModelTestPage, { set: { template: '', imports: [] } });
    await TestBed.compileComponents();
    const page = TestBed.createComponent(ModelTestPage).componentInstance;

    await page.run();
    await page.copyReport();

    expect(page.results()).toHaveLength(MODEL_TEST_CASES.length);
    expect(page.running()).toBe(false);
    expect(clipboard.write).toHaveBeenCalledWith({
      string: expect.stringContaining('Lately model test: 15/15 usable') as string,
    });
  });
});
