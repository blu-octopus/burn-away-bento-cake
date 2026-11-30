import type { Metadata } from 'next'
import SentList from './SentList'

export const metadata: Metadata = { title: 'my cakes · operation: secret cake', robots: { index: false } }

export default function Page() {
  return <SentList />
}
