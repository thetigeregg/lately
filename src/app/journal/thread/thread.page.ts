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
  IonListHeader,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { formatDay, today } from '../../core/utils/day.util';
import { PeopleDialogsService } from '../../people/people-dialogs.service';
import { PeopleService } from '../../people/people.service';
import { JournalService } from '../journal.service';

/** Adds a thread for the route's person (`id`), or shows the one in `threadId`. */
@Component({
  selector: 'app-thread',
  templateUrl: 'thread.page.html',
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
    IonListHeader,
    IonTextarea,
    IonTitle,
    IonToggle,
    IonToolbar,
  ],
})
export class ThreadPage implements OnInit {
  private readonly journal = inject(JournalService);
  private readonly people = inject(PeopleService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly threadId = input<string>();
  readonly id = input<string>();

  readonly formatDay = formatDay;
  readonly thread = computed(() => this.journal.findThread(this.threadId() ?? ''));
  readonly personId = computed(() => this.thread()?.personId ?? this.id() ?? '');
  readonly personName = computed(() => this.people.find(this.personId())?.name ?? 'someone');

  readonly title = signal('');
  readonly mine = signal(false);
  readonly day = signal('');
  readonly newUpdate = signal('');
  readonly saving = signal(false);
  readonly canSave = computed(() => this.title().trim().length > 0 && !this.saving());

  get today(): string {
    return today();
  }

  ngOnInit(): void {
    const thread = this.thread();
    if (thread) {
      this.title.set(thread.title);
      this.mine.set(thread.kind === 'mine');
      this.day.set(thread.day ?? '');
    }
  }

  /** Saves everything on the screen; `resolvedOn` also resolves (a day) or reopens (null). */
  async save(resolvedOn = this.thread()?.resolvedOn ?? null): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.saving.set(true);
    const personId = this.personId();
    const thread = this.thread();
    const change = {
      title: this.title(),
      kind: this.mine() ? ('mine' as const) : ('theirs' as const),
      day: this.day() || null,
    };
    const text = this.newUpdate().trim();
    const saved = await this.dialogs.attempt(() =>
      thread
        ? this.journal.updateThread(thread.id, {
            ...change,
            resolvedOn,
            updates: text ? [...thread.updates, { day: today(), text }] : thread.updates,
          })
        : this.journal.addThread({ ...change, personId })
    );
    this.saving.set(false);
    if (saved) {
      await this.nav.navigateBack(['/tabs/people', personId]);
    }
  }

  async remove(): Promise<void> {
    const thread = this.thread();
    if (!thread) {
      return;
    }
    const confirmed = await this.dialogs.confirm(
      `Delete "${thread.title}"?`,
      "Its updates are deleted too. To keep it in their history, mark it as resolved instead. This can't be undone.",
      'Delete'
    );
    if (confirmed && (await this.dialogs.attempt(() => this.journal.removeThread(thread.id)))) {
      await this.nav.navigateBack(['/tabs/people', thread.personId]);
    }
  }
}
