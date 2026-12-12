/**
 * Shown the moment a tab is tapped, while the server renders the page.
 *
 * Every page here is dynamic, and Next only prefetches a dynamic route up to its loading
 * boundary. Without one, tapping a tab did nothing visible until the whole page arrived.
 */
export default function Loading() {
  return (
    <div className="flex animate-pulse flex-col gap-4 p-4" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-32 rounded-md bg-muted" />
      <div className="h-28 rounded-md bg-muted" />
      <div className="h-20 rounded-md bg-muted" />
      <div className="h-20 rounded-md bg-muted" />
    </div>
  );
}
