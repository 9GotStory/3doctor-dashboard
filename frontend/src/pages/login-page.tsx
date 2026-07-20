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

    async function setup() {
      try {
        await initGis({
          onCredential: async (idToken) => {
            try {
              const result = await api.verifyGoogleToken(idToken)
              if (cancelled) return
              if (result.authorized && result.sessionToken) {
                setSessionToken(result.sessionToken)
                navigate('/')
                return
              }
              if (result.error === 'token expired') {
                /**
                 * GIS returned a cached credential that's now expired.
                 * Instead of showing an error + asking user to retry,
                 * we transparently refresh:
                 *
                 * 1. Decode JWT to extract email
                 * 2. Revoke consent for that email at Google → clears cached token
                 * 3. Disable auto-select → forces account picker next time
                 * 4. Trigger prompt() → One Tap shows up at top-right
                 *
                 * User just sees the account picker appear — no error, no extra
                 * click on the main button. They pick account → fresh token →
                 * callback fires again → login completes.
                 *
                 * Per https://developers.google.com/identity/gsi/web/guides/revoke
                 */
                setStatus('refreshing')
                const payload = decodeJwtPayload(idToken)
                if (payload?.email) {
                  await revokeGisConsent(payload.email)
                }
                disableGisAutoSelect()
                promptGisOneTap((notification) => {
                  // If One Tap couldn't be shown (blocked, dismissed, etc.),
                  // fall back to showing the regular button again.
                  if (cancelled) return
                  if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
                    setStatus('ready')
                  }
                })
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
