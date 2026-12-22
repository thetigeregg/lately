import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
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
  IonToolbar,
} from '@ionic/angular';
import { rhythmLabel } from '../../core/models/person';
import { formatDay, relativeDay } from '../../core/utils/day.util';
import { describeLastCaughtUp } from '../../journal/last-caught-up';
import { PeopleService } from '../../people/people.service';
import { GroupsService } from '../groups.service';

@Component({
  selector: 'app-group',
  templateUrl: 'group.page.html',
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
    IonToolbar,
    RouterLink,
  ],
})
export class GroupPage {
  private readonly groups = inject(GroupsService);
  private readonly people = inject(PeopleService);

  readonly formatDay = formatDay;
  readonly relativeDay = relativeDay;

  readonly groupId = input.required<string>();
  readonly group = computed(() => this.groups.find(this.groupId()));
  readonly summary = computed(() => {
    const group = this.group();
    if (!group) {
      return { last: '', rhythm: '' };
    }
    const { last, waitingFor } = this.people.lastCaughtUpWithGroup(group);
    const who = group.catchUpWith === 'everyone' ? 'everyone' : 'anyone';
    return {
      last: describeLastCaughtUp(last, undefined, waitingFor),
      rhythm: `${rhythmLabel(group.rhythmDays)}, with ${who} in it${group.paused ? ' (reminders paused)' : ''}`,
    };
  });
  readonly members = computed(() => {
    const group = this.group();
    return group
      ? this.people.membersOf(group).map((person) => ({
          person,
          last: describeLastCaughtUp(this.people.lastCaughtUpWith(person)),
        }))
      : [];
  });
  readonly news = computed(() => {
    const group = this.group();
    return group ? this.people.newsAroundGroup(group) : [];
  });
}
