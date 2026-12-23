import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  ActionSheetController,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonRouterLink,
  IonSearchbar,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, create } from 'ionicons/icons';
import type { Group } from '../core/models/group';
import type { Person } from '../core/models/person';
import { relativeDay, today } from '../core/utils/day.util';
import { searchable } from '../core/utils/text.util';
import { GroupsService } from '../groups/groups.service';
import { describeLastCaughtUp } from '../journal/last-caught-up';
import { JournalService } from '../journal/journal.service';
import { PeopleService } from './people.service';

/** Groups, people to keep in touch with, and then those who are context only. */
@Component({
  selector: 'app-people',
  templateUrl: 'people.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonFab,
    IonFabButton,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonRouterLink,
    IonSearchbar,
    IonTitle,
    IonToolbar,
    NgTemplateOutlet,
    RouterLink,
  ],
})
export class PeoplePage {
  private readonly people = inject(PeopleService);
  private readonly groups = inject(GroupsService);
  private readonly journal = inject(JournalService);
  private readonly actionSheets = inject(ActionSheetController);
  private readonly nav = inject(NavController);

  readonly query = signal('');
  readonly searching = computed(() => this.query().trim().length > 0);
  private readonly found = computed(() => this.people.search(this.query()));
  readonly shown = computed(() => this.found().filter(({ kind }) => kind === 'keepInTouch'));
  readonly shownContext = computed(() => this.found().filter(({ kind }) => kind === 'context'));
  readonly shownGroups = computed(() =>
    this.groups.groups().filter(({ name }) => searchable(name).includes(searchable(this.query())))
  );

  /** Who someone context only is, when you last caught up, and the next dated thing in their life. */
  summaryOf(person: Person): { who: string; last: string; next: string } {
    const last = this.people.lastCaughtUpWith(person);
    return {
      who: person.kind === 'context' ? this.people.whoIs(person) : '',
      last: last || person.kind === 'keepInTouch' ? describeLastCaughtUp(last) : '',
      next: this.nextFor(person.id),
    };
  }

  private nextFor(ownerId: string): string {
    const next = this.journal
      .openThreads(ownerId)
      .find((thread) => thread.day && thread.day >= today());
    return next?.day ? `${next.title}, ${relativeDay(next.day)}` : '';
  }

  describeGroup(group: Group): { members: string; last: string; next: string } {
    const { last, waitingFor } = this.people.lastCaughtUpWithGroup(group);
    return {
      members: this.people
        .membersOf(group)
        .map(({ name }) => name)
        .join(', '),
      last: describeLastCaughtUp(last, undefined, waitingFor),
      next: this.nextFor(group.id),
    };
  }

  async add(): Promise<void> {
    const open = (path: string) => (): void => {
      void this.nav.navigateForward(path);
    };
    const sheet = await this.actionSheets.create({
      buttons: [
        { text: 'New person', handler: open('/tabs/people/new') },
        { text: 'New group', handler: open('/tabs/people/group/new') },
        { text: 'Prepare for a visit', handler: open('/tabs/people/visit') },
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await sheet.present();
  }

  constructor() {
    addIcons({ add, create });
  }
}
