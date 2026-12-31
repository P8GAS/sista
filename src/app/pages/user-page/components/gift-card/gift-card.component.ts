import {Component, inject, input, InputSignal, output, OutputEmitterRef} from '@angular/core';
import {GiftDetailsModalComponent} from '../gift-details-modal/gift-details-modal.component';
import { Gift } from '../../../../shared/models/gift.model';
import {GiftService} from '../../../../shared/services/gift.service';
import {AuthService} from '../../../../shared/services/auth.service';
import {ActivatedRoute} from '@angular/router';
import {EditGiftModalComponent} from '../edit-gift-modal/edit-gift-modal.component';

@Component({
  selector: 'app-gift-card',
  imports: [
    GiftDetailsModalComponent,
    EditGiftModalComponent
  ],
  templateUrl: './gift-card.component.html',
  styleUrls: ['../reserved-gift.css', './gift-card.component.css'],
})
export class GiftCardComponent {
  private giftService: GiftService = inject(GiftService);
  protected authService: AuthService = inject(AuthService);
  private route: ActivatedRoute = inject(ActivatedRoute);

  gift: InputSignal<Gift> = input.required<Gift>();
  loadGifts: OutputEmitterRef<void> = output<void>();
  isCurrentUserPage: boolean = false;
  isEditGiftModalOpen: boolean = false;
  isGiftDetailsModalOpen: boolean = false;
  cardPosition!: DOMRect;

  openGiftDetailsModal(event: MouseEvent): void {
    this.cardPosition = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.isGiftDetailsModalOpen = true;
  }

  ngOnInit(): void {
    const id: string | null = this.route.snapshot.paramMap.get('id');
    this.isCurrentUserPage = id !== null && Number(id) === Number(this.authService.currentUser()?.id);
  }

  deleteGift(giftId: number): void {
    const userId: number | undefined = this.authService.currentUser()?.id;
    this.giftService.deleteGift(userId, giftId).subscribe({
      next: (response: Object): void => {
        console.log("Gift deleted !", response);
        this.loadGifts.emit()
      },
      error: (error: any): void => {
        console.error("HTTP error:", error);
      }
    });
  }

  reserveGift(): void {
    const userId = this.route.snapshot.paramMap.get('id');
    const gift = this.gift();
    if (!userId || this.isCurrentUserPage || (gift.reserved && !gift.reservedByMe)) return;

    const reserved = !gift.reserved;
    this.giftService.toggleReservation(+userId, gift.id, reserved).subscribe({
      next: (): void => {
        this.loadGifts.emit();
      },
      error: (error): void => {
        if (error.status === 409) {
          this.loadGifts.emit();
          return;
        }
        console.error("Error while reserving", error);
      }
    });
  }

  openEditGiftModal(): void {
    this.isGiftDetailsModalOpen = false;
    this.isEditGiftModalOpen = true;
  }

  onGiftUpdated(): void {
    this.loadGifts.emit();
  }
}
