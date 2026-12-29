import { Hub } from './hub/Hub.tsx'
import { findTool } from './tools/registry.ts'

export default function App() {
  return <Hub tool={findTool(location.pathname)} />
}
