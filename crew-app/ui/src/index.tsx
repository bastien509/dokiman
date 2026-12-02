/**
 * Bundle entry (`ui.entry` = dist/index.mjs): the Kiro Crew AppHost lazy-imports this
 * module and renders its default export as the app's page.
 */
import { useAppApi } from '@kirocrew/app-sdk'
import { useMemo } from 'react'
import { deskApi } from './api'
import DeskPage from './DeskPage'

export default function DokimanDesk() {
  const api = useAppApi()
  const desk = useMemo(() => deskApi(api), [api])
  return <DeskPage desk={desk} />
}
