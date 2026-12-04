import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PageBoundary from "./PageBoundary";
it("contains a page render failure and recovers when navigation changes the boundary key", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  function Broken(): never { throw new Error("Page failed"); }
  try {
    const view = render(<><nav>Navigation</nav><PageBoundary key="broken"><Broken /></PageBoundary></>);
    expect(screen.getByRole("alert")).toHaveTextContent("This page could not open");
    expect(screen.getByRole("navigation")).toHaveTextContent("Navigation");
    view.rerender(<><nav>Navigation</nav><PageBoundary key="healthy"><main>Healthy page</main></PageBoundary></>);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Healthy page");
  } finally { log.mockRestore(); }
});
