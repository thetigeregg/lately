import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonChip,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonRouterLink,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import type { Group } from '../../core/models/group';
import type { Thread } from '../../core/models/journal';
import { formatDay, relativeDay } from '../../core/utils/day.util';
import { GroupsService } from '../../groups/groups.service';
import { PeopleService } from '../../people/people.service';
import { askAboutLine } from '../../today/today-planner';
import { JournalService } from '../journal.service';
import { describeLastCaughtUp } from '../last-caught-up';

interface VisitThread {
  thread: Thread;
  /** Whose it is, if not the person's it's listed under. */
  about: string;
}

/** What to know before seeing several people at once. The choice isn't stored. */
@Component({
  selector: 'app-visit',
  templateUrl: 'visit.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    IonBackButton,
    IonButton,
    IonButtons,
    IonChip,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonRouterLink,
    IonSelect,
    IonSelectOption,
    IonTitle,
    IonToolbar,
    NgTemplateOutlet,
    RouterLink,
  ],
})
export class VisitPage {
  private readonly peopleService = inject(PeopleService);
  private readonly groupsService = inject(GroupsService);
  private readonly journal = inject(JournalService);

  readonly formatDay = formatDay;
  readonly relativeDay = relativeDay;

  readonly personIds = signal<string[]>([]);
  readonly groups = this.groupsService.groups;
  /** People to keep in touch with first, as when logging. */
  readonly people = computed(() => [
    ...this.peopleService.keepInTouch(),
    ...this.peopleService.people().filter((person) => person.kind === 'context'),
  ]);
  readonly chosen = computed(() =>
    this.people().filter((person) => this.personIds().includes(person.id))
  );
  readonly logParams = computed(() => ({
    visitors: this.chosen()
      .map(({ id }) => id)
      .join(','),
  }));

  /** What belongs to a group with several of them in it, so it's listed once. */
  readonly shared = computed<VisitThread[]>(() =>
    this.groups()
      .filter((group) => this.comingFrom(group) > 1)
      .flatMap((group) =>
        this.journal.openThreads(group.id).map((thread) => ({ thread, about: group.name }))
      )
  );

  readonly recaps = computed(() => {
    const chosen = this.chosen();
    // Someone connected to several of them is listed under the first. Holds threads and people.
    const listed = new Set<string>();
    return chosen.map((person) => {
      const group = this.groupsService.groupOf(person.id);
      const threads: VisitThread[] = [
        ...this.journal.openThreads(person.id).map((thread) => ({ thread, about: '' })),
        ...(group && this.comingFrom(group) === 1
          ? this.journal.openThreads(group.id).map((thread) => ({ thread, about: group.name }))
          : []),
        ...this.peopleService
          .newsAround(person.id)
          .filter(({ about, thread }) => about && !chosen.some(({ id }) => id === thread.personId)),
      ].filter(({ thread }) => !listed.has(thread.id));
      for (const { thread } of threads) {
        listed.add(thread.id);
      }
      const askAbout = this.peopleService
        .withoutNews(this.peopleService.askAboutWith(person.id))
        .filter(
          ({ personId }) => !listed.has(personId) && !chosen.some(({ id }) => id === personId)
        );
      for (const { personId } of askAbout) {
        listed.add(personId);
      }
      return {
        person,
        last: describeLastCaughtUp(this.peopleService.lastCaughtUpWith(person)),
        threads,
        askAbout: askAbout.length > 0 ? askAboutLine(askAbout.map(({ who }) => who)) : '',
      };
    });
  });

  hasEveryoneFrom(group: Group): boolean {
    return this.comingFrom(group) === group.memberIds.length;
  }

  /** Adds everyone in the group or, if they're all chosen, takes them out. */
  toggleGroup(group: Group): void {
    const remove = this.hasEveryoneFrom(group);
    this.personIds.update((ids) => {
      const others = ids.filter((id) => !group.memberIds.includes(id));
      return remove ? others : [...others, ...group.memberIds];
    });
  }

  private comingFrom(group: Group): number {
    return this.chosen().filter(({ id }) => group.memberIds.includes(id)).length;
  }
}
