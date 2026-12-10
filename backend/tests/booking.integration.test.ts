import 'dotenv/config';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { BookingStatus, Prisma, PrismaClient, UserRole } from '@prisma/client';
import { app } from '../src/app';

const prisma = new PrismaClient();
const secret = process.env.JWT_SECRET ?? 'integration-test-secret';
let attendeeId: string;
let adminToken: string;
let attendeeToken: string;
let secondAttendeeToken: string;

function tokenFor(id: string, role: UserRole) {
  return jwt.sign({ role }, secret, { subject: id, expiresIn: '1h' });
}

async function createEvent(overrides: Partial<{
  eventCode: string;
  startsAt: Date;
  seatsAvailable: number;
  ticketPrice: number;
}> = {}) {
  return prisma.event.create({
    data: {
      eventCode: overrides.eventCode ?? `EVT-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
      name: 'Integration Test Concert',
      venue: 'Test Arena',
      category: 'Music',
      startsAt: overrides.startsAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000),
      ticketPrice: new Prisma.Decimal(overrides.ticketPrice ?? 125),
      seatsAvailable: overrides.seatsAvailable ?? 5,
    },
  });
}

const integrationDescribe = process.env.DATABASE_URL_TEST ? describe : describe.skip;
integrationDescribe('event and booking API integration', () => {
beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for integration tests');
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required for integration tests');
  await prisma.$connect();
});

beforeEach(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();

  const admin = await prisma.user.create({ data: { name: 'Admin', email: 'admin.integration@example.com', passwordHash: 'not-used', role: UserRole.ADMIN } });
  const attendee = await prisma.user.create({ data: { name: 'Attendee One', email: 'attendee.integration@example.com', passwordHash: 'not-used' } });
  const secondAttendee = await prisma.user.create({ data: { name: 'Attendee Two', email: 'attendee2.integration@example.com', passwordHash: 'not-used' } });
  attendeeId = attendee.id;
  adminToken = tokenFor(admin.id, UserRole.ADMIN);
  attendeeToken = tokenFor(attendee.id, UserRole.USER);
  secondAttendeeToken = tokenFor(secondAttendee.id, UserRole.USER);
});

afterAll(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});


  it('prevents a normal attendee from creating an event', async () => {
    const response = await request(app).post('/api/events').set('Authorization', `Bearer ${attendeeToken}`).send({});
    expect(response.status).toBe(403);
  });

  it('rejects duplicate event codes', async () => {
    await createEvent({ eventCode: 'UNIQUE-001' });
    const response = await request(app).post('/api/events').set('Authorization', `Bearer ${adminToken}`).send({
      eventCode: 'unique-001', name: 'Another Event', venue: 'Another Venue', category: 'Music',
      startsAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(), ticketPrice: 100, seatsAvailable: 10,
    });
    expect(response.status).toBe(409);
    expect(response.body.message).toMatch(/event code already exists/i);
  });

  it.each([0, -1, 1.5, 6])('rejects invalid ticket quantity %s without changing inventory', async (tickets) => {
    const event = await createEvent({ seatsAvailable: 5 });
    const response = await request(app).post(`/api/events/${event.id}/book`).set('Authorization', `Bearer ${attendeeToken}`).send({ tickets });
    expect(response.status).toBe(400);
    const unchanged = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(unchanged.seatsAvailable).toBe(5);
    expect(await prisma.booking.count({ where: { eventId: event.id } })).toBe(0);
  });

  it('books tickets, decrements seats, and stores the booking-time price', async () => {
    const event = await createEvent({ seatsAvailable: 5, ticketPrice: 125 });
    const response = await request(app).post(`/api/events/${event.id}/book`).set('Authorization', `Bearer ${attendeeToken}`).send({ tickets: 2 });
    expect(response.status).toBe(201);
    expect(response.body.booking.tickets).toBe(2);
    expect(Number(response.body.booking.totalPrice)).toBe(250);
    expect(response.body.booking.status).toBe(BookingStatus.CONFIRMED);
    const updated = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(updated.seatsAvailable).toBe(3);
  });

  it('prevents concurrent bookings from overselling the remaining seats', async () => {
    const event = await createEvent({ seatsAvailable: 3 });
    const responses = await Promise.all([
      request(app).post(`/api/events/${event.id}/book`).set('Authorization', `Bearer ${attendeeToken}`).send({ tickets: 2 }),
      request(app).post(`/api/events/${event.id}/book`).set('Authorization', `Bearer ${secondAttendeeToken}`).send({ tickets: 2 }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const updated = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(updated.seatsAvailable).toBe(1);
    expect(await prisma.booking.count({ where: { eventId: event.id } })).toBe(1);
  });

  it('does not allow booking an event that has already started', async () => {
    const event = await createEvent({ startsAt: new Date(Date.now() - 60_000), seatsAvailable: 5 });
    const response = await request(app).post(`/api/events/${event.id}/book`).set('Authorization', `Bearer ${attendeeToken}`).send({ tickets: 1 });
    expect(response.status).toBe(400);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(5);
  });

  it('allows only the booking owner to cancel', async () => {
    const event = await createEvent({ seatsAvailable: 5 });
    const booking = await prisma.booking.create({ data: { userId: attendeeId, eventId: event.id, tickets: 2, totalPrice: new Prisma.Decimal(250) } });
    const response = await request(app).post(`/api/bookings/${booking.id}/cancel`).set('Authorization', `Bearer ${secondAttendeeToken}`);
    expect(response.status).toBe(403);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(5);
  });

  it('cancels a confirmed booking once and returns its seats', async () => {
    const event = await createEvent({ seatsAvailable: 3 });
    const booking = await prisma.booking.create({ data: { userId: attendeeId, eventId: event.id, tickets: 2, totalPrice: new Prisma.Decimal(250) } });
    await prisma.event.update({ where: { id: event.id }, data: { seatsAvailable: 1 } });

    const first = await request(app).post(`/api/bookings/${booking.id}/cancel`).set('Authorization', `Bearer ${attendeeToken}`);
    expect(first.status).toBe(200);
    expect(first.body.booking.status).toBe(BookingStatus.CANCELLED);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(3);

    const second = await request(app).post(`/api/bookings/${booking.id}/cancel`).set('Authorization', `Bearer ${attendeeToken}`);
    expect(second.status).toBe(400);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(3);
  });

  it('does not allow cancellation after the event starts', async () => {
    const event = await createEvent({ startsAt: new Date(Date.now() - 60_000), seatsAvailable: 3 });
    const booking = await prisma.booking.create({ data: { userId: attendeeId, eventId: event.id, tickets: 1, totalPrice: new Prisma.Decimal(125) } });
    const response = await request(app).post(`/api/bookings/${booking.id}/cancel`).set('Authorization', `Bearer ${attendeeToken}`);
    expect(response.status).toBe(400);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(3);
  });

  it('filters upcoming events by category and price range', async () => {
    await createEvent({ eventCode: 'MUSIC-PRICE', ticketPrice: 500 });
    await createEvent({ eventCode: 'MUSIC-OUTSIDE', ticketPrice: 2500 });
    await createEvent({ eventCode: 'SPORTS-PRICE', ticketPrice: 500 }).then((event) => prisma.event.update({ where: { id: event.id }, data: { category: 'Sports' } }));
    const response = await request(app).get('/api/events/search?category=Music&minPrice=300&maxPrice=1000');
    expect(response.status).toBe(200);
    expect(response.body.events).toHaveLength(1);
    expect(response.body.events[0].eventCode).toBe('MUSIC-PRICE');
  });
});
