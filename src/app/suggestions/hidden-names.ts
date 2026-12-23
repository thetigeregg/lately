import type { Person } from '../core/models/person';

const words = (list: string): Set<string> => new Set(list.split(' '));

/** What I call family. In lowercase it may well be someone else's: "Nina's mom". */
const FAMILY = words(
  'mom mum mam mama mommy mummy dad daddy papa pop grandma granny gran nana nan grandpa granddad grandad aunt auntie uncle sis bro'
);
/** Names that are also everyday words: only a name when capitalized. */
const ALSO_WORDS = words(
  'will may mark grace hope joy rose bill art sue pat april june august summer autumn dawn eve ' +
    'faith frank gene grant jack jade jean josh lily max miles norm olive peg ray rich rob robin ' +
    'ruby sandy skip van violet wade penny amber chase chance drew ' +
    'so do long young park work gym home school church king love little short small good best ' +
    'brown black white green day moon wood hill field lake rice bush ball bell cook baker'
);
const MONTHS = words('april may june august');
/**
 * Before a month, or a day number after it, it's a date: "in June", "June 5".
 * Not "to June" or "from June", which can be her.
 */
const BEFORE_MONTH =
  /(?:^|[^\p{L}])(?:in|until|till|since|last|next|this|early|late|mid|during|\d+(?:st|nd|rd|th)?(?: of)?)[\s-]+$/iu;
const BY = /(?:^|[^\p{L}])by\s+$/iu;
const AFTER_MONTH = /^\s+\d/;
/** Parts of a name that don't say who it is. */
const TITLES = words('aunt auntie uncle cousin grandma grandpa mr mrs ms dr the and from of');
/** Written without spaces, so a name can follow another letter. */
const NO_SPACES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}]/u;

/** Korean has spaces, but endings attach to names. */
const HANGUL = /\p{Script=Hangul}/u;
/** A Chinese name with its surname. The last two characters are the given name. */
const CHINESE_FULL_NAME = /^\p{Script=Han}{3,4}$/u;

/** Swaps the names of people in Lately for "Person1" and so on, and back again. */
export interface HiddenNames {
  hide(text: string): string;
  /** The placeholder for someone, whatever they're called. */
  placeholder(id: string): string;
  show(text: string): string;
  /** Who a placeholder or name stands for: an ID, or whether it's several people or nobody. */
  whoIs(name: string): { id: string } | 'several' | 'nobody';
}

interface Alias {
  /** Whose full name it is. */
  full: Set<string>;
  /** Whose first name it is, or other part of their name. */
  part: Set<string>;
  /** Surnames and labels, such as "Park" and "(Work)", are only names when capitalized. */
  capitalizedOnly: boolean;
}

/**
 * Covers full names and each part of them ("Sam" for "Sam Taylor"). Names of
 * people who aren't in Lately aren't known, so they stay as written.
 */
