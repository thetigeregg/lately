import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonList,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { PeopleDialogsService } from '../../people/people-dialogs.service';
import { BackupService } from '../backup.service';

const MIN_LENGTH = 12;

@Component({
  selector: 'app-backup',
  templateUrl: 'backup.page.html',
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
    IonList,
    IonTitle,
    IonToolbar,
  ],
})
export class BackupPage {
  private readonly backups = inject(BackupService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly minLength = MIN_LENGTH;
  readonly password = signal('');
  readonly repeated = signal('');
  readonly busy = signal(false);
  /** Shown once both are filled in, so it doesn't complain while typing. */
  readonly problem = computed(() => {
    const [password, repeated] = [this.password(), this.repeated()];
    if (!repeated || password.startsWith(repeated)) {
      return '';
    }
    return "The passwords don't match.";
  });
  readonly canSave = computed(
    () =>
      !this.busy() && this.password().length >= MIN_LENGTH && this.password() === this.repeated()
  );

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.busy.set(true);
    await this.dialogs.attempt(async () => {
      if (await this.backups.create(this.password())) {
        await this.nav.navigateBack('/tabs/settings');
      }
    }, "Couldn't back up");
    this.busy.set(false);
  }
}
