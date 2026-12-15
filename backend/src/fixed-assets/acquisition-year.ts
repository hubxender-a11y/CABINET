import { BadRequestException } from '@nestjs/common';
import { parseCalendarDate } from '../calendar-date';

type Acquisition = { acquiredAt: Date; acquisitionYearOnly?: boolean | null };
type AcquisitionInput = { acquiredAt?: string; acquisitionYear?: number };

export function resolveAssetAcquisition(input: AcquisitionInput, existing?: Acquisition, now = new Date()) {
  if (input.acquiredAt != null && input.acquisitionYear != null) {
    throw new BadRequestException("Indiquez une année ou une date d’acquisition, pas les deux.");
  }
  if (input.acquisitionYear != null) {
    const year = input.acquisitionYear;
    const currentYear = Number(new Intl.DateTimeFormat('en', {timeZone:'Africa/Kinshasa', year:'numeric'}).format(now));
    if (!Number.isInteger(year) || year < 1000 || year > currentYear) {
      throw new BadRequestException("Choisissez une année d’acquisition valide, non future.");
    }
    if (existing?.acquiredAt.getUTCFullYear() === year) return { acquiredAt: existing.acquiredAt, acquisitionYearOnly: existing.acquisitionYearOnly ?? null, changed: false };
    // The database uses a date for ordering only. The precise day is unknown.
    return { acquiredAt: new Date(Date.UTC(year, 0, 1)), acquisitionYearOnly: true, changed: true };
  }
  if (input.acquiredAt != null) {
    if (!parseCalendarDate(input.acquiredAt.slice(0,10))) throw new BadRequestException("La date d’acquisition est invalide.");
    const date = new Date(input.acquiredAt);
    if (!Number.isFinite(date.getTime()) || date > now) throw new BadRequestException("La date d’acquisition doit être valide et non future.");
    return { acquiredAt: date, acquisitionYearOnly: null, changed: !existing || existing.acquiredAt.getTime() !== date.getTime() || existing.acquisitionYearOnly === true };
  }
  if (existing) return { acquiredAt: existing.acquiredAt, acquisitionYearOnly: existing.acquisitionYearOnly ?? null, changed: false };
  throw new BadRequestException("L’année d’acquisition est requise.");
}

export function acquisitionConfirmedBy(asset: Acquisition & { inServiceAt: Date }, cutoff: Date) {
  if (!asset.acquisitionYearOnly) return asset.acquiredAt <= cutoff;
  // Do not invent a purchase month in the periodic totals.
  return asset.acquiredAt.getUTCFullYear() < cutoff.getUTCFullYear()
    || (asset.acquiredAt.getUTCFullYear() === cutoff.getUTCFullYear() &&
      (asset.inServiceAt <= cutoff || (cutoff.getUTCMonth() === 11 && cutoff.getUTCDate() === 31)));
}
