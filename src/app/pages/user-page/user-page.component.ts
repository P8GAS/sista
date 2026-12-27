import {Component, inject, OnDestroy, OnInit} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {UserService} from '../../shared/services/user.service';
import {User} from '../../shared/models/user.model';
import {AuthService} from '../../shared/services/auth.service';
import {GiftService} from '../../shared/services/gift.service';
import {Gift} from '../../shared/models/gift.model';
import {GiftCardComponent} from './components/gift-card/gift-card.component';
import {FormsModule} from '@angular/forms';
import {AddGiftModalComponent} from './components/add-gift-modal/add-gift-modal.component';
import {NavbarComponent} from '../../shared/components/navbar/navbar.component';
import {Subscription} from 'rxjs';

@Component({
  selector: 'app-user-page',
  imports: [
    GiftCardComponent,
    FormsModule,
    AddGiftModalComponent,
    NavbarComponent
  ],
  templateUrl: './user-page.component.html',
  styleUrl: './user-page.component.css',
})
export class UserPageComponent implements OnInit, OnDestroy {
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private router: Router = inject(Router);
  private readonly userService: UserService = inject(UserService);
  private readonly giftService: GiftService = inject(GiftService);

  private readonly authService = inject(AuthService);
  isCurrentUserPage: boolean = false;
  showArchived: boolean = false;
  archivedGifts: Gift[] = [];

  user: User | null = null;
  gifts: Gift[] = [];

  errorMessage: string = '';
  isLoading: boolean = true;
  isGiftModalOpen: boolean = false;

  userId: string = '';

  private routeSub?: Subscription;

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(params => {
      const id: string | null = params.get('id');

      if (!id) {
        this.errorMessage = 'Invalid ID.';
        this.isLoading = false;
        return;
      }

      this.userId = id;
      this.isCurrentUserPage = Number(id) === Number(this.authService.currentUser()?.id);
      this.showArchived = false;
      this.gifts = [];
      this.archivedGifts = [];
      this.isLoading = true;

      this.userService.getUserById(id).subscribe({
        next: (user: User): void => {
          this.user = user;
          this.isLoading = false;
        },
        error: (error: any): void => {
          console.error(error);
          this.errorMessage = 'User not found.';
          this.isLoading = false;
        }
      });

      this.loadGifts(id);
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
  }

  loadGifts(id: string): void {
    this.giftService.getGiftsByUserId(id).subscribe({
      next: (gifts: Gift[]): void => {
        if (id !== this.userId) return;
        this.gifts = gifts.filter(gift => !gift.archived);
        this.archivedGifts = gifts.filter(gift => gift.archived);
      },
      error: (error: any): void => {
        console.error(error);
        this.errorMessage = 'Cannot get gifts';
      }
    });
  }

  openGiftModal(): void {
    this.isGiftModalOpen = true;
  }

  goBack(): void {
    this.router.navigate(['/']);
  }
}
