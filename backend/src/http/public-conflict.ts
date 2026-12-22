import { ConflictException } from "@nestjs/common";

const messages = {
  receipt_preview_expired:
    "This review expired. Review the Excel file again before posting.",
  receipt_review_changed:
    "Inventory changed since this review. Review the Excel file again before posting.",
  lot_expired: "Expired lots cannot be issued.",
  lot_missing: "Stock lot does not exist.",
  lot_expiry_mismatch: "The lot already has a different expiry setting.",
  lot_wrong_return: "A return must use the original issue lot.",
  lot_shortage: "Insufficient stock in this lot.",
  untracked_stock_shortage: "Insufficient untracked stock.",
  preventive_replay_mismatch:
    "This request key already created a different plan.",
  preventive_already_completed: "This occurrence was already recorded.",
  preventive_stale:
    "The schedule has changed. Reload to see its current due date.",
  preventive_asset_unavailable:
    "This equipment is unavailable for preventive service.",
} as const;

export class PublicConflict extends ConflictException {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
  }
}
