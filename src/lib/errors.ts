export type ApiErrorKind =
  | 'missing-key'
  | 'invalid-key'
  | 'rate-limit'
  | 'daily-limit'
  | 'offline'
  | 'not-found'
  | 'network';

export class ApiError extends Error {
  constructor(
    public kind: ApiErrorKind,
    public service: 'TMDB' | 'OMDb',
    message?: string
  ) {
    super(message ?? kind);
  }
}

export function describeError(e: unknown): string {
  if (e instanceof ApiError) {
    const s = e.service;
    switch (e.kind) {
      case 'missing-key':
        return `Add your ${s} key in Settings to continue.`;
      case 'invalid-key':
        return `Your ${s} key was refused. Check it in Settings.`;
      case 'rate-limit':
        return `${s} is limiting requests right now. Wait a few seconds and try again.`;
      case 'daily-limit':
        return `The ${s} daily limit is used up. IMDb ratings show as Unknown until it resets.`;
      case 'offline':
        return `You're offline. Showing saved data where there is some.`;
      case 'not-found':
        return `${s} has no record for this.`;
      default:
        return `Couldn't reach ${s}. Check your connection and try again.`;
    }
  }
  return 'Something went wrong. Try again.';
}
