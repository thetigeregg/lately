import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonRouterLink,
  IonTitle,
  IonToggle,
  IonToolbar,
  type ToggleCustomEvent,
} from '@ionic/angular';
import { CONTACT_METHOD_LABELS, rhythmLabel, type Person } from '../../core/models/person';
import { relationFromWords } from '../../core/models/relationship';
import type { Interaction } from '../../core/models/journal';
import { formatDay, relativeDay } from '../../core/utils/day.util';
import { timeThere } from '../../core/utils/time-zone.util';
import { describeLastCaughtUp } from '../../journal/last-caught-up';
import { GroupsService } from '../../groups/groups.service';
import { JournalService } from '../../journal/journal.service';
import { askAboutLine } from '../../today/today-planner';
import { PeopleDialogsService } from '../people-dialogs.service';
import { PeopleService, type FamilyMember, type PersonConnection } from '../people.service';

@Component({
  selector: 'app-person',
  templateUrl: 'person.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonRouterLink,
    IonTitle,
    IonToggle,
    IonToolbar,
    RouterLink,
  ],
})
export class PersonPage {
  private readonly people = inject(PeopleService);
  private readonly groups = inject(GroupsService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly journal = inject(JournalService);

  readonly formatDay = formatDay;
  readonly relativeDay = relativeDay;

  readonly id = input.required<string>();
  readonly person = computed(() => this.people.find(this.id()));
  /** Who to ask about someone context only, such as "Mom or Dad". */
  readonly askWith = computed(() => {
    const person = this.person();
    const names = person ? this.people.askedAboutWith(person).map(({ name }) => name) : [];
    return new Intl.ListFormat('en', { type: 'disjunction' }).format(names);
  });
  readonly timeThere = computed(() => timeThere(this.person()?.timeZone ?? null));
  readonly group = computed(() => this.groups.groupOf(this.id()));
  readonly connections = computed(() => this.people.connectionsOf(this.id()));
  readonly changingFamily = signal(false);
  readonly family = computed(() => this.people.familyOf(this.id()));
  /** Their own, then their group's, marked with its name. */
  readonly openThreads = computed(() => {
    const group = this.group();
    return [
      ...this.journal.openThreads(this.id()).map((thread) => ({ thread, about: '' })),
      ...(group
        ? this.journal.openThreads(group.id).map((thread) => ({ thread, about: group.name }))
        : []),
    ];
  });
  readonly resolvedThreads = computed(() => this.journal.resolvedThreads(this.id()));
  readonly history = computed(() => this.journal.history(this.id()));
  readonly lastCaughtUp = computed(() => {
    const person = this.person();
    const logged = this.journal.lastCatchUp(this.id());
    const last = person ? this.people.lastCaughtUpWith(person) : null;
    const text = describeLastCaughtUp(last);
    return logged && last && !last.estimated
      ? `${text} (${CONTACT_METHOD_LABELS[logged.method].toLowerCase()})`
      : text;
  });
  /** What's going on with the people connected to them, such as a new grandchild. */
  readonly connectedThreads = computed(() =>
    this.people.newsAround(this.id()).filter((item) => item.about)
  );

  /** Everyone to ask them about who has nothing listed, or empty. */
  readonly askAbout = computed(() => {
    const names = this.people
      .withoutNews(this.people.askAboutWith(this.id()))
      .map(({ who }) => who);
    return names.length > 0 ? askAboutLine(names) : '';
  });

  readonly details = computed(() => {
    const person = this.person();
    if (!person) {
      return [];
    }
    const group = this.group();
    const rhythms = [
      ...(group ? [`With ${group.name}`] : []),
      ...(!group || person.remindSeparately ? [rhythmLabel(person.rhythmDays)] : []),
    ];
    const rhythm = `${rhythms.join(' and ')}${person.paused ? ' (reminders paused)' : ''}`;
    return [
      { label: 'Keep in touch', value: person.kind === 'keepInTouch' ? rhythm : '' },
      { label: 'Good to know', value: person.facts },
      { label: 'Birthday', value: person.birthday ? formatDay(person.birthday) : '' },
      { label: 'Lives in', value: person.location },
    ].filter((detail) => detail.value);
  });

  describe({ method, catchUp, personIds }: Interaction): string {
    const what = method === 'text' && !catchUp ? 'Quick message' : CONTACT_METHOD_LABELS[method];
    const others = personIds
      .filter((id) => id !== this.id())
      .flatMap((id) => this.people.find(id)?.name ?? []);
    return others.length > 0 ? `${what} with ${others.join(', ')} too` : what;
  }

  async connectFamily({ otherId, role, reverseRole }: FamilyMember): Promise<void> {
    await this.changeFamily(() =>
      this.people.connect({
        ...relationFromWords(role, reverseRole),
        fromId: otherId,
        toId: this.id(),
      })
    );
  }

  async hideFamily(member: FamilyMember): Promise<void> {
    await this.changeFamily(() => this.people.hideFamily(this.id(), member));
  }

  /** One at a time: a second tap would connect them twice, or undo the first. */
  private async changeFamily(change: () => Promise<void>): Promise<void> {
    if (this.changingFamily()) {
      return;
    }
    this.changingFamily.set(true);
    await this.dialogs.attempt(change);
    this.changingFamily.set(false);
  }

  /** Whether I can choose to ask this person about someone connected to them. */
  canAskAbout({ person: other }: PersonConnection): boolean {
    return this.person()?.kind === 'keepInTouch' && other?.kind === 'context';
  }

  async setAskAbout(other: Person, event: ToggleCustomEvent): Promise<void> {
    const { checked } = event.detail;
    const saved = await this.dialogs.attempt(() =>
      this.people.setAskWith(other.id, this.id(), checked)
    );
    if (!saved) {
      event.target.checked = !checked;
    }
  }

  async disconnect(connection: PersonConnection): Promise<void> {
    const confirmed = await this.dialogs.confirm(
      'Remove connection?',
      `${this.person()?.name ?? ''} and ${connection.name} will no longer be connected. Neither is deleted.`,
      'Remove'
    );
    if (confirmed) {
      await this.dialogs.attempt(() => this.people.disconnect(connection.relationshipId));
    }
  }
}
