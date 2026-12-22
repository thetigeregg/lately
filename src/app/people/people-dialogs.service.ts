import { Injectable, inject } from '@angular/core';
import { AlertController } from '@ionic/angular';

@Injectable({ providedIn: 'root' })
export class PeopleDialogsService {
  private readonly alerts = inject(AlertController);

  confirm(header: string, message: string, action: string): Promise<boolean> {
    return this.present(header, message, [
      { text: 'Cancel', role: 'cancel' },
      { text: action, role: 'destructive' },
    ]);
  }

  /** Runs a change and says so if it couldn't be saved. Returns whether it was. */
  async attempt(change: () => Promise<unknown>): Promise<boolean> {
    try {
      await change();
      return true;
    } catch (error: unknown) {
      console.error(error);
      const message = error instanceof Error ? error.message : String(error);
      await this.present("Couldn't save", message, [{ text: 'OK', role: 'cancel' }]);
      return false;
    }
  }

  private async present(
    header: string,
    message: string,
    buttons: { text: string; role: string }[]
  ): Promise<boolean> {
    const alert = await this.alerts.create({ header, message, buttons });
    await alert.present();
    return (await alert.onDidDismiss()).role === 'destructive';
  }
}
