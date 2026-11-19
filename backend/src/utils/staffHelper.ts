import Staff from '../models/Staff';

/**
 * Trova il profilo Staff collegato all'utente loggato.
 * Prima cerca per userId, poi per email (con auto-link).
 */
export async function getStaffByUser(userId: string, userEmail?: string) {
  // Utenti "link accessi" (userId = link:<staffId>): risolvi direttamente lo staff,
  // senza auto-linkare per non sovrascrivere un eventuale account reale.
  if (String(userId).startsWith('link:')) {
    const staffId = String(userId).slice(5);
    if (/^[a-f0-9]{24}$/i.test(staffId)) return await Staff.findById(staffId);
    if (userEmail) return await Staff.findOne({ email: userEmail });
    return null;
  }
  let staff = await Staff.findOne({ userId });
  if (!staff && userEmail) {
    staff = await Staff.findOne({ email: userEmail });
    if (staff) {
      staff.userId = userId as any;
      await staff.save();
    }
  }
  return staff;
}
