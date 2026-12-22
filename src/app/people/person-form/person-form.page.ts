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
  IonList,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import {
  RHYTHMS,
  newPersonDetails,
  type ContactMethod,
  type PersonDetails,
} from '../../core/models/person';
import { relativeDay, toDay } from '../../core/utils/day.util';
import { JournalService } from '../../journal/journal.service';
import { PeopleDialogsService } from '../people-dialogs.service';
import { PeopleService } from '../people.service';

/** A leap year, so February 29 can be entered without knowing the year. */
const PLACEHOLDER_YEAR = '2000';
const CUSTOM_RHYTHM = 0;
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
    IonList,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonTitle,
    IonToggle,
    IonToolbar,
  ],
})
export class PersonFormPage implements OnInit {
  private readonly people = inject(PeopleService);
  private readonly journal = inject(JournalService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly id = input<string>();
  readonly backHref = computed(() => {
    const id = this.id();
    return id ? `/tabs/people/${id}` : '/tabs/people';
  });

  readonly name = signal('');
  readonly keepInTouch = signal(true);
  readonly rhythms = RHYTHMS;
  readonly customRhythm = CUSTOM_RHYTHM;
  /** Days between catch-ups, or `CUSTOM_RHYTHM` to use `customDays`. */
  readonly rhythm = signal(DEFAULT_RHYTHM);
  readonly customDays = signal<number | null>(14);
  /** Asked only until there's a logged catch-up to go by. */
  readonly hasLogged = computed(() => this.journal.lastCatchUp(this.id() ?? '') !== undefined);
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
  readonly facts = signal('');
  readonly birthday = signal('');
  readonly yearUnknown = signal(false);
  readonly location = signal('');
  readonly preferredContact = signal<ContactMethod | null>(null);
  readonly saving = signal(false);
  readonly canSave = computed(
    () => this.name().trim().length > 0 && this.rhythmDays() !== null && !this.saving()
  );
  /** Null while a custom rhythm isn't a whole number of days. */
  private readonly rhythmDays = computed(() => {
    const days = this.rhythm() === CUSTOM_RHYTHM ? Number(this.customDays()) : this.rhythm();
    return Number.isInteger(days) && days >= 1 ? days : null;
  });

  ngOnInit(): void {
    const id = this.id();
    const person = id ? this.people.find(id) : undefined;
    if (!person) {
      return;
    }
    this.name.set(person.name);
    this.keepInTouch.set(person.kind === 'keepInTouch');
    const { rhythmDays } = person;
    const isPreset = RHYTHMS.some(({ days }) => days === rhythmDays);
    this.rhythm.set(isPreset ? rhythmDays : CUSTOM_RHYTHM);
    this.customDays.set(isPreset ? 14 : rhythmDays);
    this.estimatedCatchUp.set(person.estimatedCatchUp);
    this.paused.set(person.paused);
    this.facts.set(person.facts);
    this.yearUnknown.set(person.birthday?.startsWith('--') ?? false);
    this.birthday.set((person.birthday ?? '').replace(/^--/, `${PLACEHOLDER_YEAR}-`));
    this.location.set(person.location);
    this.preferredContact.set(person.preferredContact);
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
    const confirmed = await this.dialogs.confirm(
      `Delete ${this.people.find(id)?.name ?? 'this person'}?`,
      "Their details, connections, threads, and history are deleted. Notes you logged with other people too are kept for them. This can't be undone.",
      'Delete'
    );
    if (confirmed && (await this.dialogs.attempt(() => this.people.remove(id)))) {
      await this.nav.navigateRoot('/tabs/people', { animationDirection: 'back' });
    }
  }

  private details(): PersonDetails {
    const birthday = this.birthday();
    return {
      name: this.name(),
      kind: this.keepInTouch() ? 'keepInTouch' : 'context',
      rhythmDays: this.rhythmDays() ?? DEFAULT_RHYTHM,
      estimatedCatchUp: this.estimatedCatchUp(),
      paused: this.paused(),
      facts: this.facts().trim(),
      birthday: birthday ? (this.yearUnknown() ? `--${birthday.slice(5)}` : birthday) : null,
      location: this.location().trim(),
      preferredContact: this.preferredContact(),
    };
  }
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toDay(date);
}
