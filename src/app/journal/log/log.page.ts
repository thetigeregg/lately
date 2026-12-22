import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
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
import { LogDraftService, type LogDraft } from '../log-draft.service';

const DRAFT_DELAY_MS = 400;

/** Logs a call, text, or visit, or edits the one in the route's `interactionId`. */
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
export class LogPage implements OnInit {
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

  readonly today = today();
  /** People to keep in touch with first, since they're who you usually log. */
  readonly people = computed(() => [
    ...this.peopleService.keepInTouch(),
    ...this.peopleService.people().filter((person) => person.kind === 'context'),
  ]);

  readonly method = signal<ContactMethod>('call');
  readonly personIds = signal<string[]>([]);
  readonly day = signal(this.today);
  readonly catchUp = signal(true);
  readonly note = signal('');
  readonly threads = signal<ThreadDetails[]>([]);
  readonly draftRestored = signal(false);
  readonly saving = signal(false);
  private readonly ready = signal(false);

  readonly canSave = computed(
    () =>
      this.ready() &&
      !this.saving() &&
      this.personIds().length > 0 &&
      this.day() !== '' &&
      this.threads().every((thread) => thread.title.trim() && thread.personId)
  );

  private readonly state = computed<LogDraft>(() => ({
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
    effect((onCleanup) => {
      const draft = this.state();
      if (!this.ready() || this.saving() || this.interactionId() || !hasContent(draft)) {
        return;
      }
      const timer = setTimeout(() => {
        this.keepDraft(draft);
      }, DRAFT_DELAY_MS);
      onCleanup(() => {
        clearTimeout(timer);
      });
    });
  }

  ngOnInit(): void {
    void this.open();
  }

  private async open(): Promise<void> {
    const id = this.interactionId();
    const existing = id ? this.journal.findInteraction(id) : undefined;
    if (existing) {
      this.show(existing, []);
    } else {
      this.startOver();
      const draft = await this.drafts.load().catch(() => null);
      if (draft && hasContent(draft)) {
        this.restore(draft);
      }
    }
    this.ready.set(true);
  }

  /** Leaving before the delay is up must not lose the last words. */
  ionViewWillLeave(): void {
    const draft = this.state();
    if (this.ready() && !this.saving() && !this.interactionId() && hasContent(draft)) {
      this.keepDraft(draft);
    }
  }

  async discardDraft(): Promise<void> {
    if (await this.dialogs.attempt(() => this.drafts.clear())) {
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
      await this.drafts.clear().catch((error: unknown) => {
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
    const ids = this.personIds();
    const group = this.groups.find(this.group() ?? '');
    if (group?.memberIds.some((id) => ids.includes(id))) {
      await this.nav.navigateBack(['/tabs/people/group', group.id]);
      return;
    }
    const from = this.person();
    await this.nav.navigateBack(['/tabs/people', from && ids.includes(from) ? from : ids[0]]);
  }

  private startOver(): void {
    const person = this.person();
    const group = this.groups.find(this.group() ?? '');
    this.show(
      {
        personIds: group?.memberIds ?? (person && this.peopleService.find(person) ? [person] : []),
        method: 'call',
        day: this.today,
        catchUp: true,
        note: '',
      },
      []
    );
    this.draftRestored.set(false);
  }

  private restore({ details, threads }: LogDraft): void {
    const exists = (id: string): boolean => this.peopleService.find(id) !== undefined;
    this.show(
      { ...details, personIds: details.personIds.filter(exists) },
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

  private keepDraft(draft: LogDraft): void {
    this.drafts.save(draft).catch((error: unknown) => {
      console.error('Draft not saved', error);
    });
  }
}

/** Whether there's anything worth keeping beyond the defaults. */
function hasContent({ details, threads }: LogDraft): boolean {
  return details.note.trim() !== '' || threads.some((thread) => thread.title.trim() !== '');
}
