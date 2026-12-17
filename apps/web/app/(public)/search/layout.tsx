// The search page reads the address in the browser, so the page itself is the same for everyone and is served
// from the cache. (It used to be built on the server for every visit.) loading.tsx is the wait screen around it.
export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
