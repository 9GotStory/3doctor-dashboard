import { useState, useEffect } from 'react'
import { Building2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { getOAuthUrl, warmupApi } from '@/lib/auth'

type Status = 'warming' | 'ready' | 'redirecting' | 'error'

export function LoginPage() {
  const [status, setStatus] = useState<Status>('warming')
  const [errorMessage, setErrorMessage] = useState<string>('')

  // ⚡ Pre-warm GAS container ตอน mount — กัน cold start ทำให้ startOAuth ได้
  // user_content_key ที่ expire → 404 ก่อน browser ตาม redirect ถึง
  useEffect(() => {
    warmupApi().finally(() => setStatus('ready'))
  }, [])

  // Check for OAuth error from URL (set by getSessionToken)
  const oauthError = (window as unknown as { _oauthError?: string })._oauthError
  if (oauthError && status !== 'error') {
    setStatus('error')
    setErrorMessage(oauthError)
  }

  async function handleSignIn() {
    setStatus('redirecting')
    setErrorMessage('')
    try {
      const url = await getOAuthUrl()
      // Navigate to Google OAuth — top-level navigation, no iframe
      window.location.href = url
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : 'ไม่สามารถเริ่ม OAuth ได้')
      setStatus('error')
    }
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
          <div className="flex justify-center">
            <Button
              onClick={handleSignIn}
              disabled={status === 'redirecting' || status === 'warming'}
              variant="outline"
              size="lg"
              className="gap-3"
            >
              {status === 'warming' ? (
                <>
                  <Building2 className="size-5 animate-pulse" />
                  กำลังเตรียมระบบ...
                </>
              ) : status === 'redirecting' ? (
                <>
                  <Building2 className="size-5 animate-pulse" />
                  กำลังเปลี่ยนเส้นทาง...
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" className="size-5">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  ลงชื่อเข้าใช้ด้วย Google
                </>
              )}
            </Button>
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
