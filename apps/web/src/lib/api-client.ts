import axios, {
  type AxiosInstance,
  type AxiosResponse,
  type AxiosError,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { ApiError, AuthTokens } from '@/types/api';

// ── Constants ────────────────────────────────────────────────

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? '/api/v1';
const ACCESS_TOKEN_KEY = 'grc_access_token';
const REFRESH_TOKEN_KEY = 'grc_refresh_token';

// ── Token Storage ────────────────────────────────────────────

export const tokenStorage = {
  getAccessToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  },

  getRefreshToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  },

  setTokens(tokens: AuthTokens): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
    // Also set cookie for middleware-based route protection
    document.cookie = `grc_access_token=${tokens.accessToken}; path=/; max-age=${tokens.expiresIn}; SameSite=Lax`;
  },

  clearTokens(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    // Clear the cookie as well
    document.cookie = 'grc_access_token=; path=/; max-age=0; SameSite=Lax';
  },
};

// ── Axios Instance ───────────────────────────────────────────

const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// ── Request Interceptor ──────────────────────────────────────

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = tokenStorage.getAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Add request ID for tracing
    config.headers['X-Request-ID'] = crypto.randomUUID();

    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

// ── Refresh Token Logic ──────────────────────────────────────

let isRefreshing = false;
let refreshSubscribers: Array<(token: string) => void> = [];

function onTokenRefreshed(token: string): void {
  refreshSubscribers.forEach((cb) => cb(token));
  refreshSubscribers = [];
}

function addRefreshSubscriber(cb: (token: string) => void): void {
  refreshSubscribers.push(cb);
}

// ── Response Interceptor ─────────────────────────────────────

apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    return response;
  },
  async (error: AxiosError<ApiError>) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Handle 401 — token expired
    if (error.response?.status === 401 && !originalRequest._retry) {
      const refreshToken = tokenStorage.getRefreshToken();

      if (!refreshToken) {
        tokenStorage.clearTokens();
        if (typeof window !== 'undefined') {
          window.location.href = '/login';
        }
        return Promise.reject(createApiError(error));
      }

      if (isRefreshing) {
        return new Promise((resolve) => {
          addRefreshSubscriber((token: string) => {
            if (originalRequest.headers) {
              originalRequest.headers.Authorization = `Bearer ${token}`;
            }
            resolve(apiClient(originalRequest));
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const response = await axios.post<{ data: AuthTokens }>(
          `${API_BASE_URL}/auth/refresh`,
          { refreshToken }
        );

        const tokens = response.data.data;
        tokenStorage.setTokens(tokens);
        isRefreshing = false;
        onTokenRefreshed(tokens.accessToken);

        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${tokens.accessToken}`;
        }

        return apiClient(originalRequest);
      } catch {
        isRefreshing = false;
        tokenStorage.clearTokens();
        if (typeof window !== 'undefined') {
          window.location.href = '/login';
        }
        return Promise.reject(createApiError(error));
      }
    }

    // Handle 403 — forbidden
    if (error.response?.status === 403) {
      // Could emit an event or redirect
      console.warn('[API] Forbidden:', error.response.data?.message);
    }

    // Handle 503 — service unavailable
    if (error.response?.status === 503) {
      console.error('[API] Service unavailable');
    }

    return Promise.reject(createApiError(error));
  }
);

// ── Error Normalization ──────────────────────────────────────

function createApiError(error: AxiosError<ApiError>): ApiError {
  const response = error.response;

  if (response?.data) {
    // The NestJS TransformInterceptor wraps error responses as
    //   { success:false, error:{ code, message }, timestamp, requestId }
    // but a handful of older handlers still ship the flat
    //   { message, code } shape. Support both so UI surfaces the real
    //   message instead of "An unexpected error occurred".
    const data = response.data as ApiError & {
      error?: { code?: string; message?: string; details?: unknown };
    };
    const envelopeMessage = data.error?.message;
    const envelopeCode = data.error?.code;
    return {
      message:
        envelopeMessage ??
        data.message ??
        'An unexpected error occurred',
      code: envelopeCode ?? data.code ?? 'UNKNOWN_ERROR',
      statusCode: response.status ?? 500,
      details: (data.error?.details ?? data.details) as
        | Record<string, string[]>
        | undefined,
    };
  }

  if (error.code === 'ECONNABORTED') {
    return {
      message: 'Request timed out. Please try again.',
      code: 'REQUEST_TIMEOUT',
      statusCode: 408,
    };
  }

  if (!error.response) {
    return {
      message: 'Network error. Please check your connection.',
      code: 'NETWORK_ERROR',
      statusCode: 0,
    };
  }

  return {
    message: error.message ?? 'An unexpected error occurred',
    code: 'UNKNOWN_ERROR',
    statusCode: error.response?.status ?? 500,
  };
}

// ── Helper Methods ───────────────────────────────────────────

export const api = {
  get<T>(url: string, params?: Record<string, unknown>): Promise<AxiosResponse<T>> {
    return apiClient.get<T>(url, { params });
  },

  post<T, D = unknown>(url: string, data?: D): Promise<AxiosResponse<T>> {
    return apiClient.post<T>(url, data);
  },

  put<T, D = unknown>(url: string, data?: D): Promise<AxiosResponse<T>> {
    return apiClient.put<T>(url, data);
  },

  patch<T, D = unknown>(url: string, data?: D): Promise<AxiosResponse<T>> {
    return apiClient.patch<T>(url, data);
  },

  delete<T, D = unknown>(url: string, data?: D): Promise<AxiosResponse<T>> {
    return apiClient.delete<T>(url, { data });
  },

  upload<T>(url: string, formData: FormData, onProgress?: (progress: number) => void): Promise<AxiosResponse<T>> {
    return apiClient.post<T>(url, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(progress);
        }
      },
    });
  },
};

export default apiClient;
