import { isClerkAPIResponseError, isClerkRuntimeError, useAuth, useSignIn, useSignUp, useSSO } from '@clerk/expo';

export type SocialProvider = 'apple' | 'google';

/** An error whose message is written for the player and safe to show. */
export class AuthError extends Error {}

const OFFLINE = "We couldn't reach the server. Check your connection, or play as a guest.";
const UNEXPECTED = "Sign-in didn't finish. Please try again.";

const MESSAGES: Record<string, string> = {
  form_code_incorrect: "That code didn't match. Check the email and try again.",
  verification_expired: 'That code has expired. Send a new one.',
  verification_failed: 'Too many wrong codes. Send a new one.',
  too_many_requests: 'Too many attempts. Wait a minute, then try again.',
  form_param_format_invalid: "That email address doesn't look right. Check it and try again.",
  user_locked: 'This account is locked for now after too many attempts. Try again later.',
};

function toAuthError(error: unknown): AuthError {
  if (error instanceof AuthError) return error;
  if (isClerkAPIResponseError(error)) {
    const first = error.errors[0];
    return new AuthError(MESSAGES[first?.code ?? ''] ?? first?.longMessage ?? UNEXPECTED);
  }
  if (isClerkRuntimeError(error as Error) && (error as { code?: string }).code !== 'network_error') {
    return new AuthError(UNEXPECTED);
  }
  return new AuthError(OFFLINE);
}

/**
 * Passwordless sign-in or sign-up. Every method throws an AuthError on failure, and a completed
 * session flips `useSession()`, which moves the player on; nothing here navigates.
 */
export function useSignInFlow() {
  const { isLoaded } = useAuth();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { startSSOFlow } = useSSO();

  const guarded = async (action: () => Promise<void>) => {
    if (!isLoaded) throw new AuthError(OFFLINE);
    try {
      await action();
    } catch (error) {
      if (__DEV__ && !(error instanceof AuthError)) console.log('Clerk:', error);
      throw toAuthError(error);
    }
  };

  /** Resolves quietly if the player closes the provider's window. */
  const signInWith = (provider: SocialProvider) =>
    guarded(async () => {
      const result = await startSSOFlow({ strategy: `oauth_${provider}` });
      if (result.createdSessionId && result.setActive) {
        await result.setActive({ session: result.createdSessionId });
      } else if (result.authSessionResult?.type === 'success') {
        throw new AuthError(UNEXPECTED);
      }
    });

  // `signUpIfMissing` answers the same way whether or not the account exists, so this screen
  // can't be used to find out who has one.
  const sendEmailCode = (email: string) =>
    guarded(async () => {
      const created = await signIn.create({ identifier: email, signUpIfMissing: true });
      if (created.error) throw created.error;
      const sent = await signIn.emailCode.sendCode();
      if (sent.error) throw sent.error;
    });

  const verifyEmailCode = (code: string) =>
    guarded(async () => {
      const verified = await signIn.emailCode.verifyCode({ code });
      const isNewPlayer =
        isClerkAPIResponseError(verified.error) &&
        verified.error.errors[0]?.code === 'sign_up_if_missing_transfer';
      if (verified.error && !isNewPlayer) throw verified.error;

      if (isNewPlayer) {
        const created = await signUp.create({ transfer: true });
        if (created.error) throw created.error;
      }
      const attempt = isNewPlayer ? signUp : signIn;
      if (attempt.status !== 'complete') throw new AuthError(UNEXPECTED);
      const finished = await attempt.finalize();
      if (finished.error) throw finished.error;
    });

  return { signInWith, sendEmailCode, verifyEmailCode };
}
