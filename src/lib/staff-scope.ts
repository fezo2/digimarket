// A staff admin (adminDataFrom set) can do everything the owner can, on any
// record, except two things: delete, and serve themselves. So no action on
// their own account, store or orders, and nothing on another admin's
// account. A full admin (adminDataFrom null) is the owner and is never
// limited here. adminDataFrom is only the "staff" flag now; it no longer
// hides older records.

export type StaffActor = { id: string; adminDataFrom: Date | null };

export type StaffTarget = {
  // When the record (order, payout, account) was created.
  createdAt?: Date | null;
  // Accounts the action benefits or touches: buyer, seller owner, user.
  userIds?: (string | null | undefined)[];
  // The target is an admin account.
  admin?: boolean;
};

export function staffMayNotTouch(actor: StaffActor, target: StaffTarget) {
  if (!actor.adminDataFrom) return false;
  if (target.userIds?.some((id) => id === actor.id)) return true;
  return Boolean(target.admin);
}

export const STAFF_DENIED = "الأدمن المساعد مايقدرش يعمل ده";

// Deleting stays with the owner.
export const STAFF_NO_DELETE = "الحذف للأونر بس";
export function isStaffAdmin(actor: { adminDataFrom: Date | null }) {
  return Boolean(actor.adminDataFrom);
}
