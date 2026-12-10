import {
  validateTicketCount,
  canBookEvent,
  calculateBookingTotal,
  canCancelBooking,
} from '../src/domain/event-rules';

describe('event booking business rules', () => {
  describe('validateTicketCount', () => {
    it.each([0, -1, 1.5, NaN, Infinity])('rejects invalid ticket count %s', (tickets) => {
      expect(() => validateTicketCount(tickets, 10)).toThrow('Ticket count must be a positive whole number');
    });

    it('rejects a ticket count greater than available seats', () => {
      expect(() => validateTicketCount(4, 3)).toThrow('Not enough seats available');
    });

    it('accepts a valid ticket count', () => {
      expect(validateTicketCount(3, 10)).toBe(true);
    });
  });

  describe('canBookEvent', () => {
    it('rejects an event that has already started', () => {
      expect(() => canBookEvent(new Date('2025-01-01T10:00:00.000Z'), new Date('2025-01-01T10:00:01.000Z')))
        .toThrow('Past events cannot be booked');
    });

    it('allows an event that has not started', () => {
      expect(canBookEvent(new Date('2027-01-01T10:00:00.000Z'), new Date('2026-12-10T10:00:00.000Z'))).toBe(true);
    });
  });

  describe('calculateBookingTotal', () => {
    it('uses the ticket price at booking time', () => {
      expect(calculateBookingTotal(249.5, 2)).toBe(499);
    });
  });

  describe('canCancelBooking', () => {
    it('rejects cancellation after the event starts', () => {
      expect(() => canCancelBooking(new Date('2025-01-01T10:00:00.000Z'), new Date('2025-01-01T10:00:01.000Z'), 'CONFIRMED'))
        .toThrow('Bookings can only be cancelled before the event starts');
    });

    it('rejects cancelling an already cancelled booking', () => {
      expect(() => canCancelBooking(new Date('2027-01-01T10:00:00.000Z'), new Date('2026-12-10T10:00:00.000Z'), 'CANCELLED'))
        .toThrow('Booking is already cancelled');
    });

    it('allows cancellation before the event starts', () => {
      expect(canCancelBooking(new Date('2027-01-01T10:00:00.000Z'), new Date('2026-12-10T10:00:00.000Z'), 'CONFIRMED')).toBe(true);
    });
  });
});

describe('event rule edge cases', () => {
  it('rejects a booking at the exact event start time', () => {
    const startsAt = new Date('2027-01-01T10:00:00.000Z');
    expect(() => canBookEvent(startsAt, startsAt)).toThrow('Past events cannot be booked');
  });

  it('rejects a negative ticket price', () => {
    expect(() => calculateBookingTotal(-1, 2)).toThrow('Ticket price must be a non-negative number');
  });

  it('rejects a non-finite ticket price', () => {
    expect(() => calculateBookingTotal(Number.NaN, 2)).toThrow('Ticket price must be a non-negative number');
  });

  it('rejects cancellation at the exact event start time', () => {
    const startsAt = new Date('2027-01-01T10:00:00.000Z');
    expect(() => canCancelBooking(startsAt, startsAt, 'CONFIRMED')).toThrow('Bookings can only be cancelled before the event starts');
  });
});
