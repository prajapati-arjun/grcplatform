-- Add SonarQube + Jenkins as integration providers (ASPM ingestion).
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'SONARQUBE';
ALTER TYPE "integration_provider" ADD VALUE IF NOT EXISTS 'JENKINS';
