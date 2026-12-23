import { Injectable, inject, signal } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import {
  DEFAULT_SETTINGS,
  type BirthdaySettings,
  type NewsSettings,
  type NudgeSettings,
  type PromiseSettings,
  type UserSettings,
} from '../core/models/settings';

export interface SettingsChange {
  nudges?: Partial<NudgeSettings>;
  birthdays?: Partial<BirthdaySettings>;
  news?: Partial<NewsSettings>;
  promises?: Partial<PromiseSettings>;
}

/** Settings kept in memory. Writes reach storage first, as in PeopleService. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly storage = inject(STORAGE_ENGINE);
  private readonly current = signal<UserSettings>(DEFAULT_SETTINGS);
  private lastSave: Promise<void> = Promise.resolve();

  readonly settings = this.current.asReadonly();

  /** Must finish before the app starts (main.ts). */
  async load(): Promise<void> {
    // Settings saved by an earlier version can lack newer fields.
    const stored: Partial<UserSettings> = (await this.storage.getSettings()) ?? {};
    this.current.set({
      nudges: { ...DEFAULT_SETTINGS.nudges, ...stored.nudges },
      birthdays: { ...DEFAULT_SETTINGS.birthdays, ...stored.birthdays },
      news: { ...DEFAULT_SETTINGS.news, ...stored.news },
      promises: { ...DEFAULT_SETTINGS.promises, ...stored.promises },
    });
  }

  /** Changes are saved one after another, so overlapping ones don't undo each other. */
  update(change: SettingsChange): Promise<void> {
    const saving = this.lastSave.then(() => this.save(change));
    // The caller reports a failure; the next change still goes ahead.
    this.lastSave = saving.catch(() => undefined);
    return saving;
  }

  private async save(change: SettingsChange): Promise<void> {
    const { nudges, birthdays, news, promises } = this.current();
    const settings = {
      nudges: { ...nudges, ...change.nudges },
      birthdays: { ...birthdays, ...change.birthdays },
      news: { ...news, ...change.news },
      promises: { ...promises, ...change.promises },
    };
    await this.storage.putSettings(settings);
    this.current.set(settings);
  }
}
