import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

type ErrorBoundaryState = {
  error: Error | null;
};

class PageErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("The HPD Assistant page could not render.", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="page-error" role="alert">
        <p className="eyebrow">The page could not load</p>
        <h1>Refresh the page and try again.</h1>
        <p>
          The saved data is still safe. One part of the screen could not be
          shown. No official action was sent.
        </p>
        <button
          className="primary-button"
          type="button"
          onClick={() => window.location.reload()}
        >
          Refresh page
        </button>
        <details>
          <summary>Technical detail</summary>
          <code>
            {this.state.error.name}: {this.state.error.message}
          </code>
        </details>
      </main>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PageErrorBoundary>
      <App />
    </PageErrorBoundary>
  </StrictMode>,
);
