/** Stands for the app's owner in a relationship. Not a stored person. */
export const ME_ID = 'me';

export type RelationshipType =
  'spouse' | 'partner' | 'parent' | 'child' | 'sibling' | 'friend' | 'coworker' | 'custom';

export const RELATIONSHIP_TYPES: readonly RelationshipType[] = [
  'spouse',
  'partner',
  'parent',
  'child',
  'sibling',
  'friend',
  'coworker',
  'custom',
];

/** Read as "`fromId` is `toId`'s `type`": from Leo to Sam, `child` = Leo is Sam's child. */
export interface Relationship {
  id: string;
  fromId: string;
  toId: string;
  type: RelationshipType;
  /** For `custom`: what `fromId` is to `toId`, such as "boss". Empty otherwise. */
  label: string;
  /** For `custom`: what `toId` is to `fromId`, such as "employee". */
  reverseLabel: string;
}

/** Someone's connection as seen from one person's page. */
export interface Connection {
  relationshipId: string;
  otherId: string;
  /** What the other person is to the one whose page it is. */
  role: string;
}

/** The relationship as seen by `viewerId`, or null if they aren't part of it. */
export function connectionFor(relationship: Relationship, viewerId: string): Connection | null {
  const { id, fromId, toId, type, label, reverseLabel } = relationship;
  if (viewerId === toId) {
    return { relationshipId: id, otherId: fromId, role: type === 'custom' ? label : type };
  }
  if (viewerId === fromId) {
    return { relationshipId: id, otherId: toId, role: reverseRole(type, reverseLabel) };
  }
  return null;
}

function reverseRole(type: RelationshipType, reverseLabel: string): string {
  switch (type) {
    case 'custom':
      return reverseLabel;
    case 'parent':
      return 'child';
    case 'child':
      return 'parent';
    default:
      return type;
  }
}

/** Whether two relationships say the same thing, whichever way round they were entered. */
export function isSameRelationship(a: Relationship, b: Relationship): boolean {
  const from = connectionFor(b, a.fromId);
  const to = connectionFor(b, a.toId);
  return (
    from?.otherId === a.toId &&
    from.role === connectionFor(a, a.fromId)?.role &&
    to?.role === connectionFor(a, a.toId)?.role
  );
}

/** What the other side is, for common words that don't read the same both ways. */
const REVERSE_WORDS = new Map(
  Object.entries({
    child:
      'mother father mom mum mam dad mama papa mommy mummy daddy stepmother stepmom stepmum stepfather stepdad',
    parent: 'son daughter kid baby stepson stepdaughter stepchild',
    spouse: 'husband wife',
    partner: 'boyfriend girlfriend',
    sibling: 'brother sister twin',
    'niece or nephew': 'aunt auntie uncle',
    'aunt or uncle': 'niece nephew',
    grandchild:
      'grandmother grandma granny gran nana nan grandfather grandpa granddad grandad grandparent',
    grandparent: 'grandson granddaughter grandchild',
    'child-in-law': 'mother-in-law father-in-law parent-in-law',
    'parent-in-law': 'son-in-law daughter-in-law child-in-law',
    'sibling-in-law': 'brother-in-law sister-in-law',
    godchild: 'godmother godfather godparent',
    godparent: 'godson goddaughter godchild',
    employee: 'boss manager supervisor employer',
    boss: 'employee',
    student: 'teacher professor tutor',
    teacher: 'student pupil',
    mentee: 'mentor',
    mentor: 'mentee',
    tenant: 'landlord landlady',
    landlord: 'tenant',
  }).flatMap(([reverse, words]) => words.split(' ').map((word) => [word, reverse] as const))
);

/** Turns a typed word such as "friend", "mother", or "roommate" into a relationship. */
export function relationFromWord(
  word: string
): Pick<Relationship, 'type' | 'label' | 'reverseLabel'> {
  const label = word.trim();
  const key = label.toLowerCase();
  const type = RELATIONSHIP_TYPES.find((known) => known === key && known !== 'custom');
  return type
    ? { type, label: '', reverseLabel: '' }
    : { type: 'custom', label, reverseLabel: REVERSE_WORDS.get(key) ?? label };
}

