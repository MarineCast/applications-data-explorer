import { Component } from "react";
import type { ReactNode } from "react";

/** Keep shared navigation available when a page or its downloaded chunk fails. */
export default class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (this.state.failed) return <main className="panel" role="alert">
      <h1>This page could not open</h1>
      <p>Reload to retry, or choose another page from navigation.</p>
      <button onClick={() => window.location.reload()}>Reload page</button>
    </main>;
    return this.props.children;
  }
}
