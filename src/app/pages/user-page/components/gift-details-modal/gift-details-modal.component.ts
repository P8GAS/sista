import {Component, ElementRef, input, InputSignal, output, OutputEmitterRef, ViewChild} from '@angular/core';
import {Gift} from '../../../../shared/models/gift.model';

@Component({
  selector: 'app-gift-details-modal',
  templateUrl: './gift-details-modal.component.html',
  styleUrl: './gift-details-modal.component.css',
})
export class GiftDetailsModalComponent {
  gift: InputSignal<Gift> = input.required<Gift>();
  cardPosition: InputSignal<DOMRect> = input.required<DOMRect>();
  isCurrentUserPage: InputSignal<boolean> = input.required<boolean>();

  closeModal: OutputEmitterRef<boolean> = output<boolean>();
  reserveGift: OutputEmitterRef<void> = output<void>();
  editGift: OutputEmitterRef<void> = output<void>();
  showArchiveWarning = input(false);
  cancelArchive = output<void>();
  archiveGift: OutputEmitterRef<void> = output<void>();
  deleteGift: OutputEmitterRef<void> = output<void>();

  @ViewChild('panel') panel!: ElementRef<HTMLElement>;
  @ViewChild('warning') set warning(element: ElementRef<HTMLElement> | undefined) {
    if (element) {
      element.nativeElement.querySelector('button')?.focus();
    } else if (this.showArchiveWarning() === false && this.panel) {
      this.panel.nativeElement.focus({preventScroll: true});
    }
  }

  isClosing: boolean = false;
  private previousFocus = document.activeElement as HTMLElement | null;

  ngAfterViewInit(): void {
    const panel = this.panel.nativeElement;
    const modal = panel.getBoundingClientRect();
    const card = this.cardPosition();
    const x = card.left + card.width / 2 - (modal.left + modal.width / 2);
    const y = card.top + card.height / 2 - (modal.top + modal.height / 2);

    // Measure the full modal first, then start the CSS transition at the card.
    panel.style.setProperty('--card-position',
      `translate(${x}px, ${y}px) scale(${card.width / modal.width}, ${card.height / modal.height}) rotateY(-180deg)`);
    panel.classList.add('at-card');
    panel.getBoundingClientRect();
    panel.classList.remove('at-card');
    panel.focus({preventScroll: true});
  }

  onTab(event: KeyboardEvent): void {
    if (event.key !== "Tab") return;
    const panel = this.panel.nativeElement;
    const buttons = panel.parentElement!.querySelectorAll<HTMLElement>(
      '.modal-content:not([inert]) button, .modal-content:not([inert]) a[href]'
    );
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.target === panel || event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  onClose(): void {
    if (this.showArchiveWarning()) {
      this.cancelArchive.emit();
    }
    this.isClosing = true;
  }

  onAnimationEnd(event: AnimationEvent): void {
    if (this.isClosing && event.target === event.currentTarget) {
      this.previousFocus?.focus({preventScroll: true});
      this.closeModal.emit(false);
    }
  }
}
