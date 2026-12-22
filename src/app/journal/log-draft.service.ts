import { Injectable, inject } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import type { InteractionDetails, ThreadDetails } from '../core/models/journal';

const DRAFTS_KEY = 'logDraft';

export interface LogDraft {
  id: string;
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
   * The newest draft or, given who the entry is for, the newest about only
   * them, so logging one person never opens a note about another.
   */
  async find(personIds: readonly string[]): Promise<LogDraft | null> {
    const drafts = await this.drafts();
    return (
      [...drafts]
        .reverse()
        .find(
          ({ details }) =>
            personIds.length === 0 ||
            (details.personIds.length > 0 &&
              details.personIds.every((id) => personIds.includes(id)))
        ) ?? null
    );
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

function remove(drafts: LogDraft[], id: string): boolean {
  const index = drafts.findIndex((draft) => draft.id === id);
  if (index >= 0) {
    drafts.splice(index, 1);
  }
  return index >= 0;
}
