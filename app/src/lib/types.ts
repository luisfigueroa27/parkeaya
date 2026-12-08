export type Role = 'conductor' | 'anfitrion' | 'operador' | 'admin';

export interface User {
  id: string;
  role: Role;
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  nombreCompleto: string;
  birthdate: string | null;
  email: string;
  phone: string | null;
  hostId: string | null;
  sedeId: string | null;
  createdAt: number;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface VehicleTypeRef {
  id: string;
  name: string;
  icon: string;
  priceHourCents: number;
}

export interface SedeCard {
  id: string;
  name: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  coverUrl: string | null;
  priceFromCents: number | null;
  priceDayFromCents: number | null;
  modes: 'hora' | 'dia' | 'ambas';
  features: string[];
  isOpenNow: boolean;
  todayHours: string;
  vehicleTypes: VehicleTypeRef[];
  distanceKm: number;
  availableNow: number;
  capacity: number;
}

export interface DaySchedule {
  open: string;
  close: string;
  closed: boolean;
}

export interface Schedule {
  is24h: boolean;
  days: DaySchedule[];
}

export interface SedeTipo {
  vehicleTypeId: string;
  name: string;
  icon: string;
  priceHourCents: number;
  priceDayCents: number;
  lateFeeHourCents: number;
  capacity: number;
  availableNow: number;
  hasSpaces: boolean;
}

export interface SedeDetail extends Omit<SedeCard, 'distanceKm'> {
  description: string;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  photos: { id: string; url: string }[];
  tipos: SedeTipo[];
  schedule: Schedule;
  scheduleSummary: { day: string; hours: string }[];
  allowsOvernight: boolean;
  onsiteMethods: string[];
  hostFirstName: string | null;
}

export interface Vehicle {
  id: string;
  plate: string;
  alias: string | null;
  active: boolean;
  vehicleTypeId: string;
  vehicleTypeName: string;
  icon: string;
}

export type ReservationStatus = 'pendiente_pago' | 'procesando_pago' | 'confirmada' | 'en_curso' | 'finalizada' | 'cancelada' | 'expirada';

export interface Reservation {
  id: string;
  code: string;
  status: ReservationStatus;
  mode: 'hora' | 'dia';
  startAt: number;
  endAt: number;
  startLabel: string;
  endLabel: string;
  holdExpiresAt: number | null;
  amountCents: number;
  refundCents: number;
  plate: string;
  vehicleType: { name: string; icon: string } | null;
  spaceLabel: string | null;
  cancelPolicy: string | null;
  entry: { enteredAt: number; exitedAt: number | null; extraChargeCents: number } | null;
  extensions: { id: string; hours: number; status: string; amountCents: number; newEndAt: number }[];
  sede: { id: string; name: string; address: string; lat: number; lng: number; coverUrl: string | null; onsiteMethods: string[] } | null;
  actions: { canCancel: boolean; refundIfCancelCents: number; canExtend: boolean; canPay: boolean };
  createdAt: number;
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: Record<string, string> | null;
  read: boolean;
  createdAt: number;
}

export interface Ticket {
  kind: 'entrada' | 'salida';
  html: string;
  shareText: string;
  whatsappUrl: string;
}

export interface AppConfig {
  appName: string;
  apiUrl: string;
  turnstileSiteKey: string;
  culqiPublicKey: string;
  paymentsMode: 'culqi' | 'demo';
  dniProvider: 'apisperu' | 'decolecta' | 'demo';
  supportWhatsapp: string;
  defaultCenter: { lat: number; lng: number };
  legal: { terminos: string; privacidad: string };
  rules: { holdMinutes: number; maxAdvanceDays: number; cancelRefundPercent: number; cancelMinHours: number; extendBeforeMinutes: number; minWithdrawalCents: number };
}
