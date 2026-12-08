'use client';

// ============================================================
// TanStack Query Client Provider
// ============================================================
//
// Centralized query client configuration. Imported by the root
// Providers component in app/providers.tsx.

import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// ── Query Client Factory ─────────────────────────────────────

function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,           // 5 minutes
        gcTime: 10 * 60 * 1000,             // 10 minutes
        retry: (failureCount, error) => {
          // Don't retry on 4xx errors except 429 (rate limit)
          if (error && typeof error === 'object' && 'statusCode' in error) {
            const statusCode = (error as { statusCode: number }).statusCode;
            if (statusCode >= 400 && statusCode < 500 && statusCode !== 429) {
              return false;
            }
          }
          return failureCount < 1;
        },
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') {
    // Server: always create a new client to avoid cross-request leaks
    return makeQueryClient();
  }
  // Browser: reuse the same singleton client
  if (!browserQueryClient) {
    browserQueryClient = makeQueryClient();
  }
  return browserQueryClient;
}

// ── Provider Component ───────────────────────────────────────

interface QueryProviderProps {
  children: React.ReactNode;
}

export function QueryProvider({ children }: QueryProviderProps) {
  const [queryClient] = useState(() => getQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}
