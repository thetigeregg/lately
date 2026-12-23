import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AlertController,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonRouterLink,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToggle,
  IonToolbar,
  type InputCustomEvent,
  type SelectCustomEvent,
  type ToggleCustomEvent,
} from '@ionic/angular';
import { BackupService } from '../backup/backup.service';
import type { NewsSettings } from '../core/models/settings';
import { relativeDay, toDay } from '../core/utils/day.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PeopleDialogsService } from '../people/people-dialogs.service';
import { ClaudeKeyService } from '../suggestions/claude-key.service';
import { SettingsService, type SettingsChange } from './settings.service';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type ReminderKind = 'nudges' | 'birthdays' | 'news' | 'promises';

/** Changes are saved as they're made. */
@Component({
  selector: 'app-settings',
  templateUrl: 'settings.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonContent,
    IonHeader,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonNote,
    IonRouterLink,
    IonSelect,
    IonSelectOption,
    IonTitle,
    IonToggle,
    IonToolbar,
    RouterLink,
  ],
})
export class SettingsPage {
  private readonly settings = inject(SettingsService);
  private readonly notifications = inject(NotificationsService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly alerts = inject(AlertController);

  private readonly backups = inject(BackupService);

  readonly suggestionsOn = inject(ClaudeKeyService).hasKey;

  readonly lastBackup = computed(() => {
    const at = this.backups.lastBackup();
    return at ? relativeDay(toDay(new Date(at))) : '';
  });
  /** What each switch was last set to, while that's being saved. */
  private readonly switching = new Map<ReminderKind, boolean>();

  readonly weekdayNames = WEEKDAYS;
  readonly peopleCounts = [1, 2, 3, 4, 5];
  readonly problem = this.notifications.problem;
  readonly nudges = computed(() => this.settings.settings().nudges);
  readonly birthdays = computed(() => this.settings.settings().birthdays);
  readonly news = computed(() => this.settings.settings().news);
  readonly promises = computed(() => this.settings.settings().promises);
  readonly weekdaysText = computed(() => {
    const { weekdays } = this.nudges();
    return weekdays.length === WEEKDAYS.length
      ? 'Every day'
      : weekdays.map((day) => WEEKDAYS[day].slice(0, 3)).join(', ');
  });

  save(change: SettingsChange): Promise<boolean> {
    return this.dialogs.attempt(() => this.settings.update(change));
  }

  /** Turning reminders on asks for permission first, and stays off without it. */
  async toggle(kind: ReminderKind, { target }: ToggleCustomEvent): Promise<void> {
    const enabled = target.checked;
    if (enabled === (this.switching.get(kind) ?? this.settings.settings()[kind].enabled)) {
      return;
    }
    this.switching.set(kind, enabled);
    const switchedAgain = (): boolean => this.switching.get(kind) !== enabled;

    const allowed = !enabled || (await this.requestPermission());
    if (switchedAgain()) {
      return;
    }
    const saved = allowed && (await this.save({ [kind]: { enabled } }));
    if (switchedAgain()) {
      return;
    }
    this.switching.delete(kind);
    if (!saved) {
      target.checked = !enabled;
    }
    if (!allowed) {
      const alert = await this.alerts.create({
        header: 'Notifications are off',
        message:
          'To get reminders, turn on notifications for Lately in the iPhone Settings app, then try again.',
        buttons: ['OK'],
      });
      await alert.present();
    }
  }

  async setMaxPeople({ target }: SelectCustomEvent<number>): Promise<void> {
    if (!(await this.save({ nudges: { maxPeople: target.value as number } }))) {
      target.value = this.nudges().maxPeople;
    }
  }

  async setNewsDay({ target }: SelectCustomEvent<NewsSettings['when']>): Promise<void> {
    if (!(await this.save({ news: { when: target.value as NewsSettings['when'] } }))) {
      target.value = this.news().when;
    }
  }

  async setWeekdays({ target }: SelectCustomEvent<number[]>): Promise<void> {
    const weekdays = [...(target.value as number[])].sort((a, b) => a - b);
    // Reminders are turned off with their own switch, not by having no days.
    if (weekdays.length === 0 || !(await this.save({ nudges: { weekdays } }))) {
      target.value = this.nudges().weekdays;
    }
  }

  async setTime(kind: ReminderKind, { target }: InputCustomEvent): Promise<void> {
    const time = String(target.value ?? '');
    if (!/^\d{2}:\d{2}$/.test(time) || !(await this.save({ [kind]: { time } }))) {
      target.value = this.settings.settings()[kind].time;
    }
  }

  private async requestPermission(): Promise<boolean> {
    try {
      return await this.notifications.requestPermission();
    } catch (error: unknown) {
      console.error(error);
      return false;
    }
  }
}
