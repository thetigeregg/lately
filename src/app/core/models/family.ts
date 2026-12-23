import {
  RELATION_CHOICES,
  connectionFor,
  type RelationChoice,
  type Relationship,
} from './relationship';

const FEMININE = new Set(
  'wife girlfriend mother daughter sister grandmother granddaughter aunt niece mother-in-law daughter-in-law sister-in-law'.split(
    ' '
  )
);
const MASCULINE = new Set(
  'husband boyfriend father son brother grandfather grandson uncle nephew father-in-law son-in-law brother-in-law'.split(
    ' '
  )
);

/** Other words for the same, as typed for someone new. */
const SAME_AS = new Map(
  Object.entries({
    mother: 'mom mum mam mama mommy mummy',
    father: 'dad dada papa daddy',
    child: 'kid baby',
    sibling: 'twin',
    grandmother: 'grandma granny gran nana nan',
    grandfather: 'grandpa granddad grandad',
    aunt: 'auntie',
  }).flatMap(([word, others]) => others.split(' ').map((other) => [other, word] as const))
);

type Rule = readonly [first: string, then: string, result: string];

/** Someone who's probably family, going by the connections already there. */
export interface FamilySuggestion {
  otherId: string;
  /** What they are to the person whose page it is, and the other way round. */
  role: string;
  reverseRole: string;
  /** The neutral word for `role`, and for `reverseRole`. */
  kin: string;
  reverseKin: string;
}

/**
 * "A is `first` of M, and M is `then` of C, so A is `result` of C." Closest
 * family first, and through a marriage last. Everything is only suggested,
 * since there are step-parents and half-siblings, too.
 */
const RULES: readonly Rule[] = [
  ['parent', 'sibling', 'parent'],
  ['child', 'parent', 'sibling'],
  ['sibling', 'sibling', 'sibling'],
  ['parent', 'parent', 'grandparent'],
  ['grandparent', 'sibling', 'grandparent'],
  ['sibling', 'parent', 'aunt or uncle'],
  ['aunt or uncle', 'sibling', 'aunt or uncle'],
  ['child', 'aunt or uncle', 'cousin'],
  ['cousin', 'sibling', 'cousin'],
  ['spouse', 'parent', 'parent'],
  ['spouse', 'grandparent', 'grandparent'],
  ['spouse', 'aunt or uncle', 'aunt or uncle'],
  // On either side of the family, until I add one of them.
  ['aunt or uncle', 'child', 'sibling'],
  ['parent', 'child', 'spouse'],
  ['parent', 'spouse', 'parent-in-law'],
  ['sibling', 'spouse', 'sibling-in-law'],
];

