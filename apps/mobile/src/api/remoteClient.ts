// TEMPORARY: endpoint paths are the mobile app's proposal; confirm with Member 2 before relying on them.
import { z } from 'zod';

import type { AuthAdapter, BoroughBuddyApi } from '@/api/client';
import {
  AuthSessionSchema,
  GroupSummarySchema,
  HomeFeedResponseSchema,
  MeetupProposalSchema,
  PublicVenueSummarySchema,
  SafetyActionRequestSchema,
  SafetyActionResponseSchema,
  UpdateProfileInputSchema,
  UserProfileSchema,
  type AuthSession,
} from '@/api/contracts';
import { ApiError, type ApiErrorCode } from '@/api/errors';
import { logger } from '@/utils/logger';

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

interface RequestOptions<T> {
  method?: Method;
  body?: unknown;
  accessToken?: string;
  schema: z.ZodType<T>;
}

const ProblemSchema = z.object({ title: z.string().optional(), detail: z.string().optional() });

function codeForStatus(status: number): ApiErrorCode {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 404) return 'not_found';
  if (status === 400 || status === 422) return 'validation';
  if (status === 409) return 'conflict';
  return 'server';
}

async function request<T>(baseUrl: string, path: string, options: RequestOptions<T>): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError('network');
  }

  const json: unknown = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    // RFC 7807 problem details: only `detail` is shown, and only because the API promises it is user-safe.
    const problem = ProblemSchema.safeParse(json);
    logger.warn('api.request_failed', { path: path.split('?')[0], status: response.status });
    throw new ApiError(
      codeForStatus(response.status),
      problem.success ? problem.data.detail : undefined,
      response.status,
    );
  }

  const parsed = options.schema.safeParse(json);
  if (!parsed.success) {
    logger.error('api.invalid_response', { path: path.split('?')[0] });
    throw new ApiError('invalid_response');
  }
  return parsed.data;
}

export function createRemoteApi(session: AuthSession, baseUrl: string): BoroughBuddyApi {
  const accessToken = session.accessToken;
  const call = <T>(path: string, options: Omit<RequestOptions<T>, 'accessToken'>) =>
    request(baseUrl, path, { ...options, accessToken });

  return {
    getMe: () => call('/me', { schema: UserProfileSchema }),
    updateProfile: async (input) =>
      call('/me/profile', {
        method: 'PUT',
        body: UpdateProfileInputSchema.parse(input),
        schema: UserProfileSchema,
      }),
    getHomeFeed: () => call('/me/home', { schema: HomeFeedResponseSchema }),
    respondToMeetup: (meetupId, decision) =>
      call(`/meetups/${encodeURIComponent(meetupId)}/rsvp`, {
        method: 'POST',
        body: { decision },
        schema: MeetupProposalSchema,
      }),
    getGroups: () => call('/me/groups', { schema: z.array(GroupSummarySchema) }),
    getMeetupById: (id) =>
      call(`/meetups/${encodeURIComponent(id)}`, { schema: MeetupProposalSchema }),
    getVenueById: (id) =>
      call(`/venues/${encodeURIComponent(id)}`, { schema: PublicVenueSummarySchema }),
    submitSafetyAction: async (payload) =>
      call('/me/safety-actions', {
        method: 'POST',
        body: SafetyActionRequestSchema.parse(payload),
        schema: SafetyActionResponseSchema,
      }),
  };
}

// Better Auth email-OTP endpoints (AGENTS.md: /api/auth/*), assuming the bearer plugin is enabled.
const SignInResponseSchema = z.object({
  token: z.string().min(1),
  user: z.object({ id: z.string().min(1), email: z.email() }),
});
const GetSessionResponseSchema = z
  .object({ user: z.object({ id: z.string().min(1), email: z.email() }) })
  .nullable();

export function createRemoteAuthAdapter(baseUrl: string): AuthAdapter {
  return {
    mode: 'remote',

    async startEmailSignIn(email) {
      await request(baseUrl, '/api/auth/email-otp/send-verification-otp', {
        method: 'POST',
        body: { email: email.trim().toLowerCase(), type: 'sign-in' },
        schema: z.unknown(),
      });
      return { codeRequired: true };
    },

    async verifyEmailCode(email, code) {
      if (!code) throw new ApiError('validation', 'Enter the code we emailed you.');
      const result = await request(baseUrl, '/api/auth/sign-in/email-otp', {
        method: 'POST',
        body: { email: email.trim().toLowerCase(), otp: code },
        schema: SignInResponseSchema,
      });
      return AuthSessionSchema.parse({
        accessToken: result.token,
        userId: result.user.id,
        email: result.user.email,
      });
    },

    async restoreSession(accessToken) {
      try {
        const result = await request(baseUrl, '/api/auth/get-session', {
          accessToken,
          schema: GetSessionResponseSchema,
        });
        if (!result) return null;
        return AuthSessionSchema.parse({
          accessToken,
          userId: result.user.id,
          email: result.user.email,
        });
      } catch (error) {
        if (error instanceof ApiError && error.code === 'unauthorized') return null;
        throw error;
      }
    },

    async signOut(session) {
      await request(baseUrl, '/api/auth/sign-out', {
        method: 'POST',
        accessToken: session.accessToken,
        schema: z.unknown(),
      }).catch(() => undefined);
    },
  };
}
