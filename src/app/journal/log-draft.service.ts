import { Injectable, inject } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import type { InteractionDetails, ThreadDetails } from '../core/models/journal';

const DRAFTS_KEY = 'logDraft';

/** The person, group, or visit whose "Log contact" was tapped. */
export interface LogTarget {
  kind: 'person' | 'group' | 'visit';
  /** For a visit, the sorted IDs of everyone there, with commas between. */
  id: string;
}

export interface LogDraft {
  id: string;
  /** Missing or null if it was started for nobody in particular. */
  startedFor?: LogTarget | null;
  details: InteractionDetails;
  threads: ThreadDetails[];
}

/** Keeps unfinished log entries, so an interrupted note isn't lost. */
@Injectable({ providedIn: 'root' })
export class LogDraftService {
  private readonly storage = inject(STORAGE_ENGINE);
  /** Oldest first. Read once, then kept in step with storage. */
  private stored: Promise<LogDraft[]> | null = null;

  /**
   * The newest draft or, given who the entry is for, the newest started for
   * and still about them, so logging one person never opens a note about another.
   */
  async find(startedFor: LogTarget | null): Promise<LogDraft | null> {
    const newestFirst = [...(await this.drafts())].reverse();
    if (!startedFor) {
      return newestFirst.at(0) ?? null;
    }
    const { kind, id } = startedFor;
    const startedHere = (draft: LogDraft): boolean => {
      const from = draft.startedFor;
      const people = peopleIn(draft);
      return (
        from?.kind === kind &&
        from.id === id &&
        (kind === 'group' ||
          people.length === 0 ||
          id.split(',').some((one) => people.includes(one)))
      );
    };
    // A note about several people opens where it was started, if that still
    // fits; otherwise from any of them, so it's never out of reach. The same
    // people may not be picked for a visit again, so its note always does.
    const fromElsewhere = (draft: LogDraft): boolean => {
      const from = draft.startedFor;
      const people = peopleIn(draft);
      const hasOwnPlace =
        from?.kind === 'group' || (from?.kind === 'person' && people.includes(from.id));
      return kind === 'person' && people.includes(id) && (!hasOwnPlace || people.length === 1);
    };
    return newestFirst.find(startedHere) ?? newestFirst.find(fromElsewhere) ?? null;
  }

  async save(draft: LogDraft): Promise<void> {
    const drafts = await this.drafts();
    remove(drafts, draft.id);
    drafts.push(draft);
    await this.write(drafts);
  }

  async discard(id: string): Promise<void> {
    const drafts = await this.drafts();
    if (remove(drafts, id)) {
      await this.write(drafts);
    }
  }

  /**
   * Part of deleting a person: call inside that transaction. Notes about only
   * them go too; others are kept without them.
   */
  async removePersonFromStorage(personId: string): Promise<void> {
    const drafts = await this.read();
    const remaining = drafts.flatMap((draft) => {
      const personIds = draft.details.personIds.filter((id) => id !== personId);
      const threads = draft.threads.map((thread) =>
        thread.personId === personId ? { ...thread, personId: '' } : thread
      );
      return personIds.length === 0 && draft.details.personIds.length > 0
        ? []
        : [
            {
              ...draft,
              startedFor: withoutPerson(draft.startedFor, personId),
              details: { ...draft.details, personIds },
              threads,
            },
          ];
    });
    if (drafts.length > 0) {
      await this.write(remaining);
    }
    this.stored = null;
  }

  /** Discards all of them. */
  async clear(): Promise<void> {
    await this.storage.putMeta({ key: DRAFTS_KEY, value: '' });
    // Read again next time, in case this was part of a transaction that failed.
    this.stored = null;
  }

  private drafts(): Promise<LogDraft[]> {
    this.stored ??= this.read().catch((error: unknown) => {
      this.stored = null;
      throw error;
    });
    return this.stored;
  }

  private async read(): Promise<LogDraft[]> {
    const value = (await this.storage.getMeta(DRAFTS_KEY))?.value;
    const stored = value ? (JSON.parse(value) as LogDraft[] | Omit<LogDraft, 'id'>) : [];
    // Earlier versions kept a single one.
    return Array.isArray(stored) ? stored : [{ ...stored, id: crypto.randomUUID() }];
  }

  private async write(drafts: readonly LogDraft[]): Promise<void> {
    await this.storage.putMeta({ key: DRAFTS_KEY, value: JSON.stringify(drafts) });
  }
}

/** So the note is still found when the others in a visit are picked again. */
function withoutPerson(from: LogDraft['startedFor'], personId: string): LogTarget | null {
  if (from?.kind !== 'visit') {
    return from ?? null;
  }
  const others = from.id.split(',').filter((id) => id !== personId);
  return others.length > 0 ? { ...from, id: others.join(',') } : null;
}

/** Who a note is about or, while a visit's has nobody selected, who was there. */
function peopleIn({ startedFor: from, details: { personIds } }: LogDraft): string[] {
  return personIds.length === 0 && from?.kind === 'visit' ? from.id.split(',') : personIds;
}

function remove(drafts: LogDraft[], id: string): boolean {
  const index = drafts.findIndex((draft) => draft.id === id);
  if (index >= 0) {
    drafts.splice(index, 1);
  }
  return index >= 0;
}
