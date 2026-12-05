import { Component, type ErrorInfo, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button, EmptyState, Page } from './ui'

interface Props { children: ReactNode; /** When this changes (for example the route), a shown error is cleared. */ resetKey?: string }
interface State { failed: boolean; key?: string }

/** Keeps one broken page from blanking the whole site: the header and menu stay, the page shows a way out. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MYTHIQ page error', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Page>
        <div role="alert">
          <EmptyState
            icon={<TriangleAlert size={26} aria-hidden />}
            title="Something went wrong on this page"
            text="Your progress is safe on this device. Reload to try again, or go back home."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" onClick={() => window.location.reload()}>Reload</Button>
                <Button type="button" variant="outline" onClick={() => { window.location.hash = '/' }}>Back home</Button>
              </div>
            }
          />
        </div>
      </Page>
    )
  }
}
