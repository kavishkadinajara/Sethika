import type { Named } from "@/bookings/types";

/*  The religious-service API's shapes (DonorAppointmentEndpoints.cs, InstitutionAppointmentEndpoints.cs),
    the twin of web/lib/services/types.ts. A request sends a Colombo date ("yyyy-MM-dd") and start time
    ("HH:mm"); everything that comes back carries UTC instants (V28), which time.ts turns into Colombo
    wall time. Ids are public ones: a type's publicId, an appointment's appointmentNo.              */

export type AppointmentStatus = "Requested" | "Approved" | "Rejected" | "Cancelled" | "Completed";

/** Where a service happens. `Either` is a type's offer, never an appointment's place. */
export type ServiceLocation = "AtInstitution" | "AtDonorPlace" | "Either";

export type Place = Exclude<ServiceLocation, "Either">;

/** A service on an institution's public page (V25). */
export type PublicServiceType = Named & {
  publicId: string;
  description: string | null;
  durationMinutes: number;
  locationMode: ServiceLocation;
  minAdvanceDays: number;
  maxAdvanceDays: number;
};

export type ServiceRequest = {
  serviceType: string;
  date: string;
  startTime: string;
  location: Place;
  address: string | null;
  occasion: string | null;
  note: string | null;
};

/** One of the signed-in donor's requests. */
export type DonorAppointment = {
  appointmentNo: string;
  status: AppointmentStatus;
  /** UTC. */
  startsAt: string;
  endsAt: string;
  institution: string;
  institutionName: string;
  institutionNameSi: string | null;
  institutionNameTa: string | null;
  serviceType: string;
  serviceName: string;
  serviceNameSi: string | null;
  serviceNameTa: string | null;
  locationMode: Place;
  address: string | null;
  occasion: string | null;
  note: string | null;
  createdAt: string;
  rejectReason: string | null;
  cancelReason: string | null;
  canCancel: boolean;
};

/** One appointment on a signed-in leader's own schedule (V33). */
export type ScheduleItem = {
  appointmentNo: string;
  startsAt: string;
  endsAt: string;
  serviceType: string;
  serviceName: string;
  serviceNameSi: string | null;
  serviceNameTa: string | null;
  locationMode: Place;
  address: string | null;
  occasion: string | null;
  donorName: string;
  donorPhone: string;
  response: "Pending" | "Accepted";
};
