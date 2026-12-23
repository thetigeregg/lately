import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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
import {
  currentMinute,
  daysBetween,
  relativeDay,
  toDay,
  toTime,
  today,
} from '../core/utils/day.util';
import { GroupsService } from '../groups/groups.service';
import { JournalService } from '../journal/journal.service';
import { PeopleDialogsService } from '../people/people-dialogs.service';
import { timeThere } from '../core/utils/time-zone.util';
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
  readonly day = computed(() => today());
  readonly showAll = signal(false);
  readonly hasPeople = computed(() => this.people.keepInTouch().length > 0);

  readonly suggestions = computed(() =>
    suggestPeople(this.people.reminderContexts(), this.day(), toTime(currentMinute()))
  );
  readonly shown = computed(() =>
    this.showAll() ? this.suggestions() : this.suggestions().slice(0, this.maxPeople())
  );

  /** Everyone and every group something can be going on with. */
  private readonly owners = computed(() => [
    ...this.people.people().map((person) => ({
      id: person.id,
      name: person.name,
      about: this.people.describe(person),
      link: ['/tabs/people', person.id],
      person,
    })),
    ...this.groups.groups().map(({ id, name }) => ({
      id,
      name,
      about: name,
      link: ['/tabs/people/group', id],
      person: null,
    })),
  ]);

  /** Birthdays and dated news in the next two weeks, soonest first. */
  readonly comingUp = computed(() => {
    const day = this.day();
    return this.owners()
      .flatMap(({ id, about, link, person }) => {
        const items = this.journal
          .openThreads(id)
          .filter((thread) => thread.kind === 'theirs')
          .map((thread) => ({ key: thread.id, title: thread.title, about, day: thread.day }));
        if (person?.birthday) {
          const next = nextBirthday(person.birthday, day);
          const title = next.age ? `Birthday, turning ${String(next.age)}` : 'Birthday';
          items.push({ key: `birthday-${person.id}`, title, about, day: next.day });
        }
        return items.flatMap((item) =>
          item.day && item.day >= day && daysBetween(day, item.day) <= COMING_UP_DAYS
            ? [{ ...item, day: item.day, link }]
            : []
        );
      })
      .sort((a, b) => a.day.localeCompare(b.day));
  });

  /** Dated ones first, soonest first. */
  readonly promises = computed(() =>
    this.owners()
      .flatMap(({ id, name }) =>
        this.journal
          .openThreads(id)
          .filter((thread) => thread.kind === 'mine')
          .map((thread) => ({ thread, name }))
      )
      .sort((a, b) => (a.thread.day ?? '9999').localeCompare(b.thread.day ?? '9999'))
  );

  constructor() {
    addIcons({ create });
  }

  /** "It's 14:32 for Nina and Theo", for each time that isn't the time here. */
  timesFor({ kind, target }: Suggestion): string[] {
    const group = kind === 'group' ? this.groups.find(target.id) : undefined;
    const person = this.people.find(target.id);
    const members = group ? this.people.membersOf(group) : person ? [person] : [];
    const names = new Map<string, string[]>();
    for (const { name, timeZone } of members) {
      const there = timeThere(timeZone);
      if (there) {
        names.set(there.time, [...(names.get(there.time) ?? []), name]);
      }
    }
    const list = new Intl.ListFormat('en');
    return [...names].map(([time, who]) => `It's ${time} for ${list.format(who)}`);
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
        service.setReminder(target.id, { snoozedUntil: toDay(until), snoozeReminder: null })
      );
    };
    const pickTime = async (): Promise<void> => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const when = await this.dialogs.askWhen(`Remind me about ${target.name}`, {
        day: toDay(tomorrow),
        time: this.settings.settings().nudges.time,
      });
      if (!when) {
        return;
      }
      await this.dialogs.allowReminder();
      await this.dialogs.attempt(() =>
        service.setReminder(target.id, {
          snoozedUntil: when.day,
          snoozeReminder: { time: when.time, setOn: today() },
        })
      );
    };
    const sheet = await this.actionSheets.create({
      header: target.name,
      buttons: [
        { text: 'Remind me tomorrow', handler: snooze(1) },
        { text: 'Remind me in 3 days', handler: snooze(3) },
        { text: 'Remind me in a week', handler: snooze(7) },
        {
          text: 'Pick a day and time',
          handler: () => {
            void pickTime();
          },
        },
        {
          text: 'Skip this time',
          handler: () => {
            void this.dialogs.attempt(() =>
              service.setReminder(target.id, { skippedOn: today(), snoozeReminder: null })
            );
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
