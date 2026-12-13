// Shapes mirror the shared contracts; Member 2's version wins when they differ.
export type Mode = "voice" | "video";

export type SessionState =
  | "requested"
  | "accepted"
  | "payment_pending"
  | "paid"
  | "live"
  | "ended"
  | "declined"
  | "expired"
  | "cancelled"
  | "failed";

export interface Professional {
  id: string;
  name: string;
  qualification: string;
  registration: string; // RCI / NMC number
  languages: string[];
  concerns: string[]; // ids from src/content/concerns.ts
  modes: Mode[];
  priceInr: number; // per prepaid block
  blockMinutes: number;
  availableNow: boolean;
  nextSlot?: string;
}
