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
  styleUrl: './gift-card.component.css',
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
  showArchiveWarning: boolean = false;
  cardPosition!: DOMRect;

  openGiftDetailsModal(event: MouseEvent): void {
    this.showArchiveWarning = false;
    this.cardPosition = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.isGiftDetailsModalOpen = true;
  }

  ngOnInit(): void {
    const id: string | null = this.route.snapshot.paramMap.get('id');
    this.isCurrentUserPage = id !== null && Number(id) === Number(this.authService.currentUser()?.id);
  }

  archiveGift(): void {
    const userId = this.authService.currentUser()?.id;
    if (!userId || !this.isCurrentUserPage) return;

    const gift = this.gift();
    if (!gift.archived && gift.reserved && !this.showArchiveWarning) {
      this.showArchiveWarning = true;
      return;
    }

    this.giftService.toggleArchive(userId, gift.id, !gift.archived, this.showArchiveWarning).subscribe({
      next: (): void => {
        this.isGiftDetailsModalOpen = false;
        this.loadGifts.emit();
      },
      error: (error): void => {
        if (error.status === 409) {
          this.showArchiveWarning = true;
          return;
        }
        console.error("Error updating gift archive", error);
      }
    });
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
      const userId: string | null = this.route.snapshot.paramMap.get('id');
      const giftId: number = this.gift().id;

      const newReservedState: boolean = !this.gift().reserved;

      if(userId !== null) {
        this.giftService.toggleReservation(+userId, giftId, newReservedState)
          .subscribe({
            next: (): void => {
              this.gift().reserved = newReservedState;
            },
            error: (err: any): void => {
              console.error("Error while reserving", err);
            }
          });
      }
  }

  openEditGiftModal(): void {
    this.isGiftDetailsModalOpen = false;
    this.isEditGiftModalOpen = true;
  }

  onGiftUpdated(): void {
    this.loadGifts.emit();
  }
}
