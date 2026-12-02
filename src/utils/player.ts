/**
 * Generate a unique Cricket Player ID (e.g., CP-2026-A7F9C2).
 */
export function generatePlayerId(): string {
  const year = new Date().getFullYear();
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()
      : Math.random().toString(36).substring(2, 8).toUpperCase();

  return `CP-${year}-${randomPart}`;
}

/**
 * Calculate age in completed years from an ISO date string (YYYY-MM-DD).
 * Returns null if the date is missing, invalid, or in the future.
 */
export function calculateAge(dateOfBirth?: string | null): number | null {
  if (!dateOfBirth) return null;

  const dob = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return null;

  const today = new Date();
  if (dob > today) return null;

  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }

  return age >= 0 ? age : null;
}


/**
 * Format a live countdown string from an ISO deadline timestamp.
 */
export function formatDeadlineCountdown(isoDeadline: string): {
  label: string;
  expired: boolean;
} {
  const diffMs = Date.parse(isoDeadline) - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return { label: 'Registration Closed', expired: true };
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return { label: `${days}d ${hours}h ${minutes}m left`, expired: false };
  }
  if (hours > 0) {
    return { label: `${hours}h ${minutes}m left`, expired: false };
  }
  return { label: `${Math.max(1, minutes)}m left`, expired: false };
}

/**
 * Format an ISO timestamp in Asia/Kolkata (IST) timezone.
 */
export function formatKolkataDateTime(isoString?: string | null): string {
  if (!isoString) return 'TBD (IST)';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'TBD (IST)';

  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date)} IST`;
}

/**
 * Convert an ISO timestamp to an HTML datetime-local string in Asia/Kolkata (+05:30).
 */
export function toKolkataInputValue(isoString?: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

/**
 * Convert a datetime-local value (assumed Asia/Kolkata) into an ISO string with +05:30 offset.
 */
export function fromKolkataInputValue(localDateTime: string): string {
  if (!localDateTime) return '';
  return new Date(`${localDateTime}:00+05:30`).toISOString();
}
