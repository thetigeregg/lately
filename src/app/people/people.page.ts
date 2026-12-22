import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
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
  IonRouterLink,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, create } from 'ionicons/icons';
import { PeopleService } from './people.service';

/** People to keep in touch with; searching covers everyone. */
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
    IonRouterLink,
    IonSearchbar,
    IonTitle,
    IonToolbar,
    RouterLink,
  ],
})
export class PeoplePage {
  private readonly people = inject(PeopleService);

  readonly query = signal('');
  readonly searching = computed(() => this.query().trim().length > 0);
  readonly shown = computed(() =>
    this.searching() ? this.people.search(this.query()) : this.people.keepInTouch()
  );
  readonly contextCount = computed(
    () => this.people.people().length - this.people.keepInTouch().length
  );

  constructor() {
    addIcons({ add, create });
  }
}
