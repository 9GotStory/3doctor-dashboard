import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Loader2, AlertCircle } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { exchangeOAuthCode, setSessionToken } from '@/lib/api'

type Status = 'exchanging' | 'success' | 'error'

/**
 * AuthCallbackPage — handles OAuth redirect-back from Google.
 *
 * Google redirects here with ?code=...&state=... after user consents.
 * This page:
 *   1. Reads code + state from URL
 *   2. Sends to Apps Script via exchangeCode API
 *   3. Apps Script exchanges code for tokens → creates session
 *   4. Stores session token → navigates to dashboard
 *
 * If anything fails, shows error message with retry link.
 */
export function AuthCallbackPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [status, setStatus] = useState<Status>('exchanging')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const code = searchParams.get('code')
    const state = searchParams.get('state')
    const oauthError = searchParams.get('error')

    // Google sent an error (user denied, etc.)
    if (oauthError) {
      setErrorMessage(`Google OAuth error: ${oauthError}`)
      setStatus('error')
      return
    }

    if (!code || !state) {
      setErrorMessage('Missing code or state parameter')
      setStatus('error')
      return
    }

    let cancelled = false

    async function exchange() {
      try {
        const result = await exchangeOAuthCode(code!, state!)
        if (cancelled) return
        if (result.authorized && result.sessionToken) {
          setSessionToken(result.sessionToken)
          setStatus('success')
          // Brief delay so user sees success state before redirect
          setTimeout(() => navigate('/', { replace: true }), 200)
        } else {
          setErrorMessage(result.error ?? 'Authorization failed')
          setStatus('error')
        }
      } catch (e) {
        if (cancelled) return
        setErrorMessage(e instanceof Error ? e.message : 'Network error')
        setStatus('error')
      }
    }
    exchange()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="max-w-md w-full">
        <CardContent className="py-12 text-center space-y-4">
          {status === 'exchanging' && (
            <>
              <Loader2 className="size-8 animate-spin mx-auto text-primary" />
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
                onClick={() => navigate('/login', { replace: true })}
                className="text-sm text-primary hover:underline"
              >
                กลับไปหน้าลงชื่อเข้าใช้
              </button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
