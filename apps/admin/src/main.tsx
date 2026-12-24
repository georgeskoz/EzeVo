import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import './index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { isDemo } from './api'
import { App } from './App'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })

// In a preview, a booking made in the customer app shows here straight away.
if (isDemo) addEventListener('storage', () => queryClient.invalidateQueries())

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