/** A choice such as "sibling", with more specific words for each side. */
export interface RelationChoice {
  /** The neutral word, which always comes first among the words. */
  name: string;
  words: readonly string[];
  /** What the other side can be; the neutral word first. */
  reverseWords: readonly string[];
}

const SPOUSE = ['spouse', 'husband', 'wife'];
const PARTNER = ['partner', 'boyfriend', 'girlfriend'];
const PARENT = ['parent', 'mother', 'father'];
const CHILD = ['child', 'son', 'daughter'];
const SIBLING = ['sibling', 'brother', 'sister'];
const GRANDPARENT = ['grandparent', 'grandmother', 'grandfather'];
const GRANDCHILD = ['grandchild', 'grandson', 'granddaughter'];
const AUNT_OR_UNCLE = ['aunt or uncle', 'aunt', 'uncle'];
const NIECE_OR_NEPHEW = ['niece or nephew', 'niece', 'nephew'];

const PARENT_IN_LAW = ['parent-in-law', 'mother-in-law', 'father-in-law'];
const CHILD_IN_LAW = ['child-in-law', 'son-in-law', 'daughter-in-law'];
const SIBLING_IN_LAW = ['sibling-in-law', 'brother-in-law', 'sister-in-law'];

/** What someone can be to someone else, besides a description of my own. */
export const RELATION_CHOICES: readonly RelationChoice[] = [
  [SPOUSE, SPOUSE],
  [PARTNER, PARTNER],
  [PARENT, CHILD],
  [CHILD, PARENT],
  [SIBLING, SIBLING],
  [GRANDPARENT, GRANDCHILD],
  [GRANDCHILD, GRANDPARENT],
  [AUNT_OR_UNCLE, NIECE_OR_NEPHEW],
  [NIECE_OR_NEPHEW, AUNT_OR_UNCLE],
  [['cousin'], ['cousin']],
  [PARENT_IN_LAW, CHILD_IN_LAW],
  [CHILD_IN_LAW, PARENT_IN_LAW],
  [SIBLING_IN_LAW, SIBLING_IN_LAW],
  [['friend'], ['friend']],
  [['coworker'], ['coworker']],
].map(([words, reverseWords]) => ({ name: words[0], words, reverseWords }));

/** Stores two chosen words: as a known type if it says the same, or else as a custom one. */
export function relationFromWords(
  word: string,
  reverseWord: string
): Pick<Relationship, 'type' | 'label' | 'reverseLabel'> {
  const type = RELATIONSHIP_TYPES.find((known) => known === word && known !== 'custom');
  return type && reverseRole(type, '') === reverseWord
    ? { type, label: '', reverseLabel: '' }
    : { type: 'custom', label: word, reverseLabel: reverseWord };
}

/**
 * The words for `stored` once `added` is entered for the same two people, or
 * null if they're different connections. "Brother" refines "sibling"; a neutral
 * word leaves a specific one as it is.
 */
export function refinedBy(
  stored: Relationship,
  added: Relationship
): Pick<Relationship, 'type' | 'label' | 'reverseLabel'> | null {
  const refine = (viewerId: string): string | null => {
    const before = connectionFor(stored, viewerId);
    const after = connectionFor(added, viewerId);
    if (!before || !after || before.otherId !== after.otherId) {
      return null;
    }
    const choice = RELATION_CHOICES.find(({ words }) => words.includes(before.role.toLowerCase()));
    if (!choice?.words.includes(after.role.toLowerCase())) {
      return null;
    }
    return after.role === choice.name ? before.role : after.role;
  };
  // `label` is what `fromId` is to `toId`, so it's what `toId` sees.
  const word = refine(stored.toId);
  const reverseWord = refine(stored.fromId);
  return word && reverseWord ? relationFromWords(word, reverseWord) : null;
}
