import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'
import { cancelGisPrompt, initGis, renderGisButton } from '@/lib/auth'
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

  useEffect(() => {
    let cancelled = false

    async function setup() {
      try {
        await initGis({
          onCredential: async (idToken) => {
            console.log('[login] GIS callback fired, idToken length:', idToken.length)
            try {
              const result = await api.verifyGoogleToken(idToken)
              console.log('[login] verifyGoogleToken response:', result)
              if (cancelled) return
              if (result.authorized && result.sessionToken) {
                setSessionToken(result.sessionToken)
                console.log('[login] session stored, navigating to /')
                navigate('/')
              } else {
                console.warn('[login] not authorized, reason:', result.error)
                setErrorMessage(result.error ?? 'ไม่สามารถเข้าสู่ระบบได้')
                setStatus('error')
              }
            } catch (e) {
              console.error('[login] verifyGoogleToken threw:', e)
              if (cancelled) return
              setErrorMessage(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด')
              setStatus('error')
            }
          },
        })

        if (cancelled || !wrapperRef.current) return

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
      // Remove the GIS-managed container before React unmounts the wrapper.
      // Safe because React never knew about its children.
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
