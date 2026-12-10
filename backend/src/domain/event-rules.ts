export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export class BusinessRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BusinessRuleError';
  }
}

/** Validates the requested ticket quantity without mutating event inventory. */
export function validateTicketCount(tickets: number, seatsAvailable: number): true {
  if (!Number.isInteger(tickets) || tickets < 1) {
    throw new BusinessRuleError('Ticket count must be a positive whole number');
  }

  if (!Number.isInteger(seatsAvailable) || seatsAvailable < 0 || tickets > seatsAvailable) {
    throw new BusinessRuleError('Not enough seats available');
  }

  return true;
}

/** An event can only be booked strictly before its start time. */
export function canBookEvent(eventStartsAt: Date, now: Date = new Date()): true {
  if (eventStartsAt.getTime() <= now.getTime()) {
    throw new BusinessRuleError('Past events cannot be booked');
  }

  return true;
}

/** Snapshot the current ticket price into the booking total. */
export function calculateBookingTotal(ticketPrice: number, tickets: number): number {
  if (!Number.isFinite(ticketPrice) || ticketPrice < 0) {
    throw new BusinessRuleError('Ticket price must be a non-negative number');
  }
  validateTicketCount(tickets, Number.MAX_SAFE_INTEGER);
  return Number((ticketPrice * tickets).toFixed(2));
}

/** A confirmed booking may be cancelled only before its event starts. */
export function canCancelBooking(
  eventStartsAt: Date,
  now: Date,
  status: BookingStatus | string,
): true {
  if (status !== 'CONFIRMED') {
    throw new BusinessRuleError('Booking is already cancelled');
  }

  if (eventStartsAt.getTime() <= now.getTime()) {
    throw new BusinessRuleError('Bookings can only be cancelled before the event starts');
  }

  return true;
}
