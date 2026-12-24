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
import { reminderOf, type InteractionDetails, type ThreadDetails } from '../../core/models/journal';
import type { ContactMethod } from '../../core/models/person';
import { formatDay, hasPassed, today } from '../../core/utils/day.util';
import { searchable } from '../../core/utils/text.util';
import { GroupsService } from '../../groups/groups.service';
import { PeopleDialogsService } from '../../people/people-dialogs.service';
import { PeopleService } from '../../people/people.service';
import { ClaudeKeyService } from '../../suggestions/claude-key.service';
import {
  SuggestionsService,
  type Suggestion,
  type SuggestionResult,
} from '../../suggestions/suggestions.service';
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
  private readonly groupsService = inject(GroupsService);
  private readonly journal = inject(JournalService);
  private readonly drafts = inject(LogDraftService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);
  private readonly suggestions = inject(SuggestionsService);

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

  readonly groups = this.groupsService.groups;

  readonly method = signal<ContactMethod>('call');
  readonly personIds = signal<string[]>([]);
  readonly day = signal(today());
  readonly catchUp = signal(true);
  readonly note = signal('');
  readonly threads = signal<ThreadDetails[]>([]);
  readonly draftRestored = signal(false);
  readonly saving = signal(false);

  readonly suggestionsOn = inject(ClaudeKeyService).hasKey;
  readonly suggesting = signal(false);
  /** What Claude found and I haven't added yet; null before asking. */
  readonly suggested = signal<SuggestionResult | null>(null);
  readonly canSuggest = computed(
    () =>
      this.ready() &&
      !this.suggesting() &&
      this.personIds().length > 0 &&
      this.day() !== '' &&
      this.note().trim() !== ''
  );
  /** Changes when the page moves on to another note, whose suggestions these aren't. */
  private noteShown = 0;
  private visible = true;
  /** Who was in Lately when I asked. Names that didn't match them then still don't. */
  private knownWhenAsked = new Set<string>();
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
      this.threads().every((thread) => thread.title.trim() && this.aboutId(thread))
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
    this.visible = true;
    if (this.day() === this.openedOn && !this.interactionId() && !hasContent(this.state())) {
      this.day.set(today());
      this.openedOn = today();
    }
  }

  /** Leaving before the delay is up must not lose the last words. */
  ionViewWillLeave(): void {
    this.visible = false;
    this.keepDraft();
  }

  async discardDraft(): Promise<void> {
    if (await this.dialogs.attempt(() => this.drafts.discard(this.draftId))) {
      this.startOver();
    }
  }

  /** About the group when logging from it with everyone in it, otherwise the first person. */
  addThread(): void {
    const from = this.startedFor?.kind === 'group' ? this.startedFor.id : '';
    const everyone = this.groupsService
      .find(from)
      ?.memberIds.every((id) => this.personIds().includes(id));
    this.threads.update((threads) => [
      ...threads,
      {
        personId: everyone ? '' : (this.personIds().at(0) ?? ''),
        ...(everyone ? { groupId: from } : {}),
        kind: 'theirs',
        title: '',
        day: null,
      },
    ]);
  }

  /** The group or person it's about, or empty until one is chosen. */
  aboutId({ groupId, personId }: ThreadDetails): string {
    return groupId ? (this.groupsService.find(groupId)?.id ?? '') : personId;
  }

  /** Makes it about a group or a person. */
  setAbout(index: number, id: string): void {
    const isGroup = this.groupsService.find(id) !== undefined;
    this.threads.update((threads) =>
      threads.map((thread, i) => {
        if (i !== index) {
          return thread;
        }
        const { groupId: _groupId, ...rest } = thread;
        return isGroup ? { ...rest, personId: '', groupId: id } : { ...rest, personId: id };
      })
    );
  }

  changeThread(index: number, change: Partial<ThreadDetails>): void {
    this.threads.update((threads) =>
      threads.map((thread, i) => (i === index ? { ...thread, ...change } : thread))
    );
  }

  reminderPassed(thread: ThreadDetails): boolean {
    const reminder = reminderOf(thread);
    return reminder !== null && hasPassed(reminder);
  }

  removeThread(index: number): void {
    this.threads.update((threads) => threads.filter((_, i) => i !== index));
  }

  /** Sends the note to Claude, with names replaced. */
  async suggest(): Promise<void> {
    if (!this.canSuggest()) {
      return;
    }
    const shown = this.noteShown;
    const known = new Set(this.peopleService.people().map(({ id }) => id));
    this.suggesting.set(true);
    await this.dialogs.attempt(async () => {
      try {
        const result = await this.suggestions.suggest(this.note(), this.personIds(), this.day());
        if (shown === this.noteShown) {
          this.knownWhenAsked = known;
          this.suggested.set({
            ...result,
            suggestions: result.suggestions.filter((found) => !this.isTracked(found)),
          });
        }
      } catch (error: unknown) {
        // Not worth interrupting whatever I'm doing by now.
        if (shown === this.noteShown && this.visible) {
          throw error;
        }
      }
    }, 'No suggestions');
    if (shown === this.noteShown) {
      this.suggesting.set(false);
    }
  }

  /** "About Mia (new)", with the day if there is one. */
  describe(suggestion: Suggestion): string {
    const { name, kind, day } = suggestion;
    const known = this.peopleService.find(this.personFor(suggestion))?.name;
    const who = known ?? (suggestion.who === 'several' ? `${name} (choose who)` : `${name} (new)`);
    return [kind === 'mine' ? `For me to do, about ${who}` : `About ${who}`, day && formatDay(day)]
      .filter(Boolean)
      .join(' · ');
  }

  /** Someone new is added first, once I've checked who they are. */
  async addSuggestion(suggestion: Suggestion): Promise<void> {
    const { title, kind, day, name, relation, relatedToId } = suggestion;
    const unclear = suggestion.who === 'several';
    const personId =
      this.personFor(suggestion) ||
      (!unclear &&
        (await this.dialogs.addSomeoneNew(
          relatedToId ?? this.personIds().at(0) ?? null,
          'context',
          {
            name,
            relation,
          }
        )));
    if (!personId && !unclear) {
      return;
    }
    // Without a person, the entry can't be saved until I choose one.
    this.threads.update((threads) => [...threads, { personId: personId || '', kind, title, day }]);
    this.suggested.update(
      (result) =>
        result && {
          ...result,
          suggestions: result.suggestions
            .filter((other) => other !== suggestion)
            // More news about the same new person.
            .map((other) =>
              personId && other.who === 'new' && other.name === name && !other.sharedName
                ? { ...other, personId }
                : other
            ),
        }
    );
  }

  /** Who it's about, including someone I've added by hand since. */
  private personFor({ personId, who, name, sharedName }: Suggestion): string {
    if (personId || who !== 'new' || sharedName) {
      return personId;
    }
    const added = this.peopleService
      .people()
      .filter(
        (person) =>
          !this.knownWhenAsked.has(person.id) && searchable(person.name) === searchable(name)
      );
    return added.length === 1 ? added[0].id : '';
  }

  /**
   * Already in this entry, or being followed, for them or their group. A
   * group's needs the same title, since similar news may be about someone else.
   */
  private isTracked({ personId, kind, title, day }: Suggestion): boolean {
    const wordsIn = (text: string): string[] =>
      searchable(text)
        .split(/[^\p{L}\p{N}]+/u)
        .filter((word) => word.length > 3);
    const groupId = this.groupsService.groupOf(personId)?.id;
    const theirs = [personId, groupId].flatMap((id) => (id ? this.journal.openThreads(id) : []));
    return [...this.threads(), ...theirs].some(
      (thread) =>
        personId !== '' &&
        [personId, groupId].includes(this.aboutId(thread)) &&
        thread.kind === kind &&
        (searchable(thread.title) === searchable(title) ||
          (this.aboutId(thread) === personId &&
            day !== null &&
            thread.day === day &&
            wordsIn(thread.title).some((word) => wordsIn(title).includes(word))))
    );
  }

  async showWhatWasSent(): Promise<void> {
    await this.dialogs.tell('Your note, as sent', this.suggested()?.sent ?? '');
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
      this.setAbout(index, id);
    }
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.saving.set(true);
    const id = this.interactionId();
    const { details, threads } = this.state();
    if (threads.some((thread) => reminderOf(thread) && !this.reminderPassed(thread))) {
      await this.dialogs.allowReminder();
    }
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
    const group = this.groupsService.find(this.group() ?? '');
    if (group?.memberIds.some((id) => ids.includes(id))) {
      await this.nav.navigateBack(['/tabs/people/group', group.id]);
      return;
    }
    const from = this.person();
    const personId = from && ids.includes(from) ? from : ids.at(0);
    await this.nav.navigateBack(personId ? ['/tabs/people', personId] : '/tabs/people');
  }

  private startOver(): void {
    const group = this.groupsService.find(this.group() ?? '');
    const person = this.peopleService.find(this.person() ?? '');
    const visitors = (this.visitors() ?? '').split(',').filter((id) => this.peopleService.find(id));
    this.draftId = crypto.randomUUID();
    this.startedFor = group
      ? { kind: 'group', id: group.id }
      : person
        ? { kind: 'person', id: person.id }
        : visitors.length > 0
          ? { kind: 'visit', id: [...visitors].sort().join(',') }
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
    this.startedFor = startedFor ?? null;
    this.show(
      { ...details, personIds: details.personIds.filter(exists) },
      threads.map(({ groupId, ...thread }) =>
        groupId && this.groupsService.find(groupId)
          ? { ...thread, groupId }
          : exists(thread.personId)
            ? thread
            : { ...thread, personId: '' }
      )
    );
    this.draftRestored.set(true);
  }

  private show(details: InteractionDetails, threads: ThreadDetails[]): void {
    this.noteShown++;
    this.suggesting.set(false);
    this.suggested.set(null);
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
