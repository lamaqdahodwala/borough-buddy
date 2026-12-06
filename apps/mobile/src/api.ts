import type {
  EventSummary,
  EventChatMessage,
  FeedbackInput,
  AccessibilityNeed,
  Interest,
  NotificationItem,
  ProfileInput,
  SocialStyle,
} from "@boroughbuddy/shared";
import { apiBaseUrl } from "./auth-client.js";

export interface Resident {
  id: string;
  firstName: string | null;
  interests: Interest[];
  accessibilityNeeds: AccessibilityNeed[];
  socialStyle: SocialStyle | null;
  availability: ProfileInput["availability"];
  maxGroupSize: number;
  maxWalkMinutes: number;
  optedInToPlanning: boolean;
  onboardingComplete: boolean;
}

export interface Building {
  id: string;
  name: string;
  timezone: string;
  neighborhood: string;
}

export interface MeResponse {
  resident: Resident;
  building: Building;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined)
    headers.set("Content-Type", "application/json");
  const response = await fetch(apiBaseUrl + "/api" + path, {
    ...options,
    headers,
    credentials: "include",
  });
  if (response.status === 204) return undefined as T;
  const payload = (await response.json().catch(() => null)) as {
    data?: T;
    title?: string;
    detail?: string;
    code?: string;
  } | null;
  if (!response.ok) {
    throw new ApiError(
      payload?.detail ?? payload?.title ?? "Could not reach Borough Buddy.",
      response.status,
      payload?.code,
    );
  }
  return payload?.data as T;
}

export const api = {
  getMe: () => request<MeResponse>("/me"),
  joinBuilding: (inviteCode: string) =>
    request<{ building: Building }>("/buildings/join", {
      method: "POST",
      body: JSON.stringify({ inviteCode }),
    }),
  saveProfile: (profile: ProfileInput) =>
    request<{ saved: boolean }>("/me/profile", {
      method: "PUT",
      body: JSON.stringify(profile),
    }),
  getEvents: (buildingId: string) =>
    request<EventSummary[]>(
      "/buildings/" + buildingId + "/events?status=upcoming",
    ),
  getPastEvents: (buildingId: string) =>
    request<EventSummary[]>("/buildings/" + buildingId + "/events?status=past"),
  getEvent: (eventId: string) => request<EventSummary>("/events/" + eventId),
  rsvp: (eventId: string) =>
    request<{ status: "going" | "waitlisted" }>(
      "/events/" + eventId + "/rsvp",
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    ),
  respondToInvitation: (eventId: string, response: "accepted" | "declined") =>
    request<{
      status: "accepted" | "declined";
      eventStatus: "draft" | "published";
      confirmed: boolean;
      rsvpStatus: "going" | "waitlisted" | null;
    }>("/events/" + eventId + "/invitation", {
      method: "POST",
      body: JSON.stringify({ response }),
    }),
  withdrawInvitation: (eventId: string) =>
    request<{ withdrawn: boolean }>(`/events/${eventId}/invitation/withdraw`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  getEventMessages: (eventId: string) =>
    request<EventChatMessage[]>(`/events/${eventId}/messages`),
  sendEventMessage: (eventId: string, body: string) =>
    request<{ id: string }>(`/events/${eventId}/messages`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),
  reportParticipant: (
    eventId: string,
    targetUserId: string,
    category: "safety" | "harassment" | "spam" | "inappropriate" | "other",
  ) =>
    request<{ submitted: boolean }>(`/events/${eventId}/report`, {
      method: "POST",
      body: JSON.stringify({ targetUserId, category }),
    }),
  blockParticipant: (eventId: string, targetUserId: string) =>
    request<{ blocked: boolean }>(
      `/events/${eventId}/participants/${targetUserId}/block`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  reportEvent: (
    eventId: string,
    category: "safety" | "harassment" | "spam" | "inappropriate" | "other",
  ) =>
    request<{ submitted: boolean }>(`/events/${eventId}/report`, {
      method: "POST",
      body: JSON.stringify({ category }),
    }),
  cancelRsvp: (eventId: string) =>
    request<{ cancelled: boolean; waitlistPromoted: boolean }>(
      "/events/" + eventId + "/rsvp",
      { method: "DELETE", body: JSON.stringify({}) },
    ),
  submitFeedback: (eventId: string, feedback: FeedbackInput) =>
    request<{ saved: boolean }>("/events/" + eventId + "/feedback", {
      method: "POST",
      body: JSON.stringify(feedback),
    }),
  getNotifications: () => request<NotificationItem[]>("/me/notifications"),
  markNotificationRead: (id: string) =>
    request<{ read: boolean }>("/me/notifications/" + id + "/read", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  registerPushToken: (token: string, platform: "ios" | "android") =>
    request<{ saved: boolean }>("/me/push-tokens", {
      method: "POST",
      body: JSON.stringify({ token, platform }),
    }),
};
