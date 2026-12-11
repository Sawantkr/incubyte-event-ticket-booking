import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, Check, Clapperboard, Clock3, Compass, LoaderCircle, LogOut, MapPin, Plus, Search, Ticket, UserRound, X } from 'lucide-react';

type User = { id: string; name: string; email: string; role: 'USER' | 'ADMIN' };
type EventItem = { id: string; eventCode: string; name: string; venue: string; category: string; startsAt: string; ticketPrice: string | number; seatsAvailable: number };
type Booking = { id: string; tickets: number; totalPrice: string | number; status: 'CONFIRMED' | 'CANCELLED'; bookedAt: string; event: EventItem };
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';

async function request<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message ?? 'Something went wrong. Please try again.');
  return payload as T;
}

const money = (amount: string | number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(amount));
const dateLabel = (value: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
const timeLabel = (value: string) => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));

const categories = ['All events', 'Music', 'Conference', 'Sports', 'Theatre', 'Workshop', 'Comedy'];

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('gather_token') ?? '');
  const [user, setUser] = useState<User | null>(() => {
    try { return JSON.parse(localStorage.getItem('gather_user') ?? 'null') as User | null; } catch { return null; }
  });
  const [events, setEvents] = useState<EventItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [page, setPage] = useState<'discover' | 'bookings' | 'admin'>('discover');
  const [search, setSearch] = useState('');
  const [venueFilter, setVenueFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [category, setCategory] = useState('All events');
  const [authOpen, setAuthOpen] = useState(!token);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [bookingEvent, setBookingEvent] = useState<EventItem | null>(null);
  const [ticketCount, setTicketCount] = useState(1);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);

  const loadEvents = useCallback(async () => {
    const query = new URLSearchParams();
    if (search.trim()) query.set('name', search.trim());
    if (venueFilter.trim()) query.set('venue', venueFilter.trim());
    if (category !== 'All events') query.set('category', category);
    if (fromDate) query.set('from', new Date(`${fromDate}T00:00:00`).toISOString());
    if (toDate) query.set('to', new Date(`${toDate}T23:59:59.999`).toISOString());
    if (minPrice) query.set('minPrice', minPrice);
    if (maxPrice) query.set('maxPrice', maxPrice);
    const queryString = query.toString();
    const suffix = queryString ? `/search?${queryString}` : '';
    const data = await request<{ events: EventItem[] }>(`/events${suffix}`, token || undefined);
    setEvents(data.events);
  }, [search, venueFilter, category, fromDate, toDate, minPrice, maxPrice, token]);

  const loadBookings = useCallback(async () => {
    if (!token) return;
    const data = await request<{ bookings: Booking[] }>('/bookings/me', token);
    setBookings(data.bookings);
  }, [token]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadEvents().catch((e: Error) => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadEvents]);

  useEffect(() => {
    if (token) loadBookings().catch((e: Error) => setError(e.message));
  }, [token, loadBookings]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const visibleEvents = useMemo(() => events.filter((event) => new Date(event.startsAt).getTime() > Date.now()), [events]);

  function saveSession(data: { user: User; token: string }) {
    localStorage.setItem('gather_token', data.token);
    localStorage.setItem('gather_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    setAuthOpen(false);
    setNotice(`Welcome, ${data.user.name.split(' ')[0]}!`);
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setLoading(true);
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form.entries());
    try {
      const data = await request<{ user: User; token: string }>(`/auth/${authMode}`, undefined, { method: 'POST', body: JSON.stringify(body) });
      saveSession(data);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }

  function logout() {
    localStorage.removeItem('gather_token'); localStorage.removeItem('gather_user');
    setToken(''); setUser(null); setBookings([]); setPage('discover'); setAuthOpen(true); setNotice('You have been signed out.');
  }

  async function bookTickets(event: EventItem) {
    if (!token) { setAuthOpen(true); return; }
    setLoading(true); setError('');
    try {
      await request(`/events/${event.id}/book`, token, { method: 'POST', body: JSON.stringify({ tickets: ticketCount }) });
      setBookingEvent(null); setTicketCount(1); setNotice('Your tickets are confirmed.');
      await Promise.all([loadEvents(), loadBookings()]);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }

  async function cancelBooking(booking: Booking) {
    setLoading(true); setError('');
    try {
      await request(`/bookings/${booking.id}/cancel`, token, { method: 'POST' });
      setNotice('Booking cancelled. Your seats have been released.');
      await Promise.all([loadBookings(), loadEvents()]);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }

   async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const formElement = event.currentTarget;

    setError('');
    setLoading(true);

    const form = new FormData(formElement);
    const body = Object.fromEntries(form.entries());

    body.ticketPrice = Number(body.ticketPrice) as unknown as FormDataEntryValue;
    body.seatsAvailable = Number(body.seatsAvailable) as unknown as FormDataEntryValue;

    try {
      await request('/events', token, {
        method: 'POST',
        body: JSON.stringify({
          ...body,
          ticketPrice: Number(body.ticketPrice),
          seatsAvailable: Number(body.seatsAvailable),
          startsAt: new Date(String(body.startsAt)).toISOString(),
        }),
      });

      formElement.reset();
      setNotice('Event published successfully.');
      await loadEvents();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function updateEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editingEvent) return;
    const form = new FormData(event.currentTarget); const body = Object.fromEntries(form.entries());
    setLoading(true); setError('');
    try {
      await request(`/events/${editingEvent.id}`, token, { method: 'PUT', body: JSON.stringify({ ...body, ticketPrice: Number(body.ticketPrice), seatsAvailable: Number(body.seatsAvailable), startsAt: new Date(String(body.startsAt)).toISOString() }) });
      setEditingEvent(null); setNotice('Event details updated.'); await loadEvents();
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }

  async function addSeats(event: EventItem) {
    const raw = window.prompt(`How many seats should be added to ${event.name}?`);
    if (raw === null) return;
    const seats = Number(raw);
    if (!Number.isInteger(seats) || seats < 1) { setError('Enter a whole number greater than zero.'); return; }
    try { await request(`/events/${event.id}/add-seats`, token, { method: 'POST', body: JSON.stringify({ seats }) }); setNotice(`${seats} seats added.`); await loadEvents(); }
    catch (e) { setError((e as Error).message); }
  }

  async function deleteEvent(event: EventItem) {
    if (!window.confirm(`Delete “${event.name}”? Events with bookings cannot be deleted.`)) return;
    try { await request(`/events/${event.id}`, token, { method: 'DELETE' }); setNotice('Event deleted.'); await loadEvents(); }
    catch (e) { setError((e as Error).message); }
  }

  const isAdmin = user?.role === 'ADMIN';

  return (
    <div className="min-h-screen text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 lg:px-8">
          <button className="flex items-center gap-2.5" onClick={() => setPage('discover')} aria-label="Gather home">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-lime text-ink"><Ticket size={19} strokeWidth={2.5} /></span>
            <span className="text-xl font-black tracking-tight">gather<span className="text-lime">.</span></span>
          </button>
          <nav className="hidden items-center gap-7 text-sm font-medium text-white/60 md:flex">
            <button onClick={() => setPage('discover')} className={page === 'discover' ? 'text-white' : 'hover:text-white'}>Discover</button>
            <button onClick={() => { if (!token) setAuthOpen(true); else setPage('bookings'); }} className={page === 'bookings' ? 'text-white' : 'hover:text-white'}>My bookings</button>
            {isAdmin && <button onClick={() => setPage('admin')} className={page === 'admin' ? 'text-lime' : 'hover:text-lime'}>Manage events</button>}
          </nav>
          <div className="flex items-center gap-3">
            {user ? <>
              <span className="hidden text-sm text-white/60 sm:block">Hi, <b className="text-white">{user.name.split(' ')[0]}</b></span>
              <button onClick={logout} className="flex items-center gap-2 rounded-full border border-white/15 px-3 py-2 text-xs font-semibold text-white/70 transition hover:border-white/40 hover:text-white"><LogOut size={14} /> Sign out</button>
            </> : <button onClick={() => { setAuthMode('login'); setAuthOpen(true); }} className="rounded-full bg-lime px-5 py-2.5 text-sm font-bold text-ink transition hover:bg-white">Sign in <ArrowRight className="ml-1 inline" size={15} /></button>}
          </div>
        </div>
        <nav className="flex items-center justify-center gap-7 border-t border-white/10 px-4 py-3 text-xs font-semibold text-white/55 md:hidden">
          <button onClick={() => setPage('discover')} className={page === 'discover' ? 'text-lime' : 'hover:text-white'}>Discover</button>
          <button onClick={() => { if (!token) setAuthOpen(true); else setPage('bookings'); }} className={page === 'bookings' ? 'text-lime' : 'hover:text-white'}>My bookings</button>
          {isAdmin && <button onClick={() => setPage('admin')} className={page === 'admin' ? 'text-lime' : 'hover:text-white'}>Manage events</button>}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-5 pb-20 pt-8 lg:px-8">
        {page === 'discover' && <>
          <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-panel px-7 py-12 md:px-12 md:py-16">
            <div className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full bg-lime/10 blur-3xl" />
            <div className="relative max-w-2xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-lime/30 bg-lime/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[.16em] text-lime"><span className="h-1.5 w-1.5 rounded-full bg-lime" /> Find your next moment</div>
              <h1 className="text-4xl font-black leading-[1.08] tracking-tight md:text-6xl">Good things<br />happen <span className="text-lime">together.</span></h1>
              <p className="mt-5 max-w-lg text-base leading-7 text-white/55 md:text-lg">From live music to big ideas. Find the experiences worth leaving home for.</p>
              <div className="mt-8 flex max-w-xl items-center gap-3 rounded-2xl border border-white/10 bg-ink/80 p-2 pl-4 shadow-2xl">
                <Search className="shrink-0 text-white/40" size={19} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events, artists, venues..." className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-white/30" />
                <button onClick={() => loadEvents().catch((e: Error) => setError(e.message))} className="rounded-xl bg-lime px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-white">Explore</button>
              </div>
            </div>
            <div className="pointer-events-none absolute bottom-0 right-10 hidden h-64 w-64 items-center justify-center rounded-full border border-white/10 md:flex"><div className="h-48 w-48 rounded-full border border-lime/20" /><div className="absolute h-28 w-28 rounded-full bg-lime/10 blur-xl" /><Ticket className="absolute text-lime/60" size={56} /></div>
          </section>

          <section className="mt-10">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div><p className="text-xs font-bold uppercase tracking-[.2em] text-lime">The good stuff</p><h2 className="mt-2 text-2xl font-extrabold tracking-tight md:text-3xl">Explore events</h2></div>
              <span className="text-sm text-white/40">{visibleEvents.length} upcoming {visibleEvents.length === 1 ? 'event' : 'events'}</span>
            </div>
            <div className="mb-4 flex gap-2 overflow-x-auto pb-2">
              {categories.map((item) => <button key={item} onClick={() => setCategory(item)} className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition ${category === item ? 'bg-lime text-ink' : 'border border-white/10 bg-white/[.03] text-white/55 hover:border-white/30 hover:text-white'}`}>{item}</button>)}
            </div>
            <div className="mb-6 grid gap-3 rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:grid-cols-2 lg:grid-cols-5">
              <label className="text-[11px] font-semibold text-white/45">Venue<input value={venueFilter} onChange={(e) => setVenueFilter(e.target.value)} placeholder="Search venue" className="field mt-1.5 py-2.5" /></label>
              <label className="text-[11px] font-semibold text-white/45">From date<input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="field mt-1.5 py-2.5" /></label>
              <label className="text-[11px] font-semibold text-white/45">To date<input type="date" min={fromDate || undefined} value={toDate} onChange={(e) => setToDate(e.target.value)} className="field mt-1.5 py-2.5" /></label>
              <label className="text-[11px] font-semibold text-white/45">Min price (₹)<input type="number" min="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="Any" className="field mt-1.5 py-2.5" /></label>
              <label className="text-[11px] font-semibold text-white/45">Max price (₹)<input type="number" min={minPrice || '0'} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Any" className="field mt-1.5 py-2.5" /></label>
            </div>
            {error && <Alert message={error} onClose={() => setError('')} />}
            {loading && <div className="flex items-center gap-2 py-10 text-sm text-white/50"><LoaderCircle className="animate-spin" size={18} /> Loading events...</div>}
            {!loading && visibleEvents.length === 0 && <EmptyState title="No events found just yet" text="Try another search or category. New experiences are added regularly." />}
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {visibleEvents.map((event, index) => <EventCard key={event.id} event={event} index={index} isAdmin={!!isAdmin} onBook={() => { if (!token) { setAuthOpen(true); return; } setBookingEvent(event); }} onEdit={() => setEditingEvent(event)} onDelete={() => deleteEvent(event)} onAddSeats={() => addSeats(event)} />)}
            </div>
          </section>
        </>}

        {page === 'bookings' && <section className="pt-8">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-lime">Your plans</p><h1 className="mt-2 text-3xl font-black">My bookings</h1><p className="mt-2 text-white/50">All your tickets, in one place.</p>
          {error && <div className="mt-5"><Alert message={error} onClose={() => setError('')} /></div>}
          <div className="mt-8 space-y-4">{bookings.map((booking) => <div key={booking.id} className="flex flex-col justify-between gap-5 rounded-2xl border border-white/10 bg-panel p-5 md:flex-row md:items-center">
            <div className="flex items-start gap-4"><div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-lime/10 text-lime"><Ticket size={22} /></div><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{booking.event.name}</h3><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${booking.status === 'CONFIRMED' ? 'bg-lime/10 text-lime' : 'bg-white/10 text-white/40'}`}>{booking.status.toLowerCase()}</span></div><p className="mt-1 text-sm text-white/45">{dateLabel(booking.event.startsAt)} · {timeLabel(booking.event.startsAt)} · {booking.event.venue}</p><p className="mt-2 text-xs text-white/40">{booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'} · Booked {dateLabel(booking.bookedAt)}</p></div></div>
            <div className="flex items-center justify-between gap-5 md:justify-end"><div className="text-right"><p className="text-lg font-extrabold">{money(booking.totalPrice)}</p><p className="text-xs text-white/40">Total paid</p></div>{booking.status === 'CONFIRMED' && new Date(booking.event.startsAt) > new Date() && <button onClick={() => cancelBooking(booking)} disabled={loading} className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold text-white/70 transition hover:border-red-400/60 hover:text-red-300">Cancel</button>}</div>
          </div>)}{bookings.length === 0 && <EmptyState title="No bookings yet" text="Your next great experience is waiting to be discovered." />}</div>
        </section>}

        {page === 'admin' && isAdmin && <section className="pt-8">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-lime">Control room</p><h1 className="mt-2 text-3xl font-black">Manage events</h1><p className="mt-2 text-white/50">Create events and keep your listings up to date.</p>
          {error && <div className="mt-5"><Alert message={error} onClose={() => setError('')} /></div>}
          <form onSubmit={createEvent} className="mt-8 grid gap-4 rounded-2xl border border-white/10 bg-panel p-6 md:grid-cols-2 xl:grid-cols-3">
            <div className="md:col-span-2 xl:col-span-3"><h2 className="flex items-center gap-2 font-bold"><Plus size={18} className="text-lime" /> Publish a new event</h2></div>
            <Field name="eventCode" label="Event code" placeholder="MUSIC-2027-01" required /><Field name="name" label="Event name" placeholder="The Summer Sessions" required /><Field name="venue" label="Venue" placeholder="Phoenix Arena, Mumbai" required />
            <label className="block text-xs font-semibold text-white/55">Category<select name="category" required className="field mt-2"><option value="Music">Music</option><option value="Conference">Conference</option><option value="Sports">Sports</option><option value="Theatre">Theatre</option><option value="Workshop">Workshop</option><option value="Comedy">Comedy</option></select></label>
            <Field name="startsAt" label="Date and time" type="datetime-local" required /><Field name="ticketPrice" label="Ticket price (₹)" type="number" min="0" step="0.01" placeholder="999" required /><Field name="seatsAvailable" label="Available seats" type="number" min="0" placeholder="250" required />
            <div className="flex items-end"><button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime px-5 py-3 text-sm font-extrabold text-ink transition hover:bg-white disabled:opacity-50">Publish event <ArrowRight size={16} /></button></div>
          </form>
          <div className="mt-8"><h2 className="mb-4 font-bold">Live listings</h2><div className="space-y-3">{events.map((event) => <div key={event.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-panel p-4"><div><p className="font-bold">{event.name}</p><p className="mt-1 text-xs text-white/40">{event.eventCode} · {event.seatsAvailable} seats · {dateLabel(event.startsAt)}</p></div><div className="flex gap-2"><button onClick={() => addSeats(event)} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold hover:border-lime hover:text-lime">Add seats</button><button onClick={() => setEditingEvent(event)} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold hover:border-white/40">Edit</button><button onClick={() => deleteEvent(event)} className="rounded-lg border border-red-400/20 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-400/10">Delete</button></div></div>)}</div></div>
        </section>}
      </main>

      <footer className="border-t border-white/10"><div className="mx-auto flex max-w-7xl flex-col justify-between gap-3 px-5 py-7 text-xs text-white/35 sm:flex-row lg:px-8"><span>© {new Date().getFullYear()} Gather. Make memories, not plans.</span><span>Thoughtfully made for the moments that matter.</span></div></footer>

      {authOpen && <Modal onClose={() => { setAuthOpen(false); }}><div className="mb-6"><div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-lime text-ink"><UserRound size={21} /></div><h2 className="text-2xl font-black">{authMode === 'login' ? 'Welcome back.' : 'Join the good times.'}</h2><p className="mt-1 text-sm text-white/45">{authMode === 'login' ? 'Sign in to book your next experience.' : 'Create an account and find your next moment.'}</p></div>
        <form onSubmit={submitAuth} className="space-y-4">{authMode === 'register' && <Field name="name" label="Full name" placeholder="Your name" required />}<Field name="email" label="Email address" type="email" placeholder="you@example.com" required /><Field name="password" label="Password" type="password" placeholder="At least 8 characters" minLength={8} required />{error && <Alert message={error} onClose={() => setError('')} />}<button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime py-3 text-sm font-extrabold text-ink hover:bg-white">{loading ? <LoaderCircle className="animate-spin" size={17} /> : authMode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={16} /></button></form>
        <p className="mt-5 text-center text-sm text-white/45">{authMode === 'login' ? 'New to Gather?' : 'Already have an account?'} <button onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setError(''); }} className="font-bold text-lime hover:text-white">{authMode === 'login' ? 'Create account' : 'Sign in'}</button></p>
      </Modal>}

      {bookingEvent && <Modal onClose={() => setBookingEvent(null)}><div className="mb-6"><span className="text-xs font-bold uppercase tracking-[.18em] text-lime">Reserve your spot</span><h2 className="mt-2 text-2xl font-black">{bookingEvent.name}</h2><p className="mt-2 text-sm text-white/45">{dateLabel(bookingEvent.startsAt)} · {bookingEvent.venue}</p></div><label className="block text-sm font-semibold text-white/65">Number of tickets<input type="number" min="1" max={bookingEvent.seatsAvailable} value={ticketCount} onChange={(e) => setTicketCount(Math.max(1, Number(e.target.value)))} className="field mt-2" /></label><div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4"><span className="text-sm text-white/45">Total</span><strong className="text-2xl">{money(Number(bookingEvent.ticketPrice) * ticketCount)}</strong></div>{error && <div className="mt-4"><Alert message={error} onClose={() => setError('')} /></div>}<button onClick={() => bookTickets(bookingEvent)} disabled={loading || ticketCount > bookingEvent.seatsAvailable} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-lime py-3 font-extrabold text-ink hover:bg-white">Confirm booking <ArrowRight size={16} /></button><p className="mt-3 text-center text-xs text-white/35">{bookingEvent.seatsAvailable} seats remaining</p></Modal>}

      {editingEvent && <Modal onClose={() => setEditingEvent(null)}><h2 className="mb-5 text-2xl font-black">Edit event</h2><form onSubmit={updateEvent} className="space-y-3"><Field name="eventCode" label="Event code" defaultValue={editingEvent.eventCode} required /><Field name="name" label="Event name" defaultValue={editingEvent.name} required /><Field name="venue" label="Venue" defaultValue={editingEvent.venue} required /><Field name="category" label="Category" defaultValue={editingEvent.category} required /><Field name="startsAt" label="Date and time" type="datetime-local" defaultValue={new Date(new Date(editingEvent.startsAt).getTime() - new Date(editingEvent.startsAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16)} required /><Field name="ticketPrice" label="Ticket price" type="number" min="0" step="0.01" defaultValue={String(editingEvent.ticketPrice)} required /><Field name="seatsAvailable" label="Available seats" type="number" min="0" defaultValue={String(editingEvent.seatsAvailable)} required /><button disabled={loading} className="mt-2 w-full rounded-xl bg-lime py-3 font-bold text-ink hover:bg-white">Save changes</button></form></Modal>}

      {notice && <div className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-lime/20 bg-panel px-4 py-3 text-sm shadow-2xl"><span className="grid h-7 w-7 place-items-center rounded-full bg-lime text-ink"><Check size={15} /></span>{notice}<button onClick={() => setNotice('')} className="ml-2 text-white/40 hover:text-white"><X size={15} /></button></div>}
    </div>
  );
}

function EventCard({ event, index, isAdmin, onBook, onEdit, onDelete, onAddSeats }: { event: EventItem; index: number; isAdmin: boolean; onBook: () => void; onEdit: () => void; onDelete: () => void; onAddSeats: () => void }) {
  const accents = ['from-emerald-400/20 to-cyan-500/10', 'from-fuchsia-400/20 to-orange-400/10', 'from-amber-300/20 to-lime-400/10'];
  const icons = [<Clapperboard size={34} />, <Compass size={34} />, <Ticket size={34} />];
  const started = new Date(event.startsAt).getTime() <= Date.now();
  const soldOut = event.seatsAvailable <= 0;
  return <article className="group overflow-hidden rounded-2xl border border-white/10 bg-panel transition duration-300 hover:-translate-y-1 hover:border-white/20 hover:shadow-2xl">
    <div className={`relative flex h-44 items-center justify-center overflow-hidden bg-gradient-to-br ${accents[index % accents.length]}`}><div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '18px 18px' }} /><div className="absolute -right-8 -top-10 h-40 w-40 rounded-full border border-white/10" /><div className="absolute -right-2 -top-4 h-28 w-28 rounded-full border border-white/10" /><div className="relative grid h-20 w-20 place-items-center rounded-3xl border border-white/15 bg-ink/30 text-white/80 shadow-xl backdrop-blur">{icons[index % icons.length]}</div><span className="absolute left-4 top-4 rounded-full border border-white/15 bg-ink/40 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-white/75 backdrop-blur">{event.category}</span><span className="absolute bottom-4 right-4 text-xs font-semibold text-white/50">{event.eventCode}</span></div>
    <div className="p-5"><h3 className="line-clamp-1 text-lg font-extrabold tracking-tight">{event.name}</h3><div className="mt-3 space-y-2 text-xs text-white/45"><p className="flex items-center gap-2"><CalendarDays size={14} className="text-lime" /> {dateLabel(event.startsAt)} <span className="text-white/20">·</span> <Clock3 size={13} /> {timeLabel(event.startsAt)}</p><p className="flex items-center gap-2"><MapPin size={14} className="text-lime" /> {event.venue}</p></div><div className="mt-5 flex items-end justify-between border-t border-white/10 pt-4"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-white/35">Starting at</p><p className="mt-1 text-xl font-black">{money(event.ticketPrice)}</p></div><span className={`text-xs font-semibold ${soldOut ? 'text-red-300' : 'text-white/40'}`}>{soldOut ? 'Sold out' : `${event.seatsAvailable} left`}</span></div>
      {isAdmin ? <div className="mt-4 grid grid-cols-3 gap-2"><button onClick={onAddSeats} className="rounded-lg border border-white/15 py-2 text-xs font-semibold hover:border-lime hover:text-lime">+ Seats</button><button onClick={onEdit} className="rounded-lg border border-white/15 py-2 text-xs font-semibold hover:border-white/40">Edit</button><button onClick={onDelete} className="rounded-lg border border-red-400/20 py-2 text-xs font-semibold text-red-300 hover:bg-red-400/10">Delete</button></div> : <button onClick={onBook} disabled={soldOut || started} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-lime py-3 text-sm font-extrabold text-ink transition hover:bg-white disabled:bg-white/10 disabled:text-white/35">{soldOut ? 'Sold out' : started ? 'Event started' : 'Book tickets'} <ArrowRight size={16} /></button>}
    </div>
  </article>;
}

function Field({ name, label, type = 'text', placeholder, required, min, max, step, defaultValue, minLength }: { name: string; label: string; type?: string; placeholder?: string; required?: boolean; min?: string; max?: string; step?: string; defaultValue?: string; minLength?: number }) {
  return <label className="block text-xs font-semibold text-white/55">{label}<input className="field mt-2" name={name} type={type} placeholder={placeholder} required={required} min={min} max={max} step={step} defaultValue={defaultValue} minLength={minLength} /></label>;
}

function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="relative my-auto w-full max-w-md rounded-3xl border border-white/10 bg-panel p-7 shadow-2xl"><button onClick={onClose} className="absolute right-5 top-5 rounded-full p-1.5 text-white/40 hover:bg-white/10 hover:text-white"><X size={18} /></button>{children}</div></div>;
}

function Alert({ message, onClose }: { message: string; onClose: () => void }) {
  return <div className="flex items-center justify-between gap-3 rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200"><span>{message}</span><button onClick={onClose}><X size={15} /></button></div>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="rounded-2xl border border-dashed border-white/15 bg-white/[.02] px-6 py-14 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-lime/10 text-lime"><Ticket size={22} /></div><h3 className="mt-4 font-bold">{title}</h3><p className="mx-auto mt-2 max-w-sm text-sm text-white/40">{text}</p></div>;
}
