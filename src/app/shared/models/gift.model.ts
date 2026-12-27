export interface Gift {
  id: number;
  name: string;
  brand: string;
  price: number;
  comment: string;
  url: string;
  photo: string | null;
  userId: number;
  reserved: boolean;
  archived: boolean;
}

export interface CreateGift {
  name: string;
  brand: string | null;
  price: number | null;
  comment: string | null;
  url: string | null;
  photo: string | null;
}