/** Who could be connected to `personId` as family but isn't connected at all yet. */
export function suggestFamily(
  relationships: readonly Relationship[],
  personId: string,
  isHidden: (otherId: string, kin: string, reverseKin: string) => boolean = () => false
): FamilySuggestion[] {
  const suggestions = new Map<string, FamilySuggestion>();
  const connected = new Set(connectionsOf(relationships, personId).map(({ otherId }) => otherId));
  const suggest = (otherId: string, kin: string, reverseKin: string): void => {
    if (
      otherId !== personId &&
      !connected.has(otherId) &&
      !suggestions.has(otherId) &&
      !isHidden(otherId, kin, reverseKin)
    ) {
      suggestions.set(otherId, {
        otherId,
        role: wordFor(relationships, otherId, choiceNamed(kin)?.words ?? [kin]),
        reverseRole: wordFor(
          relationships,
          personId,
          choiceNamed(reverseKin)?.words ?? [reverseKin]
        ),
        kin,
        reverseKin,
      });
    }
  };

  /** Who is `kin` to someone: `related('parent', id)` are their parents. */
  const related = (kin: string, id: string): string[] =>
    connectionsOf(relationships, id)
      .filter((other) => other.kin === kin)
      .map(({ otherId }) => otherId);
  const partnersOf = (id: string): string[] => [
    ...related('spouse', id),
    ...related('partner', id),
  ];
  /** Including those who only share a parent or another sibling with them. */
  const siblingsOf = (id: string): Set<string> => {
    const found = new Set([id]);
    // Also visits those added along the way.
    for (const sibling of found) {
      for (const other of [
        ...related('sibling', sibling),
        ...related('parent', sibling).flatMap((parent) => related('child', parent)),
      ]) {
        found.add(other);
      }
    }
    return found;
  };
  /** Whether it's known which parent an aunt or uncle belongs to, or is with a sibling of. */
  const hasSide = (id: string, niece: string): boolean => {
    const nieces = [niece, ...related('niece or nephew', id)].flatMap((n) => [...siblingsOf(n)]);
    const parents = nieces.flatMap((n) => related('parent', n));
    return [id, ...partnersOf(id)].some((one) => {
      const siblings = siblingsOf(one);
      return parents.some((parent) => siblings.has(parent));
    });
  };
  /** Whether what's already known makes "A is `result` of C", by way of M, unlikely. */
  const isUnlikely = ([first, , result]: Rule, a: string, m: string, c: string): boolean => {
    if (result === 'parent') {
      // Another one is more likely a step-parent.
      return related('parent', c).length >= 2;
    }
    if (result === 'spouse') {
      return [a, c].some((id) => partnersOf(id).length > 0);
    }
    if (first === 'aunt or uncle' && result === 'sibling') {
      return hasSide(a, m);
    }
    return false;
  };

  // Two steps from here: what the one between is to me, and the other is to them.
  const steps = connectionsOf(relationships, personId).flatMap((between) =>
    connectionsOf(relationships, between.otherId).map((other) => ({ between, other }))
  );
  for (const rule of RULES) {
    const [first, then, result] = rule;
    for (const { between, other } of steps) {
      const [m, id] = [between.otherId, other.otherId];
      if (other.kin === first && between.kin === then && !isUnlikely(rule, id, m, personId)) {
        suggest(id, result, reverseOf(result));
      }
      // The same rule, seen from the other end.
      if (
        between.reverseKin === first &&
        other.reverseKin === then &&
        !isUnlikely(rule, personId, m, id)
      ) {
        suggest(id, reverseOf(result), result);
      }
    }
  }
  return [...suggestions.values()];
}

/** "Mother" for "parent" if another connection shows she's a woman; else the neutral word. */
export function wordFor(
  relationships: readonly Relationship[],
  id: string,
  words: readonly string[]
): string {
  const used = relationships.flatMap((relationship) => {
    // What they are to someone is what that one sees.
    const viewer = relationship.fromId === id ? relationship.toId : relationship.fromId;
    const connection = connectionFor(relationship, viewer);
    return connection?.otherId === id ? usual(connection.role) : [];
  });
  const feminine = used.some((word) => FEMININE.has(word));
  const masculine = used.some((word) => MASCULINE.has(word));
  if (feminine === masculine) {
    return words[0];
  }
  const fitting = feminine ? FEMININE : MASCULINE;
  return words.find((word) => fitting.has(word)) ?? words[0];
}

interface Kin {
  otherId: string;
  /** The neutral word for what they are to the viewer, and the viewer to them. */
  kin: string;
  reverseKin: string;
}

function connectionsOf(relationships: readonly Relationship[], viewerId: string): Kin[] {
  return relationships.flatMap((relationship) => {
    const connection = connectionFor(relationship, viewerId);
    if (!connection) {
      return [];
    }
    const { otherId, role } = connection;
    const reverse = connectionFor(relationship, otherId)?.role ?? '';
    return [{ otherId, kin: neutral(role), reverseKin: neutral(reverse) }];
  });
}

/** "Mother" for "Mom". */
function usual(role: string): string {
  const word = role.toLowerCase();
  return SAME_AS.get(word) ?? word;
}

function neutral(role: string): string {
  const word = usual(role);
  return RELATION_CHOICES.find(({ words }) => words.includes(word))?.name ?? word;
}

function choiceNamed(name: string): RelationChoice | undefined {
  return RELATION_CHOICES.find((choice) => choice.name === name);
}

function reverseOf(name: string): string {
  return choiceNamed(name)?.reverseWords[0] ?? name;
}
