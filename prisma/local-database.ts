const LOCAL_HOSTS = ["127.0.0.1", "localhost"];
const CONNECTION_OVERRIDES = ["host", "hostaddr", "port", "user", "password"];

/**
 * Parses a database URL and throws unless it points at this machine. The seed
 * scripts delete rows, so they call this before opening a connection.
 */
export function requireLocalDatabaseUrl(raw: string | undefined, script: string): URL {
  let url: URL;
  try {
    url = new URL(raw?.trim() ?? "");
  } catch {
    throw new Error(`${script}: DATABASE_URL is missing or not a URL.`);
  }
  // pg lets query parameters override the URL's host, port and login
  // (`...@localhost/db?host=prod`), so the hostname alone proves nothing.
  const overrides = CONNECTION_OVERRIDES.filter((name) => url.searchParams.has(name));
  if (overrides.length > 0) {
    throw new Error(
      `${script}: refusing a DATABASE_URL that sets ${overrides.join(", ")} as a query parameter.`,
    );
  }
  if (!LOCAL_HOSTS.includes(url.hostname)) {
    throw new Error(
      `${script}: refusing to run against ${url.hostname}${url.pathname}. Only a database on localhost or 127.0.0.1 is allowed.`,
    );
  }
  return url;
}
