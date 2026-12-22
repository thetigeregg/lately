import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ActionSheetController,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonRouterLink,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { create } from 'ionicons/icons';
import { BackupService } from '../backup/backup.service';
import type { Thread } from '../core/models/journal';
import { daysBetween, relativeDay, toDay, today } from '../core/utils/day.util';
import { GroupsService } from '../groups/groups.service';
import { JournalService } from '../journal/journal.service';
import { PeopleDialogsService } from '../people/people-dialogs.service';
import { PeopleService } from '../people/people.service';
import { SettingsService } from '../settings/settings.service';
import { COMING_UP_DAYS, nextBirthday, suggestPeople, type Suggestion } from './today-planner';

/** Who to reach out to and why, what's coming up, and what I promised. */
@Component({
  selector: 'app-today',
  templateUrl: 'today.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonContent,
    IonFab,
    IonFabButton,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonNote,
    IonRouterLink,
    IonTitle,
    IonToolbar,
    RouterLink,
  ],
})
export class TodayPage {
  private readonly people = inject(PeopleService);
  private readonly groups = inject(GroupsService);
  private readonly journal = inject(JournalService);
  private readonly settings = inject(SettingsService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly actionSheets = inject(ActionSheetController);

  private readonly backups = inject(BackupService);

  readonly relativeDay = relativeDay;
  readonly backupDue = computed(() => this.backups.isDue(this.day()));
  readonly backupNote = computed(() => {
    const at = this.backups.lastBackup();
    return at
      ? `Your last one was ${relativeDay(toDay(new Date(at)), this.day())}`
      : 'Everything is only on this phone';
  });
  readonly maxPeople = computed(() => this.settings.settings().nudges.maxPeople);
  readonly day = signal(today());
  readonly showAll = signal(false);
  readonly hasPeople = computed(() => this.people.keepInTouch().length > 0);

  readonly suggestions = computed(() => suggestPeople(this.people.reminderContexts(), this.day()));
  readonly shown = computed(() =>
    this.showAll() ? this.suggestions() : this.suggestions().slice(0, this.maxPeople())
  );

  /** Birthdays and dated news in the next two weeks, soonest first. */
  readonly comingUp = computed(() => {
    const day = this.day();
    return this.people
      .people()
      .flatMap((person) => {
        const about = this.people.describe(person);
        const items = this.journal
          .openThreads(person.id)
          .filter((thread) => thread.kind === 'theirs')
          .map((thread) => ({ key: thread.id, title: thread.title, about, day: thread.day }));
        if (person.birthday) {
          const next = nextBirthday(person.birthday, day);
          const title = next.age ? `Birthday, turning ${String(next.age)}` : 'Birthday';
          items.push({ key: `birthday-${person.id}`, title, about, day: next.day });
        }
        return items.flatMap((item) =>
          item.day && item.day >= day && daysBetween(day, item.day) <= COMING_UP_DAYS
            ? [{ ...item, day: item.day, personId: person.id }]
            : []
        );
      })
      .sort((a, b) => a.day.localeCompare(b.day));
  });

  /** Dated ones first, soonest first. */
  readonly promises = computed(() =>
    this.people
      .people()
      .flatMap((person) =>
        this.journal
          .openThreads(person.id)
          .filter((thread) => thread.kind === 'mine')
          .map((thread) => ({ thread, name: person.name }))
      )
      .sort((a, b) => (a.thread.day ?? '9999').localeCompare(b.thread.day ?? '9999'))
  );

  constructor() {
    addIcons({ create });
    // The app can stay open overnight, so check the date whenever it's shown.
    const document = inject(DOCUMENT);
    const refresh = (): void => {
      this.day.set(today());
    };
    document.addEventListener('visibilitychange', refresh);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', refresh);
    });
  }

  ionViewWillEnter(): void {
    this.day.set(today());
  }

  linkTo({ kind, target }: Suggestion): string[] {
    return kind === 'group' ? ['/tabs/people/group', target.id] : ['/tabs/people', target.id];
  }

  logParams({ kind, target }: Suggestion): Record<string, string> {
    return { [kind]: target.id };
  }

  async notNow({ kind, target }: Suggestion): Promise<void> {
    const service = kind === 'group' ? this.groups : this.people;
    const snooze = (days: number) => (): void => {
      const until = new Date();
      until.setDate(until.getDate() + days);
      void this.dialogs.attempt(() =>
        service.setReminder(target.id, { snoozedUntil: toDay(until) })
      );
    };
    const sheet = await this.actionSheets.create({
      header: target.name,
      buttons: [
        { text: 'Remind me tomorrow', handler: snooze(1) },
        { text: 'Remind me in 3 days', handler: snooze(3) },
        { text: 'Remind me in a week', handler: snooze(7) },
        {
          text: 'Skip this time',
          handler: () => {
            void this.dialogs.attempt(() => service.setReminder(target.id, { skippedOn: today() }));
          },
        },
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await sheet.present();
  }

  async finish(thread: Thread): Promise<void> {
    await this.dialogs.attempt(() => this.journal.updateThread(thread.id, { resolvedOn: today() }));
  }
}
