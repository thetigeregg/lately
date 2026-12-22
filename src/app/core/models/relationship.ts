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
