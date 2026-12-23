import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import type { Person } from '../core/models/person';
import { ClaudeKeyService } from './claude-key.service';
import { ClaudeService } from './claude.service';
import { hiddenNames } from './hidden-names';
import { noteMessage, noteText, readReply } from './note-reader';

const person = (id: string, name: string): Person => ({ id, name }) as Person;

describe('hiddenNames', () => {
  /** What a note is sent as, for people in Lately; IDs are their names. */
  const sent = (note: string, people: string[], talkedTo: string[] = []): string =>
    hiddenNames(
      people.map((name) => person(name, name)),
      talkedTo
    ).hide(note);

  it('hides full names and parts of them as the same person, and puts them back', () => {
    const names = hiddenNames(
      ['Sam Taylor', 'Uncle Ray', 'José'].map((name) => person(name, name)),
      []
    );
    expect(names.hide("Sam's fine. sam taylor saw Ray and José. SAMUEL didn't.")).toBe(
      "Person1's fine. Person1 saw Person2 and Person3. SAMUEL didn't."
    );
    expect(names.show("Person1's trip with person 2, not Person9")).toBe(
      "Sam Taylor's trip with Uncle Ray, not Person9"
    );
    expect(names.whoIs('Person2')).toEqual({ id: 'Uncle Ray' });
    expect([names.whoIs('Person9'), names.whoIs('Mia')]).toEqual(['nobody', 'nobody']);
    expect(names.placeholder('Uncle Ray')).toBe('Person2');
  });

  it.each([
    [
      'any case',
      'Sam lost his job. sam is sad',
      ['sam taylor'],
      'Person1 lost his job. Person1 is sad',
    ],
    ['accents', 'Jose met ZOË', ['José', 'Zoe'], 'Person1 met Person2'],
    ['no spaces', '今天和小明聊了', ['小明'], '今天和Person1聊了'],
    ['symbols', 'Saw Al (gym) [2] $&', ['Al (gym) [2] $&'], 'Saw Person1'],
    ['nobody known', 'Hi Sam', [], 'Hi Sam'],
    ['everyday words', 'I will call. Will said so', ['Will'], 'I will call. Person1 said so'],
    [
      'surnames',
      'She was so tired. So we left Ms So',
      ['Anna So'],
      'She was so tired. So we left Ms Person1',
    ],
    ['labels', 'New job at work', ['Mike (Work)'], 'New job at work'],
    ['months', 'June left in June, on June 5', ['June'], 'Person1 left in June, on June 5'],
    ['months after to and by', 'Talked to June by June', ['June'], 'Talked to Person1 by June'],
    ['apostrophes', 'O’Brien called', ["Pat O'Brien"], 'Person1 called'],
    ['Korean endings', '지민이랑 통화', ['지민'], 'Person1이랑 통화'],
    ['Chinese given names', '小明今天来了', ['王小明'], 'Person1今天来了'],
    [
      'possessives',
      "Sam's job. Sam's Mom called",
      ['Sam Taylor', "Sam's Mom"],
      "Person1's job. Person2 called",
    ],
    ['family', "Nina's Mom and her mom. Mom's ok", ['Mom'], "Nina's Mom and her mom. Person1's ok"],
  ])('handles %s', (_case, note, people, expected) => {
    expect(sent(note, people)).toBe(expected);
  });

  it('knows my mom in lowercase only when I talked to her', () => {
    const names = hiddenNames([person('m', 'mom')], ['m']);
    expect(names.placeholder('m')).toBe('Person1');
    expect(names.hide('mom has a checkup')).toBe('Person1 has a checkup');
    expect(names.whoIs('mom')).toEqual({ id: 'm' });
    const other = hiddenNames([person('m', 'Mom')], []);
    expect(other.hide('mom has a checkup')).toBe('mom has a checkup');
    expect(other.whoIs('mom')).toBe('nobody');
  });

  it('takes a shared name to be whoever I talked to, or says it could be several', () => {
    const chrises = [person('a', 'Chris Ames'), person('b', 'Chris Boyd')];
    const talkedToB = hiddenNames(chrises, ['b']);
    expect(talkedToB.hide('Chris and Ames')).toBe('Person1 and Person2');
    expect(talkedToB.whoIs('Person1')).toEqual({ id: 'b' });
    const unclear = hiddenNames(chrises, []);
    expect(unclear.hide('Chris')).toBe('Person1');
    expect([unclear.whoIs('Person1'), unclear.show('Person1')]).toEqual(['several', 'Chris']);
  });
});

