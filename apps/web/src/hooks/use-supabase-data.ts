'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';

// ── Tenant ID (single-tenant for now) ────────────────────────
const TENANT_ID = 'a1b2c3d4-0000-0000-0000-000000000001';

// ── Query Keys ───────────────────────────────────────────────
export const dbKeys = {
  controls: ['db', 'controls'] as const,
  findings: ['db', 'findings'] as const,
  risks: ['db', 'risks'] as const,
  evidence: ['db', 'evidence'] as const,
  audits: ['db', 'audits'] as const,
  exceptions: ['db', 'exceptions'] as const,
  frameworks: ['db', 'frameworks'] as const,
  vendors: ['db', 'vendors'] as const,
  integrations: ['db', 'integrations'] as const,
  assets: (integrationId: string) => ['db', 'assets', integrationId] as const,
  users: ['db', 'users'] as const,
  activityLog: ['db', 'activity_log'] as const,
  dashboard: ['db', 'dashboard'] as const,
};

// ── Controls ─────────────────────────────────────────────────
export function useDBControls() {
  return useQuery({
    queryKey: dbKeys.controls,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('controls')
        .select('*, owner:users!controls_owner_id_fkey(full_name, email)')
        .eq('tenant_id', TENANT_ID)
        .order('code');
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Findings ─────────────────────────────────────────────────
export function useDBFindings() {
  return useQuery({
    queryKey: dbKeys.findings,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('findings')
        .select('*, owner:users!findings_owner_id_fkey(full_name, email)')
        .eq('tenant_id', TENANT_ID)
        .order('severity', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Risks ────────────────────────────────────────────────────
export function useDBRisks() {
  return useQuery({
    queryKey: dbKeys.risks,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('risks')
        .select('*, owner:users!risks_owner_id_fkey(full_name, email)')
        .eq('tenant_id', TENANT_ID)
        .order('inherent_score', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Evidence ─────────────────────────────────────────────────
export function useDBEvidence() {
  return useQuery({
    queryKey: dbKeys.evidence,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('evidence')
        .select('*, uploader:users!evidence_uploaded_by_fkey(full_name, email)')
        .eq('tenant_id', TENANT_ID)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Audits ───────────────────────────────────────────────────
export function useDBaudits() {
  return useQuery({
    queryKey: dbKeys.audits,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('audits')
        .select('*, lead_auditor:users!audits_lead_auditor_id_fkey(full_name, email)')
        .eq('tenant_id', TENANT_ID)
        .order('start_date', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Exceptions ───────────────────────────────────────────────
export function useDBExceptions() {
  return useQuery({
    queryKey: dbKeys.exceptions,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exceptions')
        .select('*, owner:users!exceptions_owner_id_fkey(full_name, email), approver:users!exceptions_approved_by_fkey(full_name)')
        .eq('tenant_id', TENANT_ID)
        .order('expiry_date', { ascending: true });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Frameworks ───────────────────────────────────────────────
export function useDBFrameworks() {
  return useQuery({
    queryKey: dbKeys.frameworks,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('frameworks')
        .select('*')
        .eq('tenant_id', TENANT_ID)
        .order('score', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Vendors ──────────────────────────────────────────────────
export function useDBVendors() {
  return useQuery({
    queryKey: dbKeys.vendors,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('vendors')
        .select('*, owner:users!vendors_owner_id_fkey(full_name, email)')
        .eq('tenant_id', TENANT_ID)
        .order('risk_score', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Integrations ─────────────────────────────────────────────
export function useDBIntegrations() {
  return useQuery({
    queryKey: dbKeys.integrations,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('integrations')
        .select('*')
        .eq('tenant_id', TENANT_ID);
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

// ── Integration Assets ──────────────────────────────────────
export function useDBAssets(integrationId: string) {
  return useQuery({
    queryKey: dbKeys.assets(integrationId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('integration_assets')
        .select('*')
        .eq('integration_id', integrationId)
        .order('resource_type');
      if (error) throw error;
      return data;
    },
    enabled: Boolean(integrationId),
    staleTime: 60_000,
  });
}

// ── Users ────────────────────────────────────────────────────
export function useDBUsers() {
  return useQuery({
    queryKey: dbKeys.users,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('tenant_id', TENANT_ID)
        .order('full_name');
      if (error) throw error;
      return data;
    },
    staleTime: 120_000,
  });
}

// ── Activity Log ─────────────────────────────────────────────
export function useDBActivityLog(limit = 20) {
  return useQuery({
    queryKey: [...dbKeys.activityLog, limit],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('activity_log')
        .select('*, user:users!activity_log_user_id_fkey(full_name, email)')
        .eq('tenant_id', TENANT_ID)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data;
    },
    staleTime: 15_000,
  });
}

// ── Dashboard Metrics (computed) ─────────────────────────────
export function useDBDashboardMetrics() {
  return useQuery({
    queryKey: dbKeys.dashboard,
    queryFn: async () => {
      const [controlsRes, findingsRes, risksRes, evidenceRes, frameworksRes] = await Promise.all([
        supabase.from('controls').select('health_score, status').eq('tenant_id', TENANT_ID),
        supabase.from('findings').select('severity, status').eq('tenant_id', TENANT_ID),
        supabase.from('risks').select('status, inherent_score, residual_score').eq('tenant_id', TENANT_ID),
        supabase.from('evidence').select('status').eq('tenant_id', TENANT_ID),
        supabase.from('frameworks').select('code, name, score, compliant, partial, gaps, total_requirements').eq('tenant_id', TENANT_ID),
      ]);

      const controls = controlsRes.data ?? [];
      const findings = findingsRes.data ?? [];
      const risks = risksRes.data ?? [];
      const evidence = evidenceRes.data ?? [];
      const frameworks = frameworksRes.data ?? [];

      const avgScore = frameworks.length > 0
        ? frameworks.reduce((sum, f) => sum + f.score, 0) / frameworks.length
        : 0;

      const openFindings = findings.filter(f => f.status === 'open' || f.status === 'in_progress');
      const activeRisks = risks.filter(r => r.status === 'open' || r.status === 'mitigating');
      const pendingEvidence = evidence.filter(e => e.status === 'pending_review');

      return {
        complianceScore: Math.round(avgScore * 10) / 10,
        openFindings: openFindings.length,
        criticalFindings: findings.filter(f => f.severity === 'critical' && f.status !== 'remediated' && f.status !== 'closed').length,
        highFindings: findings.filter(f => f.severity === 'high' && f.status !== 'remediated' && f.status !== 'closed').length,
        activeRisks: activeRisks.length,
        pendingEvidence: pendingEvidence.length,
        totalControls: controls.length,
        healthyControls: controls.filter(c => c.health_score >= 70).length,
        frameworks: frameworks.map(f => ({
          code: f.code,
          name: f.name,
          score: f.score,
          compliant: f.compliant,
          partial: f.partial,
          gaps: f.gaps,
          total: f.total_requirements,
        })),
        findingsBySeverity: {
          critical: findings.filter(f => f.severity === 'critical').length,
          high: findings.filter(f => f.severity === 'high').length,
          medium: findings.filter(f => f.severity === 'medium').length,
          low: findings.filter(f => f.severity === 'low').length,
        },
      };
    },
    staleTime: 30_000,
  });
}

// ── Mutations ────────────────────────────────────────────────

export function useUpdateFindingStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase
        .from('findings')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dbKeys.findings });
      queryClient.invalidateQueries({ queryKey: dbKeys.dashboard });
    },
  });
}

export function useUpdateControlHealth() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, health_score }: { id: string; health_score: number }) => {
      const { error } = await supabase
        .from('controls')
        .update({ health_score, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dbKeys.controls });
      queryClient.invalidateQueries({ queryKey: dbKeys.dashboard });
    },
  });
}

export function useUpdateRiskStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase
        .from('risks')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dbKeys.risks });
      queryClient.invalidateQueries({ queryKey: dbKeys.dashboard });
    },
  });
}

export function useUpdateEvidenceStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, review_notes }: { id: string; status: string; review_notes?: string }) => {
      const { error } = await supabase
        .from('evidence')
        .update({
          status,
          review_notes,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dbKeys.evidence });
    },
  });
}
