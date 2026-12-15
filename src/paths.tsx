import { createContext, useContext, useCallback, type ReactNode } from "react";
import {
  Link as RouterLink,
  NavLink as RouterNavLink,
  Navigate as RouterNavigate,
  useNavigate as useRouterNavigate,
  type LinkProps,
  type NavLinkProps,
  type NavigateProps,
} from "react-router-dom";

const BaseContext = createContext("");

export function PathBase({ base, children }: { base: string; children: ReactNode }) {
  return <BaseContext.Provider value={base}>{children}</BaseContext.Provider>;
}

export function useBase(): string {
  return useContext(BaseContext);
}

function prefix(base: string, to: LinkProps["to"]): LinkProps["to"] {
  if (!base) return to;
  if (typeof to === "string") {
    if (!to.startsWith("/") || to.startsWith(`${base}/`) || to === base) return to;
    return `${base}${to}`;
  }
  if (to && typeof to === "object" && "pathname" in to && typeof to.pathname === "string" && to.pathname.startsWith("/")) {
    return { ...to, pathname: `${base}${to.pathname}` };
  }
  return to;
}

export function Link({ to, ...props }: LinkProps) {
  return <RouterLink to={prefix(useBase(), to)} {...props} />;
}

export function NavLink({ to, ...props }: NavLinkProps) {
  return <RouterNavLink to={prefix(useBase(), to)} {...props} />;
}

export function Navigate({ to, ...props }: NavigateProps) {
  return <RouterNavigate to={prefix(useBase(), to)} {...props} />;
}

export function useNavigate() {
  const navigate = useRouterNavigate();
  const base = useBase();
  return useCallback((to: string | number, options?: { replace?: boolean }) => {
    if (typeof to === "number") return navigate(to);
    return navigate(prefix(base, to) as string, options);
  }, [navigate, base]);
}
