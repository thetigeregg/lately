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
  IonCheckbox,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import type { CatchUpWith } from '../../core/models/group';
import { newPersonDetails } from '../../core/models/person';
import { JournalService } from '../../journal/journal.service';
import { PeopleDialogsService } from '../../people/people-dialogs.service';
import { PeopleService } from '../../people/people.service';
import { RhythmFieldComponent } from '../../people/rhythm-field/rhythm-field.component';
import { GroupsService } from '../groups.service';

/** Adds a group, or edits the one in the route's `groupId`. */
@Component({
  selector: 'app-group-form',
  templateUrl: 'group-form.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    IonBackButton,
    IonButton,
    IonButtons,
    IonCheckbox,
    IonContent,
    IonHeader,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonSelect,
    IonSelectOption,
    IonTitle,
    IonToggle,
    IonToolbar,
    RhythmFieldComponent,
  ],
})
export class GroupFormPage implements OnInit {
  private readonly groups = inject(GroupsService);
  private readonly people = inject(PeopleService);
  private readonly journal = inject(JournalService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly groupId = input<string>();
  readonly backHref = computed(() => {
    const id = this.groupId();
    return id ? `/tabs/people/group/${id}` : '/tabs/people';
  });

  readonly name = signal('');
  readonly memberIds = signal<readonly string[]>([]);
  readonly rhythmDays = signal<number | null>(newPersonDetails('', 'keepInTouch').rhythmDays);
  readonly catchUpWith = signal<CatchUpWith>('anyone');
  readonly paused = signal(false);
  readonly saving = signal(false);

  /** Everyone who could be in it, with the other group they're in, if any. */
  readonly candidates = computed(() =>
    this.people.keepInTouch().map((person) => {
      const group = this.groups.groupOf(person.id);
      return { person, elsewhere: group && group.id !== this.groupId() ? group.name : '' };
    })
  );
  readonly canSave = computed(
    () =>
      this.name().trim().length > 0 &&
      this.memberIds().length >= this.groups.minMembers(this.groupId()) &&
      this.rhythmDays() !== null &&
      !this.saving()
  );

  ngOnInit(): void {
    const group = this.groups.find(this.groupId() ?? '');
    if (!group) {
      return;
    }
    this.name.set(group.name);
    this.memberIds.set(group.memberIds);
    this.rhythmDays.set(group.rhythmDays);
    this.catchUpWith.set(group.catchUpWith);
    this.paused.set(group.paused);
  }

  setMember(id: string, member: boolean): void {
    this.memberIds.update((ids) => [
      ...ids.filter((other) => other !== id),
      ...(member ? [id] : []),
    ]);
  }

  async save(): Promise<void> {
    const rhythmDays = this.rhythmDays();
    if (!this.canSave() || rhythmDays === null) {
      return;
    }
    this.saving.set(true);
    const details = {
      name: this.name(),
      memberIds: [...this.memberIds()],
      rhythmDays,
      catchUpWith: this.catchUpWith(),
      paused: this.paused(),
    };
    await this.dialogs.attempt(async () => {
      let id = this.groupId();
      if (id) {
        await this.groups.update(id, details);
      } else {
        ({ id } = await this.groups.add(details));
      }
      await this.nav.navigateBack(['/tabs/people/group', id]);
    });
    this.saving.set(false);
  }

  async remove(): Promise<void> {
    const group = this.groups.find(this.groupId() ?? '');
    if (!group) {
      return;
    }
    const threads = [
      ...this.journal.openThreads(group.id),
      ...this.journal.resolvedThreads(group.id),
    ].length;
    const confirmed = await this.dialogs.confirm(
      `Delete ${group.name}?`,
      `${threads > 0 ? "What's going on with the group as a whole is deleted too. " : ''}The people in it keep their own notes and history, and go back to their own reminders.`,
      'Delete'
    );
    if (confirmed && (await this.dialogs.attempt(() => this.groups.remove(group.id)))) {
      await this.nav.navigateRoot('/tabs/people', { animationDirection: 'back' });
    }
  }
}
