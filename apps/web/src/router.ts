import { createContext, useContext } from "react";

export interface Route {
  path: string;
  hash: string;
}
export const currentRoute = (): Route => ({ path: location.pathname, hash: location.hash.slice(1) });

export const RouterCtx = createContext<{ route: Route; go: (to: string) => void }>({ route: currentRoute(), go: () => undefined });
export const useRouter = () => useContext(RouterCtx);
