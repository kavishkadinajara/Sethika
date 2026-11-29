import type { BookingFailure } from "@/bookings/errors";
import { bookingErrorKey } from "@/bookings/errors";
import { hasMessage, type MessageKey } from "@/i18n/translate";

/** The service codes with their own sentence (ServiceErrors, RequestServiceResult, AppointmentResult), as on the web. */
const SERVICE_CODES = [
  "service_not_found",
  "service_inactive",
  "institution_not_active",
  "not_on_the_grid",
  "location_not_offered",
  "address_required",
  "too_soon",
  "too_far",
  "phone_required",
  "invalid_details",
  "appointment_not_found",
  "invalid_transition",
  "cancel_window_closed",
  "too_early",
  "already_over",
  "reason_required",
  "reason_too_long",
  "stale",
  "not_assigned",
  "leader_unavailable",
  "not_a_leader",
] as const;

/** The message that explains a refused service call; anything else is said as a booking failure is (session, network). */
export function serviceErrorKey(failure: BookingFailure): MessageKey {
  if (failure.code && (SERVICE_CODES as readonly string[]).includes(failure.code)) {
    const key = `Services.errors.${failure.code}`;
    if (hasMessage(key)) return key;
  }
  return bookingErrorKey(failure);
}
