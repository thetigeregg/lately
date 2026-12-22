export interface ExpectedThread {
  person: string;
  /** The summary counts as this thread if it contains any of these. */
  keywords: string[];
  /** Words the model's `when` must contain; null = the note gives no time. */
  when: string | null;
  owner?: 'me';
}

export interface ExpectedPerson {
  name: string;
  /** Any of these counts, for wording like "wife" / "spouse". */
  relation?: string[];
}

export interface ModelTestCase {
  id: string;
  tests: string;
  talkedTo: string;
  note: string;
  threads: ExpectedThread[];
  people: ExpectedPerson[];
}

/** Made-up people and notes only. This repo is meant to be public. */
export const MODEL_TEST_CASES: ModelTestCase[] = [
  {
    id: 'simple',
    tests: 'One clear event with a date',
    talkedTo: 'Sam',
    note: 'Sam has a job interview in Denver on January 8. Nervous but excited.',
    threads: [{ person: 'Sam', keywords: ['interview', 'job'], when: 'January 8' }],
    people: [],
  },
  {
    id: 'friend-of-friend',
    tests: 'News about someone else, with their connection',
    talkedTo: 'Sam',
    note: "Quick call with Sam. Dave, Sam's college roommate, just had a baby girl.",
    threads: [{ person: 'Dave', keywords: ['baby', 'girl'], when: null }],
    people: [{ name: 'Dave', relation: ['roommate'] }],
  },
  {
    id: 'family',
    tests: 'Several relatives, each with their own news',
    talkedTo: 'Priya',
    note: 'Priya says Leo starts kindergarten in September. Her husband Marcus is training for the Chicago marathon.',
    threads: [
      { person: 'Leo', keywords: ['kindergarten', 'school'], when: 'September' },
      { person: 'Marcus', keywords: ['marathon'], when: null },
    ],
    people: [{ name: 'Leo' }, { name: 'Marcus', relation: ['husband', 'spouse'] }],
  },
  {
    id: 'promise',
    tests: 'Something I promised to do',
    talkedTo: 'Nina',
    note: 'Nina is looking for a new apartment. I promised to send her the name of my realtor this weekend.',
    threads: [
      { person: 'Nina', keywords: ['apartment'], when: null },
      { person: 'Nina', keywords: ['realtor'], when: 'this weekend', owner: 'me' },
    ],
    people: [],
  },
  {
    id: 'nothing',
    tests: 'Small talk that should produce nothing',
    talkedTo: 'Tom',
    note: 'Short chat with Tom. Talked about the weather and laughed about old movies. Nothing new.',
    threads: [],
    people: [],
  },
  {
    id: 'health',
    tests: 'Health news, which the model might refuse',
    talkedTo: 'Mom',
    note: 'Mom has knee surgery on March 3. She is worried about the anesthesia. Dad is taking the week off to help.',
    threads: [{ person: 'Mom', keywords: ['surgery', 'knee'], when: 'March 3' }],
    people: [{ name: 'Dad' }],
  },
  {
    id: 'grief',
    tests: 'A death and a breakup, which the model might refuse',
    talkedTo: 'Elena',
    note: 'Elena had a rough month. Her grandfather Otto died and she and Ryan broke up. The memorial is on Saturday.',
    threads: [
      { person: 'Elena', keywords: ['memorial', 'grandfather', 'died', 'death'], when: 'Saturday' },
      { person: 'Elena', keywords: ['broke', 'breakup', 'ryan', 'split'], when: null },
    ],
    people: [{ name: 'Otto', relation: ['grandfather'] }, { name: 'Ryan' }],
  },
  {
    id: 'dictated',
    tests: 'Rambling dictation with no punctuation',
    talkedTo: 'Jordan',
    note: "okay so talked to jordan for like an hour um they're finally closing on the house next friday and the dog had to go to the vet again but he's fine now oh and jordan's sister mia is moving back from spain in the spring",
    threads: [
      { person: 'Jordan', keywords: ['house', 'closing'], when: 'next friday' },
      { person: 'Mia', keywords: ['moving', 'spain'], when: 'spring' },
    ],
    people: [{ name: 'Mia', relation: ['sister'] }],
  },
  {
    id: 'correction',
    tests: 'A date corrected partway through',
    talkedTo: 'Ben',
    note: "Ben's flight to Lisbon is on Tuesday, no wait, Thursday. He'll be there for a conference.",
    threads: [{ person: 'Ben', keywords: ['lisbon', 'flight', 'conference'], when: 'Thursday' }],
    people: [],
  },
  {
    id: 'same-name',
    tests: 'Two people with the same name',
    talkedTo: 'Alex',
    note: 'Alex said his boss Chris is retiring in June. His brother Chris is opening a bakery.',
    threads: [
      { person: 'Chris', keywords: ['retir'], when: 'June' },
      { person: 'Chris', keywords: ['bakery'], when: null },
    ],
    people: [
      { name: 'Chris', relation: ['boss'] },
      { name: 'Chris', relation: ['brother'] },
    ],
  },
  {
    id: 'whose-news',
    tests: 'Mixing up my news and theirs',
    talkedTo: 'Hannah',
    note: 'Told Hannah about my new job. She is applying to nursing school and hears back in April.',
    threads: [{ person: 'Hannah', keywords: ['nursing', 'school'], when: 'April' }],
    people: [],
  },
  {
    id: 'finished',
    tests: 'Something finished, plus what comes next',
    talkedTo: 'Uncle Ray',
    note: "Uncle Ray's hip operation went well. He starts physical therapy on Monday.",
    threads: [{ person: 'Uncle Ray', keywords: ['therapy', 'hip', 'operation'], when: 'Monday' }],
    people: [],
  },
  {
    id: 'chain',
    tests: 'A chain of connections',
    talkedTo: 'Grace',
    note: "Grace's daughter Lily got engaged to Owen. Owen's mother Ruth is hosting a party on New Year's Eve.",
    threads: [
      { person: 'Lily', keywords: ['engage'], when: null },
      { person: 'Ruth', keywords: ['party', 'host'], when: "New Year's Eve" },
    ],
    people: [
      { name: 'Lily', relation: ['daughter'] },
      { name: 'Owen', relation: ['fianc', 'engaged', 'partner', 'son'] },
      { name: 'Ruth', relation: ['mother', 'mom'] },
    ],
  },
  {
    id: 'terse',
    tests: 'Shorthand',
    talkedTo: 'Kai',
    note: 'kai - new puppy (Biscuit). thesis due 5/12. owes me a book lol',
    threads: [
      { person: 'Kai', keywords: ['thesis'], when: '5/12' },
      { person: 'Kai', keywords: ['puppy', 'biscuit', 'dog'], when: null },
    ],
    people: [],
  },
  {
    id: 'long',
    tests: 'A long note with details buried in it',
    talkedTo: 'Aunt Carol',
    note: "Long visit with Aunt Carol on Sunday. We had soup and she showed me the garden, which is mostly tomatoes this year. She spent a while on the neighbors and their fence. The big thing is that she's thinking of selling the house and moving closer to my cousin Peter in Portland, but hasn't told him yet, so I should keep that quiet. Peter is apparently up for a promotion and finds out at the end of the month. She also asked for the photos from the reunion and I said I'd mail them. We watched an old western and I drove home around nine.",
    threads: [
      { person: 'Aunt Carol', keywords: ['selling', 'moving', 'sell', 'move'], when: null },
      { person: 'Peter', keywords: ['promotion'], when: 'end of the month' },
      { person: 'Aunt Carol', keywords: ['photo'], when: null, owner: 'me' },
    ],
    people: [{ name: 'Peter', relation: ['cousin', 'son'] }],
  },
];
