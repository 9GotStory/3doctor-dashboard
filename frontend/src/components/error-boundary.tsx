import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

interface Props {
  children: ReactNode
  /** Optional custom fallback. Defaults to a Thai "retry" UI. */
  fallback?: ReactNode
}
interface State {
  hasError: boolean
  error?: Error
}

/**
 * ChunkErrorBoundary — catches errors thrown by lazy-loaded components
 * (most commonly: dynamic import() rejection when a JS chunk fails to fetch).
 *
 * Canonical pattern per React docs:
 *   <ErrorBoundary fallback={...}>
 *     <Suspense fallback={...}>
 *       <LazyComponent />
 *     </Suspense>
 *   </ErrorBoundary>
 *
 * Without this, a failed chunk fetch propagates up and crashes the whole app
 * (white screen) because Suspense only handles PENDING state, not errors.
 *
 * Recovery: full page reload — the browser re-fetches chunks fresh. Partial
 * reset isn't safe because the failed chunk URL may be stale after deploy.
 */
export class ChunkErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ChunkErrorBoundary caught:', error, info)
  }

  handleReload = () => {
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback
      return (
        <div className="p-8 text-center space-y-3">
          <p className="text-muted-foreground">
            โหลดส่วนของหน้าไม่สำเร็จ
          </p>
          <p className="text-xs text-muted-foreground/70">
            {this.state.error?.message ?? 'อาจเกิดจากการเชื่อมต่อขัดข้อง'}
          </p>
          <Button onClick={this.handleReload} size="sm">
            ลองใหม่อีกครั้ง
          </Button>
        </div>
      )
    }
    return this.props.children
  }
}
