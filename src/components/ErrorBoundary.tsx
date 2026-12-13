import { Component, type ReactNode } from 'react';

/** Łapie błąd w jednym panelu, żeby nie wyłączał całej aplikacji. */
export class ErrorBoundary extends Component<{ children: ReactNode; name: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(`[${this.props.name}]`, error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel">
        <div className="card col" style={{ gap: 8 }}>
          <b>Coś poszło nie tak w panelu „{this.props.name}”.</b>
          <div className="small muted">{this.state.error.message}</div>
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => this.setState({ error: null })}>Spróbuj ponownie</button>
        </div>
      </div>
    );
  }
}
