import { Injectable, inject } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import type { InteractionDetails, ThreadDetails } from '../core/models/journal';

const DRAFT_KEY = 'logDraft';

export interface LogDraft {
  details: InteractionDetails;
  threads: ThreadDetails[];
}

/** Keeps the one unfinished log entry, so an interrupted note isn't lost. */
@Injectable({ providedIn: 'root' })
export class LogDraftService {
  private readonly storage = inject(STORAGE_ENGINE);

  async load(): Promise<LogDraft | null> {
    const value = (await this.storage.getMeta(DRAFT_KEY))?.value;
    return value ? (JSON.parse(value) as LogDraft) : null;
  }

  async save(draft: LogDraft): Promise<void> {
    await this.storage.putMeta({ key: DRAFT_KEY, value: JSON.stringify(draft) });
  }

  async clear(): Promise<void> {
    await this.storage.putMeta({ key: DRAFT_KEY, value: '' });
  }
}
