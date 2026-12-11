import { Router } from 'express';
import { prisma } from '../config/database';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import { HttpError } from '../utils/http-error';
import { canCancelBooking } from '../domain/event-rules';
import { z } from 'zod';

const router = Router();
router.use(authenticate);

router.get('/bookings/me', async (req: AuthenticatedRequest, res, next) => {
  try {
    const bookings = await prisma.booking.findMany({
      where: { userId: req.user!.id },
      include: { event: true },
      orderBy: { bookedAt: 'desc' },
    });
    return res.json({ bookings });
  } catch (error) { return next(error); }
});

router.post('/bookings/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const bookingId = z.string().min(1).parse(req.params.id);
    const booking = await prisma.$transaction(async (tx) => {
      const current = await tx.booking.findUnique({ where: { id: bookingId }, include: { event: true } });
      if (!current) throw new HttpError(404, 'Booking not found');
      if (current.userId !== req.user!.id) throw new HttpError(403, 'You can only cancel your own bookings');
      canCancelBooking(current.event.startsAt, new Date(), current.status);
      const updated = await tx.booking.updateMany({
        where: { id: current.id, userId: req.user!.id, status: 'CONFIRMED' },
        data: { status: 'CANCELLED' },
      });
      if (updated.count !== 1) throw new HttpError(409, 'Booking is already cancelled');
      await tx.event.update({ where: { id: current.eventId }, data: { seatsAvailable: { increment: current.tickets } } });
      return tx.booking.findUnique({ where: { id: current.id }, include: { event: true } });
    });
    return res.json({ booking });
  } catch (error) { return next(error); }
});

export default router;
