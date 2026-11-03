/**
 * Shared field validation.
 *
 * One source of truth for the whole app. Each validator returns an error
 * message, or null when the value is acceptable.
 *
 * These rules are deliberately kept at least as strict as the server's
 * (backend/src/utils/validation.ts and validation.util.ts). A form that is
 * looser than the server produces the worst possible experience: the user
 * passes every field, submits, and is rejected by a generic server error
 * with nothing highlighted.
 */

export type Validator = (value: string) => string | null;

/** Digits only, so formatting characters never count toward length. */
const digitCount = (v: string) => v.replace(/\D/g, '').length;

export const required = (label: string): Validator => (v) =>
  v && v.trim() ? null : `${label} is required`;

export const validateEmail: Validator = (v) => {
  const value = v.trim();
  if (!value) return 'Email is required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter a valid email address, for example name@example.com';
  if (value.length > 254) return 'Email address is too long';
  return null;
};

export const validateFullName: Validator = (v) => {
  const value = v.trim();
  if (!value) return 'Full name is required';
  if (value.length < 2) return 'Full name must be at least 2 characters';
  if (value.length > 255) return 'Full name cannot exceed 255 characters';
  // Apostrophes and hyphens are common in real names; digits are not.
  if (!/^[\p{L}\s'’\-.]+$/u.test(value)) return 'Full name can only contain letters, spaces, hyphens and apostrophes';
  return null;
};

/**
 * Phone is optional, but when supplied it must satisfy the server's rule of
 * at least 10 digits. The form previously accepted 7, so valid-looking
 * numbers were rejected only after submitting.
 */
export const validatePhone: Validator = (v) => {
  const value = v.trim();
  if (!value) return null;
  if (!/^\+?[\d\s\-()]+$/.test(value)) return 'Phone number can only contain digits, spaces, +, - and brackets';
  if (digitCount(value) < 10) return 'Phone number must have at least 10 digits, including the area code';
  if (digitCount(value) > 15) return 'Phone number cannot have more than 15 digits';
  return null;
};

export const PASSWORD_MIN_LENGTH = 8;

export const validatePassword: Validator = (v) => {
  if (!v) return 'Password is required';
  if (v.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  if (v.length > 128) return 'Password cannot exceed 128 characters';
  if (!/[A-Za-z]/.test(v)) return 'Password must include at least one letter';
  if (!/[0-9]/.test(v)) return 'Password must include at least one number';
  return null;
};

export const validateConfirmPassword = (password: string): Validator => (v) => {
  if (!v) return 'Please re-enter your password';
  if (v !== password) return 'Passwords do not match';
  return null;
};

export const validateDateOfBirth: Validator = (v) => {
  if (!v) return 'Date of birth is required';
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) return 'Enter a valid date';
  const today = new Date();
  if (date > today) return 'Date of birth cannot be in the future';
  let age = today.getFullYear() - date.getFullYear();
  const m = today.getMonth() - date.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < date.getDate())) age--;
  if (age > 120) return 'Enter a valid date of birth';
  return null;
};

export const validatePassportNumber: Validator = (v) => {
  const value = v.trim();
  if (!value) return 'Passport number is required';
  if (!/^[A-Za-z0-9]{6,20}$/.test(value)) return 'Passport number must be 6-20 letters and numbers, with no spaces';
  return null;
};

/** Longer free-text answers, such as the persecution summary. */
export const validateNarrative = (minWords: number): Validator => (v) => {
  const words = v.trim().split(/\s+/).filter(Boolean).length;
  if (!words) return 'This answer is required';
  if (words < minWords) return `Please give more detail — at least ${minWords} words (currently ${words})`;
  return null;
};

/**
 * Run a set of validators over a form and collect every error at once, so
 * the user sees all problems rather than fixing them one submit at a time.
 */
export function validateForm<T extends Record<string, string>>(
  values: T,
  validators: Partial<Record<keyof T, Validator>>
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const key of Object.keys(validators) as (keyof T)[]) {
    const validator = validators[key];
    if (!validator) continue;
    const message = validator(values[key] ?? '');
    if (message) errors[key as string] = message;
  }
  return errors;
}

export const isValid = (errors: Record<string, string>) => Object.keys(errors).length === 0;

/** 0-4 strength score for the meter shown under a password field. */
export function passwordStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= PASSWORD_MIN_LENGTH) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const capped = Math.min(score, 4);
  const labels = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];
  const colors = ['bg-red-500', 'bg-orange-500', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-600'];
  return { score: capped, label: labels[capped], color: colors[capped] };
}
