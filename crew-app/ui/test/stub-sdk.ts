/** Stand-in for `@kirocrew/app-sdk`, for the layout test only. */
import type { AppApi } from '@kirocrew/app-sdk'

export function activeLocale(): string {
  return 'en'
}
export function useAppApi(): AppApi {
  throw new Error('the layout harness passes a fake desk API instead')
}
