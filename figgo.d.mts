export interface Point { lat: number; lng: number }
export interface Driver {
  id: string; start?: Point | null; end?: Point | null;
  min?: number; max?: number; percent?: number; shift?: [number,number];
  territories?: string[]; maxWeightKg?: number; maxVolumeM3?: number;
  maxKm?: number; breaks?: [number,number][]; sequence?: string[]; lockedPrefix?: string[];
}
export interface Order {
  id: string; delivery: Point; pickup?: Point; driverId?: string;
  state?: 'pending'|'onboard'|'returned'|'delivery_only'; weightKg?:number;
  volumeM3?:number; priority?:number; territory?:string; window?:[number,number]; serviceMinutes?:number;
}
export interface Plan {
  drivers: Driver[]; orders: Order[]; balance?:'equal'|'geographic'; speedKph?: number;
  live?: { action:'start'|'update'; session:string }
}
export interface Result {
  feasible:boolean;
  routes:{driverId:string; orders:number; distanceKm:number; late:string[]; overShift:boolean;
    stops:(Point & {orderId:string;kind:'pickup'|'delivery';minute?:number})[]}[];
  usage:{debited:number;paid:number;free:number;credits:number;replay:boolean;request:string;durationMs:number;live?:unknown};
}
export function optimize(plan: Plan, requestId: string, key?: string): Promise<Result>;
