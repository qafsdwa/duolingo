/**
 * Custom error classes for the Duolingo API client.
 */

import axios from 'axios';

/** Base error for all Duolingo client failures. */
export class DuolingoClientError extends Error {
  readonly #code: string;
  get code() {
    return this.#code;
  }
  constructor(message: string, code = 'REQUEST') {
    super(message);
    this.#code = code;
    this.name = 'DuolingoClientError';
  }
}

/** Raised when credentials are missing or invalid. */
export class DuolingoAuthError extends DuolingoClientError {
  constructor(message: string, code = 'AUTH') {
    super(message, code);
    this.name = 'DuolingoAuthError';
  }
}

/** Raised when a requested user or resource is not found. */
export class DuolingoNotFoundError extends DuolingoClientError {
  constructor(message: string) {
    super(message);
    this.name = 'DuolingoNotFoundError';
  }
}

/** Raised when Duolingo returns a CAPTCHA challenge. */
export class DuolingoCaptchaError extends DuolingoClientError {
  constructor() {
    super(
      'Request was blocked by Duolingo CAPTCHA. ' +
        'Stop requests. Do not retry automatically.',
      'CHALLENGE',
    );
    this.name = 'DuolingoCaptchaError';
  }
}

/** Raised when the language is not in the user's learning list. */
export class DuolingoLanguageNotFoundError extends DuolingoClientError {
  constructor(lang: string) {
    super(
      `Language '${lang}' not found in user's language data. ` +
        'Make sure the user is learning this language.',
    );
    this.name = 'DuolingoLanguageNotFoundError';
  }
}

/** How to get a fresh JWT from a logged-in browser session. */
export const JWT_HINT =
  "document.cookie.match(new RegExp('(^| )jwt_token=([^;]+)'))[0].slice(11)";

/** The HTTP status of a failed request, or `undefined` for other errors. */
export function httpStatus(err: unknown): number | undefined {
  return axios.isAxiosError(err) ? err.response?.status : undefined;
}

export function hasBlockScript(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    Object.hasOwn(data, 'blockScript')
  );
}

// Never propagate Axios objects, request URLs, response bodies or headers.
export function toRequestError(err: unknown): DuolingoClientError {
  if (err instanceof DuolingoClientError) return err;
  const status = httpStatus(err);
  if (status === undefined) {
    return new DuolingoClientError(
      'Network error or request timeout.',
      'TRANSPORT',
    );
  }
  if (axios.isAxiosError<unknown>(err) && hasBlockScript(err.response?.data)) {
    return new DuolingoCaptchaError();
  }
  return httpError(status);
}

export function httpError(status: number): DuolingoClientError {
  if (status >= 300 && status < 400) {
    return new DuolingoClientError('Duolingo redirect refused.');
  }
  if (status === 401 || status === 403) {
    return new DuolingoAuthError(
      'Authentication failed. Check your region and JWT.',
    );
  }
  if (status === 429)
    return new DuolingoClientError(
      'Duolingo API error 429. Stop requests. Do not retry automatically.',
      'RATE_LIMIT',
    );
  if (status === 404) {
    return new DuolingoNotFoundError('Duolingo resource not found.');
  }
  return new DuolingoClientError(`Duolingo API error ${status}.`, 'HTTP');
}
