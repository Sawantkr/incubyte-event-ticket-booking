import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { authenticate, AuthenticatedRequest, requireAdmin } from '../middleware/auth';
import { HttpError } from '../utils/http-error';
import { canBookEvent, calculateBookingTotal } from '../domain/event-rules';

const router = Router();
const searchSchema = z.object({
  name: z.string().optional(),
  venue: z.string().optional(),
  category: z.string().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  minPrice: z.coerce.number().finite().min(0).optional(),
  maxPrice: z.coerce.number().finite().min(0).optional(),
}).refine((filters) => !filters.from || !filters.to || filters.from <= filters.to, { message: 'The start of the date range must be before its end' })
  .refine((filters) => filters.minPrice === undefined || filters.maxPrice === undefined || filters.minPrice <= filters.maxPrice, { message: 'Minimum price cannot exceed maximum price' });
const eventSchema = z.object({
  eventCode: z.string().trim().min(2).max(30).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  venue: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(60),
  startsAt: z.coerce.date(),
  ticketPrice: z.coerce.number().finite().min(0),
  seatsAvailable: z.number().int().min(0),
});

router.get('/search', async (req, res, next) => {
  try {
    const { name, venue, category, from, to, minPrice, maxPrice } = searchSchema.parse(req.query);
    const startsAt: Prisma.DateTimeFilter = {};
    if (from) startsAt.gte = from;
    if (to) startsAt.lte = to;
    const price: Prisma.DecimalFilter = {};
    if (minPrice !== undefined) price.gte = new Prisma.Decimal(minPrice);
    if (maxPrice !== undefined) price.lte = new Prisma.Decimal(maxPrice);

    const events = await prisma.event.findMany({
      where: {
        startsAt: Object.keys(startsAt).length ? startsAt : { gt: new Date() },
        ...(name ? { name: { contains: name, mode: 'insensitive' } } : {}),
        ...(venue ? { venue: { contains: venue, mode: 'insensitive' } } : {}),
        ...(category ? { category: { equals: category, mode: 'insensitive' } } : {}),
        ...(Object.keys(price).length ? { ticketPrice: price } : {}),
      },
      orderBy: { startsAt: 'asc' },
    });
    return res.json({ events });
  } catch (error) { return next(error); }
});

router.get('/', async (_req, res, next) => {
  try {
    const events = await prisma.event.findMany({ where: { startsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' } });
    return res.json({ events });
  } catch (error) { return next(error); }
});

router.post('/', authenticate, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = eventSchema.parse(req.body);
    if (input.startsAt <= new Date()) throw new HttpError(400, 'Event date must be in the future');
    const event = await prisma.event.create({ data: { ...input, ticketPrice: new Prisma.Decimal(input.ticketPrice) } });
    return res.status(201).json({ event });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') return next(new HttpError(409, 'Event code already exists'));
    return next(error);
  }
});

router.post('/:id/book', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { tickets } = z.object({ tickets: z.number().int().min(1) }).parse(req.body);
    const eventId = z.string().min(1).parse(req.params.id);

    // Validate the request before attempting the transaction.
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new HttpError(404, 'Event not found');

    canBookEvent(event.startsAt);

    if (tickets > event.seatsAvailable) {
      throw new HttpError(400, 'Not enough seats available');
    }

    const booking = await prisma.$transaction(async (tx) => {
      const inventoryUpdate = await tx.event.updateMany({
        where: {
          id: eventId,
          seatsAvailable: { gte: tickets },
          startsAt: { gt: new Date() },
        },
        data: { seatsAvailable: { decrement: tickets } },
      });

      if (inventoryUpdate.count !== 1) {
        throw new HttpError(409, 'Not enough seats available');
      }

      const totalPrice = calculateBookingTotal(Number(event.ticketPrice), tickets);

      return tx.booking.create({
        data: {
          userId: req.user!.id,
          eventId,
          tickets,
          totalPrice: new Prisma.Decimal(totalPrice),
        },
        include: { event: true },
      });
    });

    return res.status(201).json({ booking });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/add-seats', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { seats } = z.object({ seats: z.number().int().min(1) }).parse(req.body);
    const result = await prisma.event.updateMany({ where: { id: req.params.id }, data: { seatsAvailable: { increment: seats } } });
    if (!result.count) throw new HttpError(404, 'Event not found');
    const event = await prisma.event.findUnique({ where: { id: req.params.id } });
    return res.json({ event });
  } catch (error) { return next(error); }
});

router.put('/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const input = eventSchema.partial().refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one event field to update' }).parse(req.body);
    const event = await prisma.$transaction(async (tx) => {
      // Serialize inventory edits with booking transactions on the same event row.
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${req.params.id} FOR UPDATE`;
      const existing = await tx.event.findUnique({ where: { id: req.params.id } });
      if (!existing) throw new HttpError(404, 'Event not found');
      if (input.startsAt && input.startsAt <= new Date()) throw new HttpError(400, 'Event date must be in the future');
      if (input.seatsAvailable !== undefined) {
        const confirmed = await tx.booking.aggregate({
          where: { eventId: req.params.id, status: 'CONFIRMED' },
          _sum: { tickets: true },
        });
        const alreadyReserved = confirmed._sum.tickets ?? 0;
        if (input.seatsAvailable < alreadyReserved) {
          throw new HttpError(409, `Available seats cannot be lower than ${alreadyReserved} confirmed tickets`);
        }
      }
      return tx.event.update({
        where: { id: req.params.id },
        data: { ...input, ...(input.ticketPrice !== undefined ? { ticketPrice: new Prisma.Decimal(input.ticketPrice) } : {}) },
      });
    });
    return res.json({ event });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') return next(new HttpError(409, 'Event code already exists'));
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025') return next(new HttpError(404, 'Event not found'));
    return next(error);
  }
});

router.delete('/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    await prisma.event.delete({ where: { id: req.params.id } });
    return res.status(204).send();
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025') return next(new HttpError(404, 'Event not found'));
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2003') return next(new HttpError(409, 'Events with bookings cannot be deleted'));
    return next(error);
  }
});

export default router;
