import { Injectable, inject } from '@angular/core';
import type { ThreadKind } from '../core/models/journal';
import { PeopleService } from '../people/people.service';
import { ClaudeService } from './claude.service';
import { hiddenNames } from './hidden-names';
import { noteMessage, noteText, readReply } from './note-reader';

/** Something to follow up on that I can add with a tap. */
export interface Suggestion {
  title: string;
  kind: ThreadKind;
  day: string | null;
  /** Empty for someone new, or when it could be several people. */
  personId: string;
  who: 'known' | 'new' | 'several';
  /** Who it's about, as the note calls them. */
  name: string;
  /** For someone who isn't in Lately yet: "sister", and whose. */
  relation: string;
  relatedToId: string | null;
  /** The note has two new people with this name, who can't be told apart. */
  sharedName: boolean;
}

export interface SuggestionResult {
  suggestions: Suggestion[];
  /** The note as Claude was sent it. The rest is only dates and instructions. */
  sent: string;
}

/** Finds follow-ups in a note with Claude. Nothing is saved until I add it. */
@Injectable({ providedIn: 'root' })
export class SuggestionsService {
  private readonly people = inject(PeopleService);
  private readonly claude = inject(ClaudeService);

  async suggest(
    note: string,
    talkedToIds: readonly string[],
    day: string
  ): Promise<SuggestionResult> {
    const names = hiddenNames(this.people.people(), talkedToIds);
    const talkedTo = talkedToIds.filter((id) => this.people.find(id));
    const sent = noteText(
      talkedTo.map((id) => names.placeholder(id)),
      names.hide(note.trim())
    );
    const { items, people } = readReply(await this.claude.readNote(noteMessage(sent, day)));

    return {
      sent,
      suggestions: items.map(({ person, title, kind, day }) => {
        const mentions = people.filter(({ name }) => name === person);
        const mention = mentions.length === 1 ? mentions[0] : undefined;
        const related = mention?.relatedTo ? names.whoIs(mention.relatedTo) : 'nobody';
        const relatedToId = typeof related === 'object' ? related.id : null;
        const who = names.whoIs(person);
        return {
          title: names.show(title),
          kind,
          day,
          personId: typeof who === 'object' ? who.id : '',
          who: typeof who === 'object' ? 'known' : who === 'several' ? 'several' : 'new',
          name: names.show(person),
          relation: (relatedToId && mention?.relation) || '',
          relatedToId,
          sharedName: mentions.length > 1,
        };
      }),
    };
  }
}
