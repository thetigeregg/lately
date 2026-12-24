import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { newPersonDetails, type PersonDetails } from '../../core/models/person';
import { relativeDay, toDay } from '../../core/utils/day.util';
import { GroupsService } from '../../groups/groups.service';
import { SettingsService } from '../../settings/settings.service';
import { PeopleDialogsService } from '../people-dialogs.service';
import { PeopleService } from '../people.service';
import { RhythmFieldComponent } from '../rhythm-field/rhythm-field.component';
import { TimeZoneFieldComponent } from '../time-zone-field/time-zone-field.component';

/** A leap year, so February 29 can be entered without knowing the year. */
const PLACEHOLDER_YEAR = '2000';
const DEFAULT_RHYTHM = newPersonDetails('', 'keepInTouch').rhythmDays;

/** Adds a person, or edits the one in the route's `id`. */
@Component({
  selector: 'app-person-form',
  templateUrl: 'person-form.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonNote,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonTitle,
    IonToggle,
    IonToolbar,
    RhythmFieldComponent,
    TimeZoneFieldComponent,
  ],
})
export class PersonFormPage implements OnInit {
  private readonly people = inject(PeopleService);
  private readonly groups = inject(GroupsService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly settings = inject(SettingsService);
  private readonly nav = inject(NavController);

  readonly id = input<string>();
  readonly backHref = computed(() => {
    const id = this.id();
    return id ? `/tabs/people/${id}` : '/tabs/people';
  });

  readonly name = signal('');
  readonly keepInTouch = signal(true);
  /** Null while a custom rhythm isn't a whole number of days. */
  readonly rhythmDays = signal<number | null>(DEFAULT_RHYTHM);
  readonly group = computed(() => this.groups.groupOf(this.id() ?? ''));
  readonly remindSeparately = signal(false);
  /** Their own rhythm doesn't matter while the group's is used. */
  readonly usesOwnRhythm = computed(() => !this.group() || this.remindSeparately());
  readonly note = computed(() => {
    const group = this.group()?.name;
    if (!this.keepInTouch()) {
      const leaving = group ? ` Saving takes them out of ${group}.` : '';
      const asking =
        this.askWith().length > 0
          ? "You'll be reminded to ask the people you chose about them."
          : "Choose who to ask, and you'll be reminded to when it's time to catch up.";
      return `Context only: you won't be nudged to catch up with them. ${asking}${leaving}`;
    }
    if (this.paused()) {
      return group
        ? `No birthday reminder or suggestions of their own until you turn this off. ${group} is still suggested.`
        : 'No suggestions or reminders, including their birthday, until you turn this off.';
    }
    return group && !this.remindSeparately()
      ? `You'll see ${group} on Today when it's time to catch up.`
      : "You'll see them on Today when it's time to catch up.";
  });
  /** Asked only while there's no logged catch-up to go by. */
  readonly hasLogged = computed(() => {
    const person = this.people.find(this.id() ?? '');
    return person ? this.people.lastCaughtUpWith(person)?.estimated === false : false;
  });
  readonly estimatedCatchUp = signal<string | null>(null);
  /** Rough answers, plus the one given earlier when editing. */
  readonly estimates = computed(() => {
    const saved = this.people.find(this.id() ?? '')?.estimatedCatchUp;
    const options: { day: string | null; label: string }[] = [
      { day: null, label: 'Not sure' },
      { day: daysAgo(3), label: 'In the last week' },
      { day: daysAgo(18), label: 'In the last month' },
      { day: daysAgo(75), label: 'A few months ago' },
      { day: daysAgo(365), label: 'A year ago or more' },
    ];
    return saved && !options.some(({ day }) => day === saved)
      ? [{ day: saved, label: `About ${relativeDay(saved)}` }, ...options]
      : options;
  });
  readonly paused = signal(false);
  /** Whether I'm reminded of their birthday while they're context only. */
  readonly remindBirthday = signal(false);
  readonly birthdayRemindersOff = computed(() => !this.settings.settings().birthdays.enabled);
  /** Who I ask about them while they're context only. */
  readonly askWith = signal<string[]>([]);
  readonly askable = computed(() =>
    this.people.keepInTouch().filter((person) => person.id !== this.id())
  );
  readonly facts = signal('');
  readonly birthday = signal('');
  readonly yearUnknown = signal(false);
  /** The saved birthday, if it has no year and hasn't been changed here. */
  readonly savedWithoutYear = signal<string | null>(null);
  readonly location = signal('');
  readonly timeZone = signal<string | null>(null);
  readonly saving = signal(false);
  readonly canSave = computed(
    () =>
      this.name().trim().length > 0 &&
      // Hidden, it can't be corrected; saving uses the default.
      (this.rhythmDays() !== null || !this.keepInTouch() || !this.usesOwnRhythm()) &&
      !this.saving()
  );

  ngOnInit(): void {
    const id = this.id();
    const person = id ? this.people.find(id) : undefined;
    if (!person) {
      return;
    }
    this.name.set(person.name);
    this.keepInTouch.set(person.kind === 'keepInTouch');
    this.rhythmDays.set(person.rhythmDays);
    this.remindSeparately.set(person.remindSeparately);
    this.estimatedCatchUp.set(person.estimatedCatchUp);
    this.paused.set(person.paused);
    this.remindBirthday.set(person.remindBirthday);
    this.askWith.set(
      this.askable()
        .map(({ id }) => id)
        .filter((id) => person.askWith.includes(id))
    );
    this.facts.set(person.facts);
    this.yearUnknown.set(person.birthday?.startsWith('--') ?? false);
    this.savedWithoutYear.set(this.yearUnknown() ? person.birthday : null);
    this.birthday.set(withPlaceholderYear(person.birthday ?? ''));
    this.location.set(person.location);
    this.timeZone.set(person.timeZone);
  }

  changeBirthday(birthday: string): void {
    this.birthday.set(birthday);
    this.savedWithoutYear.set(null);
  }

  /** The year shown was made up, so the date has to be chosen to have one. */
  changeYearUnknown(yearUnknown: boolean): void {
    this.yearUnknown.set(yearUnknown);
    const saved = this.savedWithoutYear();
    if (saved) {
      this.birthday.set(yearUnknown ? withPlaceholderYear(saved) : '');
    }
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.saving.set(true);
    const id = this.id();
    let savedId = id;
    const saved = await this.dialogs.attempt(async () => {
      if (id) {
        await this.people.update(id, this.details());
      } else {
        savedId = (await this.people.add(this.details())).id;
      }
    });
    this.saving.set(false);
    if (saved && savedId) {
      await this.nav.navigateBack(['/tabs/people', savedId]);
    }
  }

  async remove(): Promise<void> {
    const id = this.id();
    if (!id) {
      return;
    }
    const group = this.groups.groupOf(id);
    const groupToo =
      group?.memberIds.length === 1
        ? `${group.name} has no one else in it, so it's deleted too, with what's going on there. `
        : '';
    const confirmed = await this.dialogs.confirm(
      `Delete ${this.people.find(id)?.name ?? 'this person'}?`,
      `Their details, connections, threads, and history are deleted. Notes you logged with other people too are kept for them. ${groupToo}This can't be undone.`,
      'Delete'
    );
    if (confirmed && (await this.dialogs.attempt(() => this.people.remove(id)))) {
      await this.nav.navigateRoot('/tabs/people', { animationDirection: 'back' });
    }
  }

  /** Chosen earlier, but context only for now, so not in the list. */
  private askedBefore(): string[] {
    const saved = this.people.find(this.id() ?? '')?.askWith ?? [];
    return saved.filter((id) => this.people.find(id)?.kind === 'context');
  }

  private details(): PersonDetails {
    const birthday = this.birthday();
    return {
      name: this.name(),
      kind: this.keepInTouch() ? 'keepInTouch' : 'context',
      rhythmDays: this.rhythmDays() ?? DEFAULT_RHYTHM,
      estimatedCatchUp: this.estimatedCatchUp(),
      paused: this.paused(),
      remindSeparately: this.remindSeparately(),
      remindBirthday: this.remindBirthday(),
      askWith: [...this.askWith(), ...this.askedBefore()],
      facts: this.facts().trim(),
      birthday: birthday
        ? this.yearUnknown()
          ? `--${birthday.slice(5)}`
          : birthday
        : this.savedWithoutYear(),
      location: this.location().trim(),
      timeZone: this.timeZone(),
    };
  }
}

/** The date field needs a year. */
function withPlaceholderYear(birthday: string): string {
  return birthday.replace(/^--/, `${PLACEHOLDER_YEAR}-`);
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toDay(date);
}
