import type { AuthUser } from "./api";

/** Return the primary landing route for an authenticated user based on portal_type. */
export function getDefaultRouteForUser(user: Pick<AuthUser, "portal_type">): string {
  if (user.portal_type === "staff") {
    return "/admin/dashboard";
  }
  if (user.portal_type === "candidate") {
    return "/portal";
  }
  return "/";
}

function isSafeInternalPath(path: string | null | undefined): path is string {
  return Boolean(path && path.startsWith("/") && !path.startsWith("//"));
}

/**
 * Determine where a user should navigate after signing in or registering.
 * Returns null when the user should remain on the current route.
 */
export function resolvePostAuthRedirect(
  user: Pick<AuthUser, "portal_type">,
  currentPathname: string,
  nextParam?: string | null
): string | null {
  if (isSafeInternalPath(nextParam)) {
    if (nextParam.startsWith("/admin") && user.portal_type !== "staff") {
      return getDefaultRouteForUser(user);
    }
    if (nextParam.startsWith("/portal") && user.portal_type !== "candidate") {
      return getDefaultRouteForUser(user);
    }
    if (nextParam !== "/login" && nextParam !== "/register") {
      return nextParam;
    }
  }

  if (user.portal_type === "staff") {
    if (currentPathname === "/admin" || currentPathname.startsWith("/admin/")) {
      return null;
    }
    return "/admin/dashboard";
  }

  if (user.portal_type === "candidate") {
    if (
      currentPathname === "/" ||
      currentPathname === "/login" ||
      currentPathname === "/register" ||
      currentPathname === "/portal" ||
      currentPathname === "/admin" ||
      currentPathname.startsWith("/admin/")
    ) {
      return "/portal";
    }
    return null;
  }

  return currentPathname === "/login" || currentPathname === "/register" ? "/" : null;
}
