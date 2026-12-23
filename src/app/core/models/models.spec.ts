import {
  connectionFor,
  isSameRelationship,
  RELATION_CHOICES,
  relationFromWord,
  relationFromWords,
  type Relationship,
} from './relationship';

function relationship(overrides: Partial<Relationship>): Relationship {
  return {
    id: 'r',
    fromId: 'leo',
    toId: 'sam',
    type: 'child',
    label: '',
    reverseLabel: '',
    ...overrides,
  };
}

describe('connectionFor', () => {
  it('words a relationship for each side', () => {
    const leoIsSamsChild = relationship({});
    expect(connectionFor(leoIsSamsChild, 'sam')).toMatchObject({ otherId: 'leo', role: 'child' });
    expect(connectionFor(leoIsSamsChild, 'leo')).toMatchObject({ otherId: 'sam', role: 'parent' });
    expect(connectionFor(leoIsSamsChild, 'dave')).toBeNull();
  });

  it('uses both custom labels', () => {
    const boss = relationship({ type: 'custom', label: 'boss', reverseLabel: 'employee' });
    expect(connectionFor(boss, 'sam')?.role).toBe('boss');
    expect(connectionFor(boss, 'leo')?.role).toBe('employee');
  });
});

describe('isSameRelationship', () => {
  it('recognizes the same relationship entered from the other side', () => {
    const reversed = relationship({ fromId: 'sam', toId: 'leo', type: 'parent' });
    expect(isSameRelationship(relationship({}), reversed)).toBe(true);
  });

  it('tells apart opposite roles, other types, and other people', () => {
    expect(isSameRelationship(relationship({}), relationship({ type: 'parent' }))).toBe(false);
    expect(isSameRelationship(relationship({}), relationship({ type: 'friend' }))).toBe(false);
    expect(isSameRelationship(relationship({}), relationship({ fromId: 'dave' }))).toBe(false);
  });
});

describe('RELATION_CHOICES', () => {
  it('are stored so that both sides read as chosen, neutral ones as known types', () => {
    for (const { words, reverseWords } of RELATION_CHOICES) {
      for (const word of words) {
        for (const reverse of reverseWords) {
          const stored = relationship({ ...relationFromWords(word, reverse) });
          expect(connectionFor(stored, 'sam')?.role).toBe(word);
          expect(connectionFor(stored, 'leo')?.role).toBe(reverse);
        }
      }
    }
    expect(relationFromWords('parent', 'child').type).toBe('parent');
    expect(relationFromWords('mother', 'child').type).toBe('custom');
  });
});

describe('relationFromWord', () => {
  it.each([
    ['Friend', 'friend', '', ''],
    ['mother', 'custom', 'mother', 'child'],
    ['boss', 'custom', 'boss', 'employee'],
    ['Mum', 'custom', 'Mum', 'child'],
    ['employee', 'custom', 'employee', 'boss'],
    ['mother-in-law', 'custom', 'mother-in-law', 'child-in-law'],
    ['college roommate', 'custom', 'college roommate', 'college roommate'],
  ])('%s', (word, type, label, reverseLabel) => {
    expect(relationFromWord(word)).toEqual({ type, label, reverseLabel });
  });
});
