export interface BookingRequest {
  mailLanguage?: 'en'|'fr';
  serviceProvince?: string;
  serviceFsa?: string;
  visitMode?: "ONSITE" | "REMOTE";
  name: string;
  phone: string;
  email: string;
  address: string;
  city?: string;
  country?: string;
  timeZone?: string;
  preferredContactMethod?: string;
  urgency?: string;
  requestScope?: string;
  currency?: string;
  repairType: string;
  preferredDate?: string;
  message?: string;
  photos?: string[];
  dimensions?: string;
  quantity?: string;
  material?: string;
  color?: string;
  swingDirection?: string;
  deliveryNeeded?: string;
  installationNeeded?: string;
  budget?: string;
  securityAnswer?: string;
  customerConsent?: boolean;
  marketingEmailOptIn?: boolean;
  submittedAt?: string;
  website?: string;
}

export interface ManualBookingRequest {
  serviceProvince?:string;
  serviceFsa?:string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  country?: string;
  preferredContactMethod?: string;
  urgency?: string;
  repairType: string;
  preferredDate?: string;
  appointmentTime?: string;
  message?: string;
  adminNotes?: string;
  customerConsent?: boolean;
}

export interface Booking extends BookingRequest {
  id: string;
  clientId?: string;
  status: "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  customerToken?: string;
  appointmentTime?: string;
  quoteAmount?: string;
  quoteNotes?: string;
  invoiceStatus?: string;
  paymentStatus?: string;
  staffAssigned?: string;
  adminNotes?: string;
  reminderAt?: string;
  reminderWindow?: string;
  reminderNote?: string;
  reminderSentAt?: string;
  emailOptOut?: boolean;
  statusHistory?: BookingStatusHistoryEntry[];
  createdAt: string;
  updatedAt?: string;
}

export type BookingStatus = "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export interface BookingStatusHistoryEntry {
  mailLanguage?: 'en'|'fr';
  status: BookingStatus;
  changedAt: string;
  note?: string;
}

export interface BookingUpdateRequest {
  status?: BookingStatus;
  appointmentTime?: string;
  quoteAmount?: string;
  quoteNotes?: string;
  invoiceStatus?: string;
  paymentStatus?: string;
  staffAssigned?: string;
  adminNotes?: string;
  reminderAt?: string;
  reminderWindow?: string;
  reminderNote?: string;
  emailOptOut?: boolean;
}

export interface ReviewRequest {
  name: string;
  location?: string;
  rating: number;
  quote: string;
}

export interface Review extends ReviewRequest {
  id: string;
  status?: ReviewStatus;
  adminNotes?: string;
  createdAt: string;
}

export type ReviewStatus = "PENDING" | "APPROVED" | "HIDDEN";

export interface ContentItem {
  id: string;
  category: ContentCategory;
  title: string;
  description?: string;
  tag?: string;
  image?: string;
  accentImage?: string;
  items?: string;
  bookingValue?: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type ContentCategory =
  | "advert"
  | "serviceShowcase"
  | "productCategory"
  | "doorProduct"
  | "hardwareProduct"
  | "projectGallery"
  | "documentResource"
  | "ownerProfile";

export type ContentItemRequest = Omit<ContentItem, "id" | "createdAt" | "updatedAt">;

export interface SmsDraft {
  id: string;
  clientId?: string;
  bookingId?: string;
  clientName: string;
  phone: string;
  message: string;
  status: "PENDING" | "SENT";
  createdAt: string;
  sentAt?: string;
}
