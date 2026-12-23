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
import { reminderOf, type Thread } from '../../core/models/journal';
import { currentMinute, formatDay, hasPassed, today } from '../../core/utils/day.util';
import { GroupsService } from '../../groups/groups.service';
import { PeopleDialogsService } from '../../people/people-dialogs.service';
import { PeopleService } from '../../people/people.service';
import { JournalService } from '../journal.service';

/** Adds a thread for the route's person (`id`) or group, or shows the one in `threadId`. */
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
  private readonly groups = inject(GroupsService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly threadId = input<string>();
  readonly id = input<string>();
  readonly groupId = input<string>();
  /** `visit` if it was opened from a visit's recap. */
  readonly from = input<string>();

  readonly formatDay = formatDay;
  readonly thread = computed(() => this.journal.findThread(this.threadId() ?? ''));
  /** Who it's about: a person, or a group as a whole. */
  readonly owner = computed((): Pick<Thread, 'personId' | 'groupId'> => {
    const groupId = this.groupId();
    return this.thread() ?? { personId: this.id() ?? '', ...(groupId ? { groupId } : {}) };
  });
  readonly ownerName = computed(() => {
    const { personId, groupId } = this.owner();
    return (groupId ? this.groups.find(groupId) : this.people.find(personId))?.name ?? 'someone';
  });
  readonly ownerLink = computed(() => {
    const { personId, groupId } = this.owner();
    return groupId ? `/tabs/people/group/${groupId}` : `/tabs/people/${personId}`;
  });

  readonly title = signal('');
  readonly mine = signal(false);
  readonly day = signal('');
  readonly remindTime = signal('');
  /** Empty for the same day. */
  readonly remindDay = signal('');
  private readonly reminder = computed(() =>
    reminderOf({ day: this.day(), remindTime: this.remindTime(), remindDay: this.remindDay() })
  );
  readonly reminderPassed = computed(() => {
    currentMinute();
    const reminder = this.reminder();
    return reminder !== null && hasPassed(reminder);
  });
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
      this.remindTime.set(thread.remindTime ?? '');
      this.remindDay.set(thread.remindDay ?? '');
    }
  }

  /** Saves everything on the screen; `resolvedOn` also resolves (a day) or reopens (null). */
  async save(resolvedOn = this.thread()?.resolvedOn ?? null): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.saving.set(true);
    const { personId, groupId } = this.owner();
    const leave = this.leaving();
    const thread = this.thread();
    const change = {
      title: this.title(),
      kind: this.mine() ? ('mine' as const) : ('theirs' as const),
      day: this.day() || null,
      remindTime: this.remindTime(),
      remindDay: this.remindDay(),
    };
    const reminder = this.reminder();
    const before = thread && reminderOf(thread);
    const isNew = reminder?.day !== before?.day || reminder?.time !== before?.time;
    if (reminder && isNew && !resolvedOn && !hasPassed(reminder)) {
      await this.dialogs.allowReminder();
    }
    const text = this.newUpdate().trim();
    const saved = await this.dialogs.attempt(() =>
      thread
        ? this.journal.updateThread(thread.id, {
            ...change,
            resolvedOn,
            updates: text ? [...thread.updates, { day: today(), text }] : thread.updates,
          })
        : this.journal.addThread({ ...change, personId, ...(groupId ? { groupId } : {}) })
    );
    this.saving.set(false);
    if (saved) {
      await leave();
    }
  }

  async remove(): Promise<void> {
    const thread = this.thread();
    if (!thread) {
      return;
    }
    const leave = this.leaving();
    const confirmed = await this.dialogs.confirm(
      `Delete "${thread.title}"?`,
      "Its updates are deleted too. To keep it in their history, mark it as resolved instead. This can't be undone.",
      'Delete'
    );
    if (confirmed && (await this.dialogs.attempt(() => this.journal.removeThread(thread.id)))) {
      await leave();
    }
  }

  /**
   * Taken before a change, as a deleted thread has no owner. A group's thread
   * is also opened from its members, so it goes back to where it was opened,
   * as does any thread opened from a visit's recap, which isn't stored.
   */
  private leaving(): () => Promise<void> {
    const { groupId } = this.owner();
    const link = this.ownerLink();
    return async () => {
      if (!(groupId || this.from()) || !(await this.nav.pop())) {
        await this.nav.navigateBack(link);
      }
    };
  }
}
