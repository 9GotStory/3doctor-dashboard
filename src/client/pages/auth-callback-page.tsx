import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { PageTitle } from '@/components/page-title';
import { Card, CardContent } from '@/components/ui/card';
import { authQueryOptions } from '@/features/auth/queries';
import { exchangeOAuthCode } from '@/lib/api';
import { takeReturnPath } from '@/lib/return-path';
import type { AuthUser } from '@/types/api';

type Status = 'exchanging' | 'success' | 'error';

// Deduplicates in-flight OAuth code exchange across React 19 StrictMode double-effects
// because Worker `oauth_states` entries are strictly single-use.
const inFlightExchanges = new Map<string, Promise<AuthUser>>();

function exchangeOnce(code: string, state: string): Promise<AuthUser> {
  const key = `${code}:${state}`;
  const existing = inFlightExchanges.get(key);
  if (existing) return existing;

  const pending = exchangeOAuthCode(code, state).finally(() => {
    inFlightExchanges.delete(key);
  });
  inFlightExchanges.set(key, pending);
  return pending;
}

/**
 * AuthCallbackPage — handles Google OAuth redirect-back (`/auth/callback?code=...&state=...`).
 * Exchanges authorization code + PKCE state via `POST /api/auth/exchange`; the Worker sets
 * an `HttpOnly; Secure; SameSite=Lax` session cookie and returns the authorized user profile.
 */
export function AuthCallbackPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const oauthError = searchParams.get('error');

  const initialError = oauthError
    ? `Google OAuth error: ${oauthError}`
    : !code || !state
      ? 'Missing code or state parameter'
      : '';

  const [status, setStatus] = useState<Status>(initialError ? 'error' : 'exchanging');
  const [errorMessage, setErrorMessage] = useState(initialError);

  useEffect(() => {
    if (initialError || !code || !state) return;

    let cancelled = false;
    let redirectTimer: number | undefined;

    async function exchange(authCode: string, authState: string) {
      try {
        const result = await exchangeOnce(authCode, authState);
        if (cancelled) return;
        if (result.authorized) {
          queryClient.setQueryData(authQueryOptions.queryKey, result);
          setStatus('success');
          redirectTimer = window.setTimeout(() => {
            void navigate(takeReturnPath(), { replace: true });
          }, 200);
        } else {
          setErrorMessage(result.error ?? 'Authorization failed');
          setStatus('error');
        }
      } catch (e) {
        if (cancelled) return;
        setErrorMessage(e instanceof Error ? e.message : 'Network error');
        setStatus('error');
      }
    }

    void exchange(code, state);

    return () => {
      cancelled = true;
      if (redirectTimer !== undefined) {
        window.clearTimeout(redirectTimer);
      }
    };
  }, [code, state, initialError, navigate, queryClient]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <PageTitle page="เข้าสู่ระบบ" />
      <Card className="max-w-md w-full">
        <CardContent className="py-12 text-center space-y-4">
          {status === 'exchanging' && (
            <>
              <Loader2 className="size-8 animate-spin motion-reduce:animate-none mx-auto text-primary" />
              <p className="text-sm text-muted-foreground">กำลังเข้าสู่ระบบ...</p>
            </>
          )}
          {status === 'success' && (
            <>
              <div className="size-8 mx-auto rounded-full bg-emerald-100 flex items-center justify-center">
                <span className="text-emerald-600 text-lg">✓</span>
              </div>
              <p className="text-sm font-medium text-emerald-700">เข้าสู่ระบบสำเร็จ</p>
            </>
          )}
          {status === 'error' && (
            <>
              <AlertCircle className="size-8 mx-auto text-destructive" />
              <p className="text-sm font-medium text-destructive">เข้าสู่ระบบไม่สำเร็จ</p>
              <p className="text-xs text-muted-foreground">{errorMessage}</p>
              <button
                type="button"
                onClick={() => void navigate('/login', { replace: true })}
                className="text-sm text-primary hover:underline"
              >
                กลับไปหน้าลงชื่อเข้าใช้
              </button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
