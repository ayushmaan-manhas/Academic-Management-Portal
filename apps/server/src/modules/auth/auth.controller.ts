import type { CookieOptions, Request, Response } from 'express';
import { z } from 'zod';
import {
  AUTH_ERROR_CODES,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { sendData } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { getRequestInfo } from '../../lib/request-info.js';
import { currentUser } from '../../middleware/auth.js';
import { validBody, validParams } from '../../middleware/validate.js';
import * as authService from './auth.service.js';

// The web's refresh token lives in a cookie that:
// - JavaScript cannot read (httpOnly), so a script injected into a page cannot steal it
// - is sent only over HTTPS in production (secure)
// - is never sent on requests that start from another site (sameSite: strict)
// - is sent only to the auth routes (path), not with every API call
export const REFRESH_COOKIE = 'ss_refresh';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: getEnv().NODE_ENV === 'production',
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
  };
}

// Schemas used only by this module's routes.
export const resetTokenParamsSchema = z.object({ token: z.string().min(20).max(200) });
export const sessionParamsSchema = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });

// Answers a login or refresh. The refresh token goes out only as a cookie, never in
// the body, so no script on a page can ever hold it.
function sendLogin(res: Response, issued: authService.IssuedLogin): void {
  res.cookie(REFRESH_COOKIE, issued.refreshToken, {
    ...cookieOptions(),
    maxAge: authService.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
  });
  sendData(res, issued.session);
}

function presentedRefreshToken(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const fromCookie = cookies?.[REFRESH_COOKIE];
  return typeof fromCookie === 'string' && fromCookie ? fromCookie : undefined;
}

export async function login(req: Request, res: Response): Promise<void> {
  const issued = await authService.login(validBody<LoginInput>(req), getRequestInfo(req));
  sendLogin(res, issued);
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const token = presentedRefreshToken(req);
  if (!token) {
    throw new AppError(401, AUTH_ERROR_CODES.unauthenticated, 'Sign in to continue.');
  }
  try {
    const issued = await authService.refresh(token, getRequestInfo(req));
    sendLogin(res, issued);
  } catch (err) {
    // A refresh token that did not work is of no use to the browser any more.
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    throw err;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  await authService.logout(presentedRefreshToken(req));
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  sendData(res, { signedOut: true });
}

export async function me(req: Request, res: Response): Promise<void> {
  sendData(res, await authService.getMe(currentUser(req).id));
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const session = await authService.changePassword(
    currentUser(req),
    validBody<ChangePasswordInput>(req),
    getRequestInfo(req),
  );
  sendData(res, session);
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  await authService.forgotPassword(validBody<ForgotPasswordInput>(req).username);
  // The same answer whether or not the username exists.
  sendData(res, { sent: true });
}

export async function checkResetToken(req: Request, res: Response): Promise<void> {
  await authService.checkResetToken(validParams<{ token: string }>(req).token);
  sendData(res, { valid: true });
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  await authService.resetPassword(validBody<ResetPasswordInput>(req), getRequestInfo(req));
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  sendData(res, { reset: true });
}

export async function listSessions(req: Request, res: Response): Promise<void> {
  sendData(res, await authService.listSessions(currentUser(req)));
}

export async function revokeSession(req: Request, res: Response): Promise<void> {
  await authService.revokeSession(currentUser(req).id, validParams<{ id: string }>(req).id);
  sendData(res, { signedOut: true });
}
