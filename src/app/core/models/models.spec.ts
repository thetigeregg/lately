import { suggestFamily } from './family';
import {
  ME_ID,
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

describe('suggestFamily', () => {
  let count = 0;
  /** "from is to's word", and the other way round. */
  const is = (fromId: string, word: string, toId: string, reverse: string): Relationship =>
    relationship({
      id: String(count++),
      fromId,
      toId,
      ...relationFromWords(word, reverse),
    });
  const suggested = (all: Relationship[], id: string): string[] =>
    suggestFamily(all, id).map((s) => `${s.otherId}: ${s.role}/${s.reverseRole}`);

  it('works out family from either side, with the words that fit', () => {
    const family = [
      is('mom', 'mother', ME_ID, 'son'),
      is('paul', 'brother', ME_ID, 'brother'),
      is('gran', 'parent', 'mom', 'daughter'),
      is('ray', 'uncle', 'paul', 'nephew'),
      is('mia', 'daughter', 'ray', 'father'),
    ];
    expect(suggested(family, 'paul')).toEqual(['mom: mother/son', 'mia: cousin/cousin']);
    expect(suggested(family, 'mom')).toEqual(['paul: son/mother']);
    expect(suggested(family, 'gran')).toEqual([`${ME_ID}: grandson/grandparent`]);
    expect(suggested(family, 'ray')).toEqual([`${ME_ID}: nephew/uncle`]);
    expect(suggested(family, 'mia')).toEqual(['paul: cousin/cousin']);
  });

  it('knows other words for the same', () => {
    const family = [is('linda', 'Mom', 'paul', 'child'), is('eve', 'sister', 'paul', 'brother')];
    expect(suggested(family, 'eve')).toEqual(['linda: mother/daughter']);
  });

  it("suggests a parent's spouse, unless there are two parents already", () => {
    const family = [
      is('mom', 'mother', ME_ID, 'son'),
      is('mom', 'mother', 'paul', 'son'),
      is('dad', 'husband', 'mom', 'wife'),
    ];
    expect(suggested(family, 'dad')).toEqual([`${ME_ID}: son/father`, 'paul: son/father']);
    expect(suggested(family, 'paul')).toContain('dad: father/son');
    const both = [...family, is('jim', 'father', 'paul', 'son')];
    expect(suggested(both, 'dad')).toEqual([`${ME_ID}: son/father`]);
    expect(suggested(both, 'paul').filter((s) => s.startsWith('dad'))).toEqual([]);
  });

  it('offers an aunt to both parents until one is added, then finds the rest', () => {
    const family = [
      is('mom', 'mother', ME_ID, 'son'),
      is('dad', 'father', ME_ID, 'son'),
      is('carol', 'aunt', ME_ID, 'nephew'),
      is('paul', 'brother', ME_ID, 'brother'),
    ];
    expect(suggested(family, 'carol')).toEqual([
      'paul: nephew/aunt',
      'mom: sister/sister',
      'dad: brother/sister',
    ]);
    expect(suggested(family, 'dad')).toEqual([
      'paul: son/father',
      'carol: sister/brother',
      'mom: wife/husband',
    ]);
    const linked = [...family, is('carol', 'sister', 'mom', 'sister')];
    expect(suggested(linked, 'carol')).toEqual(['paul: nephew/aunt']);
    // Her husband isn't a parent's brother.
    const bob = [
      ...linked,
      is('bob', 'husband', 'carol', 'wife'),
      is('bob', 'uncle', ME_ID, 'nephew'),
    ];
    expect(suggested(bob, 'bob')).toEqual([
      'paul: nephew/uncle',
      'mom: sister-in-law/brother-in-law',
    ]);
  });

  it("doesn't offer an aunt to a parent when her side is known another way", () => {
    const aunt = [
      is('mom', 'mother', ME_ID, 'son'),
      is('dad', 'father', ME_ID, 'son'),
      is('carol', 'aunt', ME_ID, 'niece'),
    ];
    const asSibling = (all: Relationship[], id: string): string[] =>
      suggestFamily(all, id)
        .filter(({ kin }) => kin === 'sibling')
        .map(({ otherId }) => otherId);
    expect([asSibling(aunt, 'mom'), asSibling(aunt, 'dad')]).toEqual([['carol'], ['carol']]);

    const sameMother = [
      ...aunt,
      is('gran', 'mother', 'mom', 'child'),
      is('gran', 'mother', 'carol', 'child'),
    ];
    expect([asSibling(sameMother, 'mom'), asSibling(sameMother, 'dad')]).toEqual([['carol'], []]);

    const partner = [
      ...aunt,
      is('ray', 'brother', 'mom', 'sister'),
      is('carol', 'girlfriend', 'ray', 'boyfriend'),
    ];
    expect([asSibling(partner, 'mom'), asSibling(partner, 'dad')]).toEqual([[], []]);

    // Paul's father isn't connected yet, but she's known to be on that side.
    const brother = [
      ...aunt,
      is('carol', 'sister', 'dad', 'brother'),
      is('paul', 'brother', ME_ID, 'brother'),
      is('mom', 'mother', 'paul', 'son'),
      is('carol', 'aunt', 'paul', 'nephew'),
    ];
    expect(asSibling(brother, 'mom')).toEqual([]);
  });

  it('moves on to what else someone could be once a suggestion is hidden', () => {
    const family = [
      is('mom', 'mother', ME_ID, 'son'),
      is('dad', 'father', ME_ID, 'son'),
      is('dad', 'husband', 'mom', 'wife'),
      is('carol', 'aunt', ME_ID, 'nephew'),
    ];
    const hidden = (_id: string, kin: string): boolean => kin === 'sibling';
    const linked = [...family, is('carol', 'sister', 'mom', 'sister')];
    expect(suggestFamily(family, 'dad', hidden)).toEqual([]);
    expect(suggestFamily(linked, 'dad', hidden)).toMatchObject([
      { otherId: 'carol', role: 'sister-in-law' },
    ]);
  });

  it('works out in-laws from marriages', () => {
    const family = [
      is('anna', 'wife', 'eric', 'husband'),
      is('eric', 'brother', ME_ID, 'brother'),
      is('mom', 'mother', 'eric', 'son'),
    ];
    expect(suggested(family, 'anna')).toEqual([
      'mom: mother-in-law/daughter-in-law',
      `${ME_ID}: brother-in-law/sister-in-law`,
    ]);
    expect(suggested(family, 'mom')).toEqual([
      `${ME_ID}: son/mother`,
      'anna: daughter-in-law/mother-in-law',
    ]);
  });

  it("doesn't take parents for married when one is with someone else", () => {
    const family = [
      is('mom', 'mother', ME_ID, 'son'),
      is('dad', 'father', ME_ID, 'son'),
      is('eve', 'partner', 'dad', 'partner'),
    ];
    expect(suggested(family, 'mom')).toEqual([]);
  });

  it('leaves out friends and people already connected', () => {
    const others = [
      is('mom', 'mother', 'sam', 'child'),
      is('ann', 'friend', 'sam', 'friend'),
      is('leo', 'child', 'mom', 'mother'),
      is('leo', 'half-brother', 'sam', 'half-sister'),
    ];
    expect(suggested(others, 'sam')).toEqual([]);
    expect(suggested(others, 'ann')).toEqual([]);
  });
});
