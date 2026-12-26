export interface Point {
  lat: number;
  lng: number;
}
export interface Driver {
  id: string;
  start?: Point | null;
  end?: Point | null;
  min?: number;
  max?: number;
  percent?: number;
  shift?: [number, number];
  territories?: string[];
  maxWeightKg?: number;
  maxVolumeM3?: number;
  maxKm?: number;
  breaks?: [number, number][];
  sequence?: string[];
  lockedPrefix?: string[];
}
export interface Order {
  id: string;
  delivery: Point;
  pickup?: Point;
  driverId?: string;
  state?: 'pending' | 'onboard' | 'returned' | 'delivery_only';
  weightKg?: number;
  volumeM3?: number;
  priority?: number;
  territory?: string;
  window?: [number, number];
  serviceMinutes?: number;
}
export interface Plan {
  drivers: Driver[];
  orders: Order[];
  balance?: 'equal' | 'geographic';
  speedKph?: number;
  road?: { points: Point[]; distanceKm: number[][]; minutes: number[][] };
  live?: { action: 'start' | 'update'; session: string };
}
export type Model = 'straight-line-v1' | 'road-matrix-v1';
export interface Metrics {
  late: number;
  overShift: number;
  minutes: number;
  distanceKm: number;
}
export interface Balance {
  free: number;
  credits: number;
  limit: number;
}
export interface Result {
  model: Model;
  speedKph?: number;
  feasible: boolean;
  initialLoads: number[];
  loads: number[];
  unassigned: number;
  review: {
    before: Metrics;
    after: Metrics;
    attempts: number;
    accepted: number;
    repaired?: boolean;
  };
  routes: {
    driverId: string;
    start: Point | null;
    end: Point | null;
    orders: number;
    distanceKm: number;
    minutes: number;
    late: string[];
    overShift: boolean;
    stops: (Point & { orderId: string; kind: 'pickup' | 'delivery'; minute: number })[];
  }[];
  usage: Balance & {
    debited: number;
    paid: number;
    replay: boolean;
    request: string;
    durationMs: number;
    live?: { session: string; expiresAt: string; nextUpdateAt: string; updatesLeft: number };
  };
}
export interface Quote {
  debited: 0;
  requestId: string;
  quote: Balance & {
    required: number;
    paid: number;
    shortfall: number;
    keyRemaining: number | null;
    reset: string;
    action: string;
    feasible: boolean;
    model: Model;
    late?: string[];
    overShift?: string[];
    search?: 'size_limit' | 'commitments' | 'priority' | 'no_windows' | 'exhausted';
    conflicts?: {
      driverId: string;
      orderId?: string;
      deadline: number;
      minute: number;
      lateBy: number;
    }[];
    repair?: {
      changes: (
        | { kind: 'window' | 'shift'; id: string; from: number; to: number }
        | { kind: 'driver'; id: string; from: string; to: string }
      )[];
    };
  };
}
export class RoutingError extends Error {
  status: number;
  code?: string;
  requestId: string;
  details?: Record<string, unknown>;
  retryAfter: string | null;
}
export type RunOptions =
  | { mode?: 'strict'; coverShortfall?: boolean }
  | { mode: 'advisory'; coverShortfall?: false };
export type QuoteOptions = { mode: 'quote'; coverShortfall?: false };
export function optimize(
  plan: Plan,
  requestId: string,
  key: string | undefined,
  options: QuoteOptions,
): Promise<Quote>;
export function optimize(
  plan: Plan,
  requestId: string,
  key?: string,
  options?: RunOptions,
): Promise<Result>;
export function optimize(
  plan: Plan,
  requestId: string,
  key: string | undefined,
  options: RunOptions | QuoteOptions,
): Promise<Result | Quote>;

/** Keep all locations when driver endpoints may come from saved defaults. */
export function compactPlan(plan: Plan): Plan;
/** One remaining standard plan per changed driver. Never sends a request. */
export function affectedPlans(before: Plan, after: Plan): Plan[];
