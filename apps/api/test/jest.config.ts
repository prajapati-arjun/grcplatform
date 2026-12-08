import type { Config } from 'jest';
import { pathsToModuleNameMapper } from 'ts-jest';
import { compilerOptions } from '../tsconfig.json';

/**
 * Secureline GRC API — Jest Configuration
 *
 * This configuration supports two test profiles:
 *   1. Unit tests   — fast, mocked dependencies, run by default
 *   2. Integration  — requires live PostgreSQL + Redis (run in CI or locally via docker-compose)
 *
 * Usage:
 *   pnpm test                         # Unit tests only
 *   pnpm test:cov                     # Unit tests with coverage
 *   pnpm test:e2e                     # Integration/E2E tests
 *   pnpm test --testPathPattern=auth  # Specific test file(s)
 */

const baseConfig: Config = {
  // ── Module resolution ───────────────────────────────────────────────────
  moduleFileExtensions: ['js', 'json', 'ts'],
  moduleNameMapper: {
    // Resolve TypeScript path aliases (@app/*, @common/*, etc.)
    ...(compilerOptions?.paths
      ? pathsToModuleNameMapper(compilerOptions.paths, { prefix: '<rootDir>/../' })
      : {}),
  },

  // ── Transforms ──────────────────────────────────────────────────────────
  transform: {
    '^.+\\.(t|j)s$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/../tsconfig.json',
        diagnostics: {
          // Only emit type errors as warnings during tests — not build-blocking
          warnOnly: false,
          // Exclude generated Prisma client from type checking
          pathRegex: /^(?!.*\.prisma).*\.ts$/,
        },
      },
    ],
  },

  // ── Test environment ────────────────────────────────────────────────────
  testEnvironment: 'node',

  // ── Roots ───────────────────────────────────────────────────────────────
  rootDir: '.',

  // ── Reporters ───────────────────────────────────────────────────────────
  reporters: [
    'default',
    ...(process.env.CI
      ? [
          [
            'jest-junit',
            {
              outputDirectory: '<rootDir>/test-results',
              outputName: 'junit.xml',
              suiteName: 'Secureline GRC API Tests',
              classNameTemplate: '{classname}',
              titleTemplate: '{title}',
              ancestorSeparator: ' › ',
            },
          ] as [string, Record<string, unknown>],
        ]
      : []),
  ],

  // ── Globals ─────────────────────────────────────────────────────────────
  globals: {
    'ts-jest': {
      isolatedModules: true, // Faster compilation — skips full type checking
    },
  },
};

const config: Config = {
  ...baseConfig,

  projects: [
    // ── Project 1: Unit Tests ──────────────────────────────────────────────
    {
      ...baseConfig,
      displayName: 'unit',
      testMatch: [
        '<rootDir>/../src/**/*.spec.ts',
        '<rootDir>/unit/**/*.spec.ts',
      ],
      testPathIgnorePatterns: [
        '/node_modules/',
        '<rootDir>/integration/',
        '\\.e2e-spec\\.ts$',
      ],
      setupFilesAfterFramework: ['<rootDir>/setup/unit.setup.ts'],
      collectCoverageFrom: [
        '<rootDir>/../src/**/*.ts',
        '!<rootDir>/../src/**/*.module.ts',
        '!<rootDir>/../src/**/*.dto.ts',
        '!<rootDir>/../src/main.ts',
        '!<rootDir>/../src/**/*.interface.ts',
        '!<rootDir>/../src/**/__mocks__/**',
        '!<rootDir>/../src/database/migrations/**',
      ],
      coverageDirectory: '<rootDir>/../coverage/unit',
      coverageReporters: ['text', 'text-summary', 'lcov', 'html', 'json-summary'],
      coverageThresholds: {
        global: {
          statements: 80,
          branches: 75,
          functions: 80,
          lines: 80,
        },
        // Critical path modules must maintain 100% function coverage
        '<rootDir>/../src/modules/auth/strategies/**': {
          functions: 100,
          statements: 95,
        },
        '<rootDir>/../src/common/guards/**': {
          functions: 100,
          statements: 95,
        },
        '<rootDir>/../src/common/interceptors/tenant.interceptor.ts': {
          functions: 100,
          branches: 100,
        },
      },
      // Automatically reset mocks between tests to prevent leakage
      clearMocks: true,
      resetMocks: true,
      restoreMocks: true,
      // Timeout: unit tests should be fast
      testTimeout: 5000,
    },

    // ── Project 2: Integration / E2E Tests ────────────────────────────────
    {
      ...baseConfig,
      displayName: 'integration',
      testMatch: [
        '<rootDir>/integration/**/*.e2e-spec.ts',
        '<rootDir>/integration/**/*.int-spec.ts',
      ],
      setupFilesAfterFramework: ['<rootDir>/setup/integration.setup.ts'],
      // Integration tests need more time for DB operations
      testTimeout: 30000,
      // Run integration tests serially to avoid DB contention
      maxWorkers: 1,
      // No coverage collection for integration tests — measured separately
      collectCoverage: false,
      globalSetup: '<rootDir>/setup/global-setup.ts',
      globalTeardown: '<rootDir>/setup/global-teardown.ts',
    },
  ],

  // ── Coverage (aggregated across all projects when running with --coverage) ─
  collectCoverage: false, // Set via CLI flag: pnpm test:cov
  coverageDirectory: '<rootDir>/../coverage',
  coverageReporters: ['text-summary', 'lcov', 'json-summary'],
};

export default config;
