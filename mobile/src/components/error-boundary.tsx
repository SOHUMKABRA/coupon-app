import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Contains a failure to one part of a screen: if anything inside throws while rendering,
 * the fallback is shown instead and the rest of the app keeps working.
 * (React only supports error boundaries as class components.)
 */
export class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode; name: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn(`${this.props.name} failed and was hidden`, error, info.componentStack);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
