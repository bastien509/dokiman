/**
 * The host modules this bundle imports. They are not on npm: the Kiro Crew dashboard's
 * import map serves them at runtime, so vite.config.ts keeps them external. Only the
 * names this page uses are declared: the ones in the `kirocrew app init --ui` scaffold
 * (useAppApi, Card, CardTitle, PageHeader) plus activeLocale and Btn, which the
 * installed file-explorer app also imports.
 */
declare module '@kirocrew/app-sdk' {
  export interface AppApi {
    request<T = unknown>(path: string, init?: RequestInit): Promise<T>
    get<T = unknown>(path: string, init?: RequestInit): Promise<T>
  }
  export function useAppApi(): AppApi
  export function activeLocale(): string
}

declare module '@kirocrew/app-sdk/ui' {
  import type { ButtonHTMLAttributes, ComponentType, ForwardRefExoticComponent, ReactNode, RefAttributes } from 'react'
  export const Card: ComponentType<{ children?: ReactNode; className?: string }>
  export const CardTitle: ComponentType<{ children?: ReactNode }>
  export const PageHeader: ComponentType<{ title: string; subtitle?: string }>
  export const Btn: ForwardRefExoticComponent<
    ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean; primary?: boolean } & RefAttributes<HTMLButtonElement>
  >
}
