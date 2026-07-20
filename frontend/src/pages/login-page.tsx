import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Loader2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'
import {
  cancelGisPrompt,
  decodeJwtPayload,
  disableGisAutoSelect,
  initGis,
  promptGisOneTap,
  renderGisButton,
  revokeGisConsent,
} from '@/lib/auth'
import { api, setSessionToken } from '@/lib/api'

type Status = 'loading' | 'ready' | 'refreshing' | 'error'

export function LoginPage() {
  const navigate = useNavigate()
  /**
   * Stable ref to the React-managed wrapper. Inside this wrapper we append
   * a separate `<div>` created via `document.createElement` — that inner div
   * is where GIS renders the button. React never manages the inner div's
   * children, so unmount cleanup is safe (just `.remove()` the inner div).
   */
  const wrapperRef = useRef<HTMLDivElement>(null)
  const gisContainerRef = useRef<HTMLDivElement | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [errorMessage, setErrorMessage] = useState<string>('')

  useEffect(() => {
    let cancelled = false
    /** Track refresh attempts to prevent infinite loop. */
    let refreshAttempts = 0
    const MAX_REFRESH_ATTEMPTS = 2

    /**
     * Refresh GIS state when we detect a stale (cached) credential.
     * - Revoke consent → clears Google's server-side cache for this email
     * - Disable auto-select → forces account picker instead of returning cached token
     * - Trigger prompt() → One Tap shows up at top-right (auto)
     *
     * Returns true if refresh was triggered, false if max attempts reached.
     */
    async function refreshGisForEmail(email: string): Promise<boolean> {
      if (refreshAttempts >= MAX_REFRESH_ATTEMPTS) return false
      refreshAttempts++
      setStatus('refreshing')
      await revokeGisConsent(email)
      disableGisAutoSelect()
      promptGisOneTap((notification) => {
        if (cancelled) return
        if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
          setStatus('ready')
        }
      })
      return true
    }

    async function setup() {
      try {
        await initGis({
          onCredential: async (idToken) => {
            try {
              // ─── CLIENT-SIDE PRE-CHECK ───
              // Decode JWT and check exp ourselves. If already expired,
              // refresh GIS state BEFORE sending to server (saves round-trip
              // and avoids confusing "token expired" responses in network tab).
              const payload = decodeJwtPayload(idToken)
              const nowSec = Math.floor(Date.now() / 1000)
              if (payload?.exp && payload.exp < nowSec && payload.email) {
                const refreshed = await refreshGisForEmail(payload.email)
                if (refreshed) return // GIS callback will fire again with fresh token
                // If refresh maxed out, fall through to server call (it will
                // also reject, but at least user sees the error).
              }

              const result = await api.verifyGoogleToken(idToken)
              if (cancelled) return
              if (result.authorized && result.sessionToken) {
                setSessionToken(result.sessionToken)
                navigate('/')
                return
              }
              if (result.error === 'token expired') {
                // Server-side check also caught it — try refresh (if not maxed)
                const payload = decodeJwtPayload(idToken)
                if (payload?.email) {
                  const refreshed = await refreshGisForEmail(payload.email)
                  if (refreshed) return
                }
                // Refresh maxed out — show genuine error
                setErrorMessage(
                  'ไม่สามารถรีเฟรช session ได้ — กรุณาปิดและเปิด browser ใหม่ หรือล้าง cache ของ Google'
                )
                setStatus('error')
                return
              }
              // Genuine auth failure (user not in USERS sheet, inactive, etc.)
              setErrorMessage(result.error ?? 'ไม่สามารถเข้าสู่ระบบได้')
              setStatus('error')
            } catch (e) {
              if (cancelled) return
              setErrorMessage(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด')
              setStatus('error')
            }
          },
        })

        if (cancelled || !wrapperRef.current) return

        // Clear any previous GIS container (for retry case)
        if (gisContainerRef.current) {
          gisContainerRef.current.remove()
          gisContainerRef.current = null
        }

        // Create uncontrolled inner container for GIS button
        const gisContainer = document.createElement('div')
        wrapperRef.current.appendChild(gisContainer)
        gisContainerRef.current = gisContainer

        renderGisButton(gisContainer)
        if (!cancelled) setStatus('ready')
      } catch (e) {
        if (cancelled) return
        setErrorMessage(e instanceof Error ? e.message : 'GIS load failed')
        setStatus('error')
      }
    }
    setup()

    return () => {
      cancelled = true
      gisContainerRef.current?.remove()
      gisContainerRef.current = null
      cancelGisPrompt()
    }
  }, [navigate])

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="max-w-md w-full">
        <CardHeader className="text-center">
          <div className="mx-auto size-12 rounded-xl bg-primary text-primary-foreground flex items-center justify-center mb-2">
            <Building2 className="size-6" />
          </div>
          <CardTitle className="text-xl">3Doctor Dashboard</CardTitle>
          <CardDescription>สสอ.สอง · อำเภอสอง จังหวัดแพร่</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground text-center">
            กรุณาลงชื่อเข้าใช้ด้วย Google Account เพื่อเข้าถึงข้อมูล
          </p>
          <div className="flex justify-center min-h-[40px]" ref={wrapperRef}>
            {status === 'loading' && (
              <Skeleton className="h-10 w-40 rounded-md" />
            )}
          </div>
          {status === 'refreshing' && (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              กำลังรีเฟรช session...
            </div>
          )}
          {status === 'error' && (
            <p className="text-sm text-destructive text-center">{errorMessage}</p>
          )}
          <p className="text-xs text-muted-foreground text-center">
            ถ้าไม่สามารถเข้าใช้ได้ กรุณาติดต่อ สสอ. เพื่อขอสิทธิ์การเข้าถึง
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
