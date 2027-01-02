import { distanceKm, planRoute, type Point } from "./route";

export const DELIVERY_TIME_ZONE = "Asia/Kolkata";
/** Maximum stops and filled jars assigned to one driver in a cycle. */
export const MAX_BATCH_ORDERS = 128;
/** Most waiting orders read for one day when each zone is calculated on its own. */
export const MAX_ZONED_DAY_ORDERS = 1000;

export function localDeliveryDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DELIVERY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function scheduledDeliveryDate(now: Date, cutoff = "23:45"): string {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: DELIVERY_TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(now);
  const date = new Date(`${localDeliveryDate(now)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + (time < `${cutoff}:00` ? 1 : 2));
  return date.toISOString().slice(0, 10);
}

export function formatDeliveryDate(date: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export interface DeliveryStop extends Point { id: string; quantity: number }
export interface Vehicle { id: string; capacity: number }
export interface PlannedRoute { driverId: string; capacity: number; stops: DeliveryStop[]; distanceMeters: number; durationSeconds: number }
export interface RoadLeg { distanceMeters: number; durationSeconds: number }

/** Matrix index zero is the factory. Missing road connections are never treated as zero. */
export function distributeRoutes(stops: readonly DeliveryStop[], vehicles: readonly Vehicle[], matrix: readonly (readonly (RoadLeg | null)[])[]) {
  const remaining = new Map(stops.map((stop, i) => [stop.id, { stop, index: i + 1 }]));
  const routes: PlannedRoute[] = vehicles.map((v) => ({ driverId: v.id, capacity: v.capacity, stops: [], distanceMeters: 0, durationSeconds: 0 }));
  const current = new Map(vehicles.map((v) => [v.id, 0]));
  const loads = new Map(vehicles.map((v) => [v.id, 0]));
  let changed = true;
  while (remaining.size && changed) {
    changed = false;
    // Round-robin shortest-next-stop selection prevents the first driver taking the entire batch.
    for (const route of [...routes].sort((a, b) => (loads.get(a.driverId) ?? 0) / a.capacity - (loads.get(b.driverId) ?? 0) / b.capacity)) {
      const origin = current.get(route.driverId) ?? 0;
      const load = loads.get(route.driverId) ?? 0;
      const candidates = [...remaining.values()].filter(({ stop, index }) => stop.quantity + load <= route.capacity && matrix[origin]?.[index] != null);
      candidates.sort((a, b) => (matrix[origin]?.[a.index]?.distanceMeters ?? Infinity) - (matrix[origin]?.[b.index]?.distanceMeters ?? Infinity) || a.stop.id.localeCompare(b.stop.id));
      const next = candidates[0];
      if (!next) continue;
      const leg = matrix[origin]?.[next.index];
      if (!leg) continue;
      route.stops.push(next.stop);
      route.distanceMeters += leg.distanceMeters;
      route.durationSeconds += leg.durationSeconds;
      loads.set(route.driverId, load + next.stop.quantity);
      current.set(route.driverId, next.index);
      remaining.delete(next.stop.id);
      changed = true;
    }
  }
  return { routes: routes.filter((r) => r.stops.length), unassigned: [...remaining.values()].map((s) => s.stop) };
}
export interface DayAvailability { date: string; /** Null when no daily limit applies. */ remaining: number | null }

/** Keep the first `limit` non-holiday choices (three for home customers), with closed dates visible alongside them. */
export function bookingWindowDays(days: readonly DayAvailability[], closedDates: readonly string[], limit = 3): (DayAvailability & { holiday: boolean })[] {
  const closed = new Set(closedDates);
  const choices = days.filter((day) => !closed.has(day.date)).slice(0, limit);
  const lastDate = choices[choices.length - 1]?.date;
  return [
    ...choices.map((day) => ({ ...day, holiday: false })),
    ...[...closed].filter((date) => !lastDate || date <= lastDate).map((date) => ({ date, remaining: 0, holiday: true })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

export function dayHasRoom(day: DayAvailability, quantity: number): boolean {
  return day.remaining === null || day.remaining >= quantity;
}

/** The first delivery day, in date order, that can still take this many jars. */
export function firstDayWithRoom(days: readonly DayAvailability[], quantity: number): DayAvailability | null {
  return days.find((d) => dayHasRoom(d, quantity)) ?? null;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatLongDeliveryDate(date: string): string {
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** Wording for a fully booked day; `today` is the Srinagar calendar date. */
export function fullyBookedMessage(today: string, full: string, next: string): string {
  if (full === addDays(today, 1) && next === addDays(today, 2)) {
    return "Tomorrow's delivery slots are fully booked. Delivery is available the day after tomorrow. Would you like to proceed?";
  }
  return `Delivery slots for ${formatDeliveryDate(full)} are fully booked. Delivery is available on ${formatDeliveryDate(next)}. Would you like to proceed?`;
}

/** GPS proximity ordering, not road distances or driving-time estimates. */
export function distributeGpsRoutes(factory: Point, stops: readonly DeliveryStop[], vehicles: readonly Vehicle[]) {
  const remaining = new Map(stops.map((stop) => [stop.id, stop]));
  const routes: PlannedRoute[] = [];
  for (const vehicle of vehicles) {
    const capacity = Math.min(vehicle.capacity, 128);
    const selected: DeliveryStop[] = [];
    let load = 0;
    for (const stop of planRoute(factory, [...remaining.values()])) {
      if (selected.length >= MAX_BATCH_ORDERS) break;
      if (load + stop.quantity > capacity) continue;
      selected.push(stop);
      load += stop.quantity;
      remaining.delete(stop.id);
    }
    const ordered = planRoute(factory, selected);
    let previous = factory;
    let distanceMeters = 0;
    for (const stop of ordered) {
      distanceMeters += distanceKm(previous, stop) * 1000;
      previous = stop;
    }
    if (ordered.length) routes.push({ driverId: vehicle.id, capacity, stops: ordered, distanceMeters, durationSeconds: 0 });
  }
  return { routes, unassigned: [...remaining.values()] };
}
