import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Clipboard } from '@capacitor/clipboard';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonTitle,
  IonToolbar,
  type ViewWillEnter,
} from '@ionic/angular';
import { MODEL_TEST_CASES } from './cases';
import { ModelTestService, buildReport, totals, type CaseResult } from './model-test.service';

/**
 * Temporary: measures how well Apple's on-device model reads made-up notes
 * (docs/ARCHITECTURE.md → Build order, step 2). Remove it once that's decided.
 */
@Component({
  selector: 'app-model-test',
  templateUrl: 'model-test.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
    IonTitle,
    IonToolbar,
  ],
})
export class ModelTestPage implements ViewWillEnter {
  private readonly service = inject(ModelTestService);

  readonly caseCount = MODEL_TEST_CASES.length;
  readonly availability = signal('checking');
  readonly running = signal(false);
  readonly copied = signal(false);
  readonly results = signal<CaseResult[]>([]);
  readonly totals = computed(() => totals(this.results()));

  ionViewWillEnter(): void {
    void this.service.availability().then((status) => {
      this.availability.set(status);
    });
  }

  async run(): Promise<void> {
    if (this.running()) {
      return;
    }
    this.running.set(true);
    this.copied.set(false);
    this.results.set([]);
    try {
      for (const testCase of MODEL_TEST_CASES) {
        const result = await this.service.run(testCase);
        this.results.update((results) => [...results, result]);
      }
    } finally {
      this.running.set(false);
    }
  }

  async copyReport(): Promise<void> {
    await Clipboard.write({ string: buildReport(this.results()) });
    this.copied.set(true);
  }
}
