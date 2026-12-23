import { DOCUMENT, Injectable, Injector, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { LocalNotifications } from '@capacitor/local-notifications';
import { filter, take } from 'rxjs';
import { isNativePlatform } from '../core/utils/native-platform.util';
import { PeopleService } from '../people/people.service';
import { SettingsService } from '../settings/settings.service';
import { planNotifications } from './notification-planner';

/**
 * Keeps the phone's waiting notifications matching the data. They're planned
 * weeks ahead, because iOS doesn't run the app to work them out, and planned
 * again whenever something changes or the app is opened.
 *
 * Does nothing in a browser, where the plugin can't schedule weeks ahead.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly people = inject(PeopleService);
  private readonly settings = inject(SettingsService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private refreshing: Promise<void> | null = null;
  private requests = 0;

  /** Why reminders that are turned on won't arrive, or null if they will. */
  readonly problem = signal<'blocked' | 'failed' | null>(null);

  /** Call once data and settings are loaded (main.ts). */
  start(): void {
    if (!isNativePlatform()) {
      return;
    }
    effect(
      () => {
        this.people.people();
        this.people.reminderContexts();
        this.people.datedThreads();
        this.settings.settings();
        void this.refresh();
      },
      { injector: this.injector }
    );
    this.document.addEventListener('visibilitychange', () => {
      if (this.document.visibilityState === 'visible') {
        void this.refresh();
      }
    });
    // A tap that opened the app is kept until there's a listener. Wait for the
    // first page, or its navigation would replace the tap's.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1)
      )
      .subscribe(() => {
        void LocalNotifications.addListener(
          'localNotificationActionPerformed',
          ({ notification }) => {
            const url = (notification.extra as { url?: string } | undefined)?.url;
            if (url) {
              void this.router.navigateByUrl(url);
            }
          }
        );
      });
  }

  /** Asks to send notifications if iOS hasn't yet. Returns whether they're allowed. */
  async requestPermission(): Promise<boolean> {
    if (!isNativePlatform()) {
      return true;
    }
    return (await LocalNotifications.requestPermissions()).display === 'granted';
  }

  /** Runs one at a time; a change while it runs makes it run once more. */
  refresh(): Promise<void> {
    this.requests++;
    this.refreshing ??= this.run().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async run(): Promise<void> {
    const handled = this.requests;
    try {
      await this.reschedule();
    } catch (error: unknown) {
      console.error(error);
      this.problem.set('failed');
    }
    if (this.requests !== handled) {
      await this.run();
    }
  }

  private async reschedule(): Promise<void> {
    const settings = this.settings.settings();
    const planned = planNotifications(
      this.people.reminderContexts(),
      this.people.people(),
      this.people.datedThreads(),
      settings,
      new Date()
    );
    // Times I chose myself are planned with everything off in Settings too.
    const wanted =
      planned.length > 0 ||
      [settings.nudges, settings.birthdays, settings.news, settings.promises].some(
        ({ enabled }) => enabled
      );
    const { display } = await LocalNotifications.checkPermissions();
    // Turned on without being asked yet: restored from another phone's backup.
    const allowed =
      display === 'granted' ||
      (wanted && display.startsWith('prompt') && (await this.requestPermission()));
    const sending = allowed ? planned : [];

    // Reusing IDs replaces the old plan in place, so an interruption can't
    // leave nothing scheduled.
    if (sending.length > 0) {
      await LocalNotifications.schedule({
        notifications: sending.map(({ at, text, url }, index) => ({
          id: index + 1,
          // Without a title, iOS shows the app's name.
          title: '',
          body: text,
          // By calendar rather than `at`, which counts down and so arrives at the
          // wrong hour in another time zone. With the year, it doesn't repeat.
          schedule: {
            on: {
              year: at.getFullYear(),
              month: at.getMonth() + 1,
              day: at.getDate(),
              hour: at.getHours(),
              minute: at.getMinutes(),
            },
          },
          extra: { url },
        })),
      });
    }
    const { notifications } = await LocalNotifications.getPending();
    const stale = notifications.filter(({ id }) => id > sending.length);
    if (stale.length > 0) {
      await LocalNotifications.cancel({ notifications: stale.map(({ id }) => ({ id })) });
    }
    this.problem.set(wanted && !allowed ? 'blocked' : null);
  }
}
