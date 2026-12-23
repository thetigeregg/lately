import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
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
  IonItemGroup,
  IonLabel,
  IonList,
  IonListHeader,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import type { InteractionDetails, ThreadDetails } from '../../core/models/journal';
import type { ContactMethod } from '../../core/models/person';
import { today } from '../../core/utils/day.util';
import { GroupsService } from '../../groups/groups.service';
import { PeopleDialogsService } from '../../people/people-dialogs.service';
import { PeopleService } from '../../people/people.service';
import { JournalService } from '../journal.service';
import { LogDraftService, type LogDraft, type LogTarget } from '../log-draft.service';

const DRAFT_DELAY_MS = 400;

/** Logs a call, message, or visit, or edits the one in the route's `interactionId`. */
@Component({
  selector: 'app-log',
  templateUrl: 'log.page.html',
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
    IonItemGroup,
    IonLabel,
    IonList,
    IonListHeader,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonTitle,
    IonToggle,
    IonToolbar,
  ],
})
export class LogPage {
  private readonly peopleService = inject(PeopleService);
  private readonly groups = inject(GroupsService);
  private readonly journal = inject(JournalService);
  private readonly drafts = inject(LogDraftService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly interactionId = input<string>();
  /** Who to start with, from `?person=`. */
  readonly person = input<string>();
  /** Starts with everyone in it, from `?group=`. */
  readonly group = input<string>();
  /** Starts as a visit with all of them, from `?visitors=` with commas between. */
  readonly visitors = input<string>();

  /** People to keep in touch with first, since they're who you usually log. */
  readonly people = computed(() => [
    ...this.peopleService.keepInTouch(),
    ...this.peopleService.people().filter((person) => person.kind === 'context'),
  ]);

  readonly method = signal<ContactMethod>('call');
  readonly personIds = signal<string[]>([]);
  readonly day = signal(today());
  readonly catchUp = signal(true);
  readonly note = signal('');
  readonly threads = signal<ThreadDetails[]>([]);
  readonly draftRestored = signal(false);
  readonly saving = signal(false);
  private readonly ready = signal(false);
  private draftId = crypto.randomUUID() as string;
  private startedFor: LogTarget | null = null;
  /** Who the page was last set up for, and on which day. */
  private openedFor: string | null = null;
  private openedOn = today();

  readonly canSave = computed(
    () =>
      this.ready() &&
      !this.saving() &&
      this.personIds().length > 0 &&
      this.day() !== '' &&
      this.threads().every((thread) => thread.title.trim() && thread.personId)
  );

  private readonly state = computed<Omit<LogDraft, 'id'>>(() => ({
    details: {
      personIds: this.personIds(),
      method: this.method(),
      day: this.day(),
      catchUp: this.catchUp(),
      note: this.note(),
    },
    threads: this.threads(),
  }));

  constructor() {
    // Ionic keeps this page for a link that differs only in who it's for.
    effect(() => {
      const target = [this.person(), this.group(), this.visitors()].join('/');
      untracked(() => {
        if (target !== this.openedFor) {
          this.openedFor = target;
          void this.open(target);
        }
      });
    });
    effect((onCleanup) => {
      this.state();
      if (!this.ready() || this.saving()) {
        return;
      }
      const timer = setTimeout(() => {
        this.keepDraft();
      }, DRAFT_DELAY_MS);
      onCleanup(() => {
        clearTimeout(timer);
      });
    });
  }

  get today(): string {
    return today();
  }

  private async open(target: string): Promise<void> {
    this.keepDraft();
    this.ready.set(false);
    const id = this.interactionId();
    const existing = id ? this.journal.findInteraction(id) : undefined;
    if (existing) {
      this.show(existing, []);
    } else {
      this.startOver();
      const draft = await this.drafts.find(this.startedFor).catch(() => null);
      if (target !== this.openedFor) {
        return;
      }
      if (draft) {
        this.restore(draft);
      }
    }
    this.ready.set(true);
  }

  /** Still open from an earlier day, with nothing written yet: it's about today. */
  ionViewWillEnter(): void {
    if (this.day() === this.openedOn && !this.interactionId() && !hasContent(this.state())) {
      this.day.set(today());
      this.openedOn = today();
    }
  }

  /** Leaving before the delay is up must not lose the last words. */
  ionViewWillLeave(): void {
    this.keepDraft();
  }

  async discardDraft(): Promise<void> {
    if (await this.dialogs.attempt(() => this.drafts.discard(this.draftId))) {
      this.startOver();
    }
  }

  addThread(): void {
    this.threads.update((threads) => [
      ...threads,
      { personId: this.personIds().at(0) ?? '', kind: 'theirs', title: '', day: null },
    ]);
  }

  changeThread(index: number, change: Partial<ThreadDetails>): void {
    this.threads.update((threads) =>
      threads.map((thread, i) => (i === index ? { ...thread, ...change } : thread))
    );
  }

  removeThread(index: number): void {
    this.threads.update((threads) => threads.filter((_, i) => i !== index));
  }

  async addPersonToLog(): Promise<void> {
    const id = await this.dialogs.addSomeoneNew(null, 'keepInTouch');
    if (id) {
      this.personIds.update((ids) => [...ids, id]);
    }
  }

  /** Someone mentioned in passing: added as context, linked to who you talked to. */
  async addPersonToThread(index: number): Promise<void> {
    const id = await this.dialogs.addSomeoneNew(this.personIds().at(0) ?? null, 'context');
    if (id) {
      this.changeThread(index, { personId: id });
    }
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.saving.set(true);
    const id = this.interactionId();
    const { details, threads } = this.state();
    const saved = await this.dialogs.attempt(() =>
      this.journal.saveInteraction(details, threads, id)
    );
    if (!saved) {
      this.saving.set(false);
      return;
    }
    if (!id) {
      // The entry is safe by now; a leftover draft is only a nuisance.
      await this.drafts.discard(this.draftId).catch((error: unknown) => {
        console.error(error);
      });
    }
    await this.leave();
  }

  async remove(): Promise<void> {
    const id = this.interactionId();
    if (!id) {
      return;
    }
    const confirmed = await this.dialogs.confirm(
      'Delete this entry?',
      "The note is deleted. Threads you added from it are kept. This can't be undone.",
      'Delete'
    );
    if (confirmed && (await this.dialogs.attempt(() => this.journal.removeInteraction(id)))) {
      await this.leave();
    }
  }

  private async leave(): Promise<void> {
    if (this.visitors()) {
      await this.nav.navigateBack('/tabs/people');
      return;
    }
    const ids = this.personIds();
    const group = this.groups.find(this.group() ?? '');
    if (group?.memberIds.some((id) => ids.includes(id))) {
      await this.nav.navigateBack(['/tabs/people/group', group.id]);
      return;
    }
    const from = this.person();
    const personId = from && ids.includes(from) ? from : ids.at(0);
    await this.nav.navigateBack(personId ? ['/tabs/people', personId] : '/tabs/people');
  }

  private startOver(): void {
    const group = this.groups.find(this.group() ?? '');
    const person = this.peopleService.find(this.person() ?? '');
    const visitors = (this.visitors() ?? '').split(',').filter((id) => this.peopleService.find(id));
    this.draftId = crypto.randomUUID();
    this.startedFor = group
      ? { kind: 'group', id: group.id }
      : person
        ? { kind: 'person', id: person.id }
        : visitors.length > 0
          ? { kind: 'visit', id: visitors.join(',') }
          : null;
    this.openedOn = today();
    this.show(
      {
        personIds: group?.memberIds ?? (person ? [person.id] : visitors),
        method: this.visitors() ? 'visit' : 'call',
        day: this.openedOn,
        catchUp: true,
        note: '',
      },
      []
    );
    this.draftRestored.set(false);
  }

  private restore({ id, startedFor, details, threads }: LogDraft): void {
    this.draftId = id;
    const exists = (id: string): boolean => this.peopleService.find(id) !== undefined;
    let added: string[] = [];
    if (this.startedFor?.kind === 'visit') {
      // More people may be coming than when the note was started.
      const before = startedFor?.id.split(',') ?? [];
      added = this.startedFor.id
        .split(',')
        .filter((id) => !before.includes(id) && !details.personIds.includes(id));
    } else {
      this.startedFor = startedFor ?? null;
    }
    this.show(
      { ...details, personIds: [...details.personIds.filter(exists), ...added] },
      threads.map((thread) => (exists(thread.personId) ? thread : { ...thread, personId: '' }))
    );
    this.draftRestored.set(true);
  }

  private show(details: InteractionDetails, threads: ThreadDetails[]): void {
    this.personIds.set(details.personIds);
    this.method.set(details.method);
    this.day.set(details.day);
    this.catchUp.set(details.catchUp);
    this.note.set(details.note);
    this.threads.set(threads);
  }

  /** Saves what's written so far, or forgets the draft once it's all erased. */
  private keepDraft(): void {
    if (!this.ready() || this.saving() || this.interactionId()) {
      return;
    }
    const state = this.state();
    const keeping = hasContent(state)
      ? this.drafts.save({ ...state, id: this.draftId, startedFor: this.startedFor })
      : this.drafts.discard(this.draftId);
    keeping.catch((error: unknown) => {
      console.error('Draft not saved', error);
    });
  }
}

/** Whether there's anything worth keeping beyond the defaults. */
function hasContent({ details, threads }: Omit<LogDraft, 'id'>): boolean {
  return details.note.trim() !== '' || threads.some((thread) => thread.title.trim() !== '');
}
