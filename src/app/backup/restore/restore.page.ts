import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  computed,
  inject,
  signal,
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
  IonNote,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { formatDay, toDay } from '../../core/utils/day.util';
import { PeopleDialogsService } from '../../people/people-dialogs.service';
import { BackupService, type OpenedBackup } from '../backup.service';

/** Opens a backup file, shows what's in it, then replaces everything with it. */
@Component({
  selector: 'app-restore',
  templateUrl: 'restore.page.html',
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
    IonNote,
    IonTitle,
    IonToolbar,
  ],
})
export class RestorePage {
  private readonly backups = inject(BackupService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);
  private readonly document = inject(DOCUMENT);
  private readonly file = signal<File | null>(null);

  readonly password = signal('');
  readonly busy = signal(false);
  readonly opened = signal<OpenedBackup | null>(null);
  readonly fileName = computed(() => this.file()?.name ?? '');
  readonly canOpen = computed(
    () => !this.busy() && this.file() !== null && this.password().length > 0
  );
  readonly madeOn = computed(() => {
    const backup = this.opened();
    return backup ? formatDay(toDay(new Date(backup.createdAt))) : '';
  });
  readonly counts = computed(() => {
    const snapshot = this.opened()?.snapshot;
    return snapshot
      ? [
          { label: 'People', value: snapshot.people.length },
          ...(snapshot.groups.length > 0
            ? [{ label: 'Groups', value: snapshot.groups.length }]
            : []),
          { label: 'Logged contacts', value: snapshot.interactions.length },
          { label: 'Things going on and promises', value: snapshot.threads.length },
        ]
      : [];
  });

  choose(picker: Pick<HTMLInputElement, 'files'>): void {
    const file = picker.files?.item(0);
    if (file) {
      this.file.set(file);
    }
  }

  async open(): Promise<void> {
    const file = this.file();
    if (!file || !this.canOpen()) {
      return;
    }
    this.busy.set(true);
    await this.dialogs.attempt(async () => {
      this.opened.set(await this.backups.open(await file.text(), this.password()));
    }, "Couldn't open the backup");
    this.busy.set(false);
  }

  async restore(backup: OpenedBackup): Promise<void> {
    const confirmed = await this.dialogs.confirm(
      'Replace everything?',
      "Everything in Lately now is deleted and replaced with this backup. This can't be undone.",
      'Replace'
    );
    if (!confirmed) {
      return;
    }
    this.busy.set(true);
    // Nothing may be changed elsewhere in the app until it's done.
    const { body } = this.document;
    body.toggleAttribute('inert', true);
    const restored = await this.dialogs.attempt(async () => {
      try {
        await this.backups.restore(backup);
      } finally {
        body.toggleAttribute('inert', false);
      }
    }, "Couldn't restore");
    this.busy.set(false);
    if (restored) {
      // This page stays in the Settings tab, so don't offer the backup again.
      this.opened.set(null);
      this.file.set(null);
      this.password.set('');
      await this.nav.navigateRoot('/tabs/people');
    }
  }
}