describe('notes for Claude', () => {
  it('say when they were written, with the days ahead', () => {
    const message = noteMessage(noteText(['Person1', 'Person2'], 'All good'), '2026-12-30');
    expect(message).toContain('Written on Wednesday 2026-12-30.');
    expect(message).toContain('Calendar: Thursday 2026-12-31, Friday 2027-01-01,');
    expect(message).toContain('I talked to: Person1 and Person2\nNote:\nAll good');
  });

  it('are answered with news and promises, without days that do not exist', () => {
    const reply = {
      news: [
        { person: 'Person1', what: ' Surgery ', day: '2027-02-30' },
        { person: 'Person1', what: '', day: null },
      ],
      myPromises: [{ person: 'Person1', what: 'Send photos', day: '2027-02-28' }],
      people: [],
    };
    expect(readReply(JSON.stringify(reply)).items).toEqual([
      { person: 'Person1', title: 'Surgery', kind: 'theirs', day: null },
      { person: 'Person1', title: 'Send photos', kind: 'mine', day: '2027-02-28' },
    ]);
  });
});

describe('ClaudeService', () => {
  const respond = vi.fn((_url: unknown, _init: RequestInit) => Promise.resolve(new Response()));
  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', 'x-should-retry': 'false' },
    });
  let claude: ClaudeService;

  beforeEach(async () => {
    vi.stubGlobal('fetch', respond);
    respond.mockReset();
    sessionStorage.clear();
    await TestBed.inject(ClaudeKeyService).save('made-up');
    claude = TestBed.inject(ClaudeService);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the reply, asking Haiku with my key', async () => {
    respond.mockResolvedValue(
      json({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }] })
    );
    expect(await claude.readNote('Hi')).toBe('{}');
    const { body, headers } = respond.mock.calls[0][1];
    expect(JSON.parse(body as string)).toMatchObject({ model: 'claude-haiku-5-5' });
    expect(new Headers(headers).get('authorization')).toBe('Bearer made-up');
  });

  it.each([
    [json({ stop_reason: 'refusal', content: [] }), /wouldn't read/],
    [json({ stop_reason: 'max_tokens', content: [] }), /didn't finish/],
    [json({ error: { message: 'invalid x-api-key' } }, 401), /didn't accept the key/],
    [json({ error: { message: 'Your credit balance is too low' } }, 400), /out of credit/],
    [json({ error: { message: 'Overloaded' } }, 529), /had a problem/],
  ])('says what went wrong', async (response, message) => {
    respond.mockResolvedValue(response);
    await expect(claude.readNote('Hi')).rejects.toThrow(message);
  });

  it('says when there is no connection or key', async () => {
    respond.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(claude.check('made-up')).rejects.toThrow(/Couldn't reach Claude/);
    await TestBed.inject(ClaudeKeyService).remove();
    await expect(claude.readNote('Hi')).rejects.toThrow(/Add your Claude key/);
  });
});

describe('ClaudeKeyService', () => {
  it('drops a key left in the Keychain from before a reinstall', async () => {
    sessionStorage.setItem('claude-api-key', 'made-up');
    localStorage.clear();
    const keys = TestBed.inject(ClaudeKeyService);
    await keys.load();
    expect(keys.hasKey()).toBe(false);
    expect(sessionStorage.getItem('claude-api-key')).toBeNull();

    await keys.save('made-up');
    await keys.load();
    expect(keys.key()).toBe('made-up');
  });
});