export function hiddenNames(
  people: readonly Person[],
  talkedToIds: readonly string[]
): HiddenNames {
  const aliases = aliasesOf(people);

  const whoseIs = (key: string): string[] => {
    const alias = aliases.get(key);
    if (!alias) {
      return [];
    }
    const everyone = [...new Set([...alias.full, ...alias.part])];
    const talkedTo = everyone.filter((id) => talkedToIds.includes(id));
    // Two people called Sam: whoever I talked to, or who's called just that.
    return talkedTo.length > 0 ? talkedTo : alias.full.size > 0 ? [...alias.full] : everyone;
  };

  /** What each placeholder stands for, in order: Person1 first. */
  const hidden: { key: string; text: string; ids: string[] }[] = [];
  const placeholderFor = (ids: string[], text: string): string => {
    const key = ids.length === 1 ? ids[0] : fold(text);
    let index = hidden.findIndex((other) => other.key === key);
    if (index < 0) {
      const name = ids.length === 1 ? people.find(({ id }) => id === ids[0])?.name : undefined;
      index = hidden.push({ key, text: name ?? text, ids }) - 1;
    }
    return `Person${String(index + 1)}`;
  };

  /** Whether a match is really the name, given the text around it. */
  const isName = (match: string, before: string, after: string): boolean => {
    const key = fold(match);
    const capitalized = match !== match.toLowerCase();
    if (FAMILY.has(key)) {
      if (/(?:['’]s|\b(?:her|his|their|your|whose))\s+$/i.test(before)) {
        return false;
      }
      return capitalized || whoseIs(key).some((id) => talkedToIds.includes(id));
    }
    if (MONTHS.has(key)) {
      const talkedTo = whoseIs(key).some((id) => talkedToIds.includes(id));
      if (BEFORE_MONTH.test(before) || AFTER_MONTH.test(after) || (BY.test(before) && !talkedTo)) {
        return false;
      }
    }
    const alias = aliases.get(key);
    if (alias?.capitalizedOnly) {
      const startsSentence = /(?:^|[.!?\n])\s*$/.test(before);
      return !hasCase(match) || (capitalized && !(startsSentence && ALSO_WORDS.has(key)));
    }
    return capitalized || !ALSO_WORDS.has(key);
  };

  const pattern = patternFor([...aliases.keys()]);
  return {
    hide: (text) => {
      const original = text.normalize('NFC');
      if (!pattern) {
        return original;
      }
      let result = '';
      let end = 0;
      for (const { 0: key, index } of fold(original).matchAll(pattern)) {
        const name = original.slice(index, index + key.length);
        const rest = original.slice(index + key.length);
        if (isName(name, original.slice(0, index), rest)) {
          result += original.slice(end, index) + placeholderFor(whoseIs(key), name);
          end = index + key.length;
        }
      }
      return result + original.slice(end);
    },
    placeholder: (id) => placeholderFor([id], id),
    show: (text) =>
      text.replace(
        /\bperson ?([1-9]\d*)\b/gi,
        (all, number: string) => hidden.at(Number(number) - 1)?.text ?? all
      ),
    whoIs: (name) => {
      const number = /^person ?([1-9]\d*)$/i.exec(name.trim())?.[1];
      const key = fold(name.trim().normalize('NFC'));
      let ids = number ? (hidden.at(Number(number) - 1)?.ids ?? []) : whoseIs(key);
      if (!number && FAMILY.has(key)) {
        // Left as written, so it's only mine if that's who I talked to.
        ids = ids.filter((id) => talkedToIds.includes(id));
      }
      return ids.length === 1 ? { id: ids[0] } : ids.length > 1 ? 'several' : 'nobody';
    },
  };
}

function aliasesOf(people: readonly Person[]): Map<string, Alias> {
  const aliases = new Map<string, Alias>();
  const aliasFor = (text: string): Alias => {
    const key = fold(text);
    const alias = aliases.get(key) ?? { full: new Set(), part: new Set(), capitalizedOnly: true };
    aliases.set(key, alias);
    return alias;
  };
  for (const { id, name } of people) {
    const full = name.trim().normalize('NFC');
    if (!full) {
      continue;
    }
    const alias = aliasFor(full);
    alias.full.add(id);
    alias.capitalizedOnly = false;

    if (CHINESE_FULL_NAME.test(full)) {
      const alias = aliasFor(full.slice(-2));
      alias.part.add(id);
      alias.capitalizedOnly = false;
    }

    // A name typed without capitals still has parts; in others, "from" and "work" aren't names.
    const anyCase = full === full.toLowerCase();
    const parts = full.split(/[^\p{L}\p{M}\p{N}'’-]+/u).filter(
      (part) =>
        /\p{L}.*\p{L}/u.test(part) &&
        (anyCase || part !== part.toLowerCase()) &&
        !TITLES.has(fold(part)) &&
        // "Sam's Mom" isn't Sam.
        !/['’]s$/i.test(part)
    );
    parts.forEach((part, index) => {
      const alias = aliasFor(part);
      alias.part.add(id);
      if (index === 0) {
        alias.capitalizedOnly = false;
      }
    });
  }
  return aliases;
}

/** Matches in folded text, longest name first. */
function patternFor(keys: string[]): RegExp | null {
  if (keys.length === 0) {
    return null;
  }
  const alternatives = [...keys]
    .sort((a, b) => b.length - a.length)
    .map((key) => {
      const start = NO_SPACES.test(key.slice(0, 1)) ? '' : '(?<![\\p{L}\\p{N}])';
      const last = key.slice(-1);
      const end = NO_SPACES.test(last) || HANGUL.test(last) ? '' : '(?![\\p{L}\\p{N}])';
      return start + key.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + end;
    });
  return new RegExp(alternatives.join('|'), 'gu');
}

/** Lowercase without accents or curly apostrophes, one character for each, so positions stay the same. */
function fold(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/[^\0-\x7f]|[A-Z]/g, (character) => {
    const plain = character.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    return plain.length === character.length ? plain : character;
  });
}

function hasCase(text: string): boolean {
  return text.toLowerCase() !== text.toUpperCase();
}
