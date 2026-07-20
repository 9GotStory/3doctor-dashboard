import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'
import { Button } from '@/components/ui/button'
import {
  cancelGisPrompt,
  decodeJwtPayload,
  disableGisAutoSelect,
  initGis,
  renderGisButton,
  revokeGisConsent,
} from '@/lib/auth'
import { api, setSessionToken } from '@/lib/api'

type Status = 'loading' | 'ready' | 'error'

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
  const [isExpired, setIsExpired] = useState(false)

  /**
   * Setup GIS button in an uncontrolled container.
   * Re-runs when `setupKey` changes — used to force fresh GIS state after
   * clearing cached auto-select credentials.
   */
  const setupGisButton = useRef(async () => {}).current
  const [setupKey, setSetupKey] = useState(0)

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
              } else if (result.error === 'token expired') {
                // GIS returned a cached credential that's now expired.
                // Per https://developers.google.com/identity/gsi/web/guides/revoke
                // we revoke consent for this email to force a fresh consent flow
                // next time (more thorough than disableAutoSelect alone).
                const payload = decodeJwtPayload(idToken)
                if (payload?.email) {
                  await revokeGisConsent(payload.email)
                }
                disableGisAutoSelect()
                setIsExpired(true)
                setErrorMessage('Session หมดอายุ — กรุณาลงชื่อเข้าใช้ใหม่อีกครั้ง')
                setStatus('error')
              } else {
                setErrorMessage(result.error ?? 'ไม่สามารถเข้าสู่ระบบได้')
                setStatus('error')
              }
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
        if (!cancelled) {
          setStatus('ready')
          setIsExpired(false)
        }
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
  }, [navigate, setupKey, setupGisButton])

  /**
   * Retry handler — bumps setupKey to re-trigger useEffect (fresh GIS init +
   * button render). Auto-select has been disabled, so GIS will prompt user
   * for account picker instead of returning cached credential.
   */
  function handleRetry() {
    setStatus('loading')
    setErrorMessage('')
    setIsExpired(false)
    disableGisAutoSelect()
    // Note: revokeGisConsent was already called in the callback when token
    // expired was detected. Here we just re-trigger GIS init via setupKey.
    setSetupKey((k) => k + 1)
  }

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
          {status === 'error' && (
            <div className="space-y-3">
              <p className="text-sm text-destructive text-center">{errorMessage}</p>
              {isExpired && (
                <div className="flex justify-center">
                  <Button onClick={handleRetry} variant="outline">
                    ลองใหม่
                  </Button>
                </div>
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground text-center">
            ถ้าไม่สามารถเข้าใช้ได้ กรุณาติดต่อ สสอ. เพื่อขอสิทธิ์การเข้าถึง
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
