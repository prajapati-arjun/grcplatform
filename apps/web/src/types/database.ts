export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      activity_log: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity_code: string | null
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: unknown
          tenant_id: string
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity_code?: string | null
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: unknown
          tenant_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity_code?: string | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: unknown
          tenant_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      audit_frameworks: {
        Row: { audit_id: string; framework_id: string; id: string }
        Insert: { audit_id: string; framework_id: string; id?: string }
        Update: { audit_id?: string; framework_id?: string; id?: string }
        Relationships: []
      }
      audits: {
        Row: {
          code: string; created_at: string; description: string | null
          end_date: string | null; finding_count: number; id: string
          lead_auditor_id: string | null; metadata: Json | null
          progress: number; start_date: string | null; status: string
          tenant_id: string; title: string; type: string; updated_at: string
        }
        Insert: {
          code: string; created_at?: string; description?: string | null
          end_date?: string | null; finding_count?: number; id?: string
          lead_auditor_id?: string | null; metadata?: Json | null
          progress?: number; start_date?: string | null; status?: string
          tenant_id: string; title: string; type: string; updated_at?: string
        }
        Update: {
          code?: string; created_at?: string; description?: string | null
          end_date?: string | null; finding_count?: number; id?: string
          lead_auditor_id?: string | null; metadata?: Json | null
          progress?: number; start_date?: string | null; status?: string
          tenant_id?: string; title?: string; type?: string; updated_at?: string
        }
        Relationships: []
      }
      control_frameworks: {
        Row: { control_id: string; framework_id: string; id: string; requirement_ref: string | null }
        Insert: { control_id: string; framework_id: string; id?: string; requirement_ref?: string | null }
        Update: { control_id?: string; framework_id?: string; id?: string; requirement_ref?: string | null }
        Relationships: []
      }
      controls: {
        Row: {
          automation: string; category: string; code: string; created_at: string
          description: string | null; health_score: number; id: string
          implementation_notes: string | null; last_tested_at: string | null
          next_test_at: string | null; owner_id: string | null; status: string
          tenant_id: string; test_frequency: string | null; title: string; updated_at: string
        }
        Insert: {
          automation?: string; category: string; code: string; created_at?: string
          description?: string | null; health_score?: number; id?: string
          implementation_notes?: string | null; last_tested_at?: string | null
          next_test_at?: string | null; owner_id?: string | null; status?: string
          tenant_id: string; test_frequency?: string | null; title: string; updated_at?: string
        }
        Update: {
          automation?: string; category?: string; code?: string; created_at?: string
          description?: string | null; health_score?: number; id?: string
          implementation_notes?: string | null; last_tested_at?: string | null
          next_test_at?: string | null; owner_id?: string | null; status?: string
          tenant_id?: string; test_frequency?: string | null; title?: string; updated_at?: string
        }
        Relationships: []
      }
      evidence: {
        Row: {
          code: string; control_id: string | null; created_at: string
          description: string | null; file_name: string | null; file_size: number | null
          file_url: string | null; id: string; metadata: Json | null
          mime_type: string | null; review_notes: string | null
          reviewed_at: string | null; reviewed_by: string | null; status: string
          tenant_id: string; title: string; type: string; updated_at: string
          uploaded_by: string | null; valid_from: string | null
          valid_until: string | null; version: number
        }
        Insert: {
          code: string; control_id?: string | null; created_at?: string
          description?: string | null; file_name?: string | null; file_size?: number | null
          file_url?: string | null; id?: string; metadata?: Json | null
          mime_type?: string | null; review_notes?: string | null
          reviewed_at?: string | null; reviewed_by?: string | null; status?: string
          tenant_id: string; title: string; type: string; updated_at?: string
          uploaded_by?: string | null; valid_from?: string | null
          valid_until?: string | null; version?: number
        }
        Update: {
          code?: string; control_id?: string | null; created_at?: string
          description?: string | null; file_name?: string | null; file_size?: number | null
          file_url?: string | null; id?: string; metadata?: Json | null
          mime_type?: string | null; review_notes?: string | null
          reviewed_at?: string | null; reviewed_by?: string | null; status?: string
          tenant_id?: string; title?: string; type?: string; updated_at?: string
          uploaded_by?: string | null; valid_from?: string | null
          valid_until?: string | null; version?: number
        }
        Relationships: []
      }
      evidence_versions: {
        Row: {
          created_at: string; evidence_id: string; file_name: string
          file_size: number | null; file_url: string | null; id: string
          notes: string | null; uploaded_by: string | null; version: number
        }
        Insert: {
          created_at?: string; evidence_id: string; file_name: string
          file_size?: number | null; file_url?: string | null; id?: string
          notes?: string | null; uploaded_by?: string | null; version: number
        }
        Update: {
          created_at?: string; evidence_id?: string; file_name?: string
          file_size?: number | null; file_url?: string | null; id?: string
          notes?: string | null; uploaded_by?: string | null; version?: number
        }
        Relationships: []
      }
      exceptions: {
        Row: {
          approved_at: string | null; approved_by: string | null; code: string
          compensating_controls: string | null; control_id: string | null
          created_at: string; description: string | null; expiry_date: string | null
          id: string; justification: string | null; metadata: Json | null
          owner_id: string | null; risk_id: string | null; status: string
          tenant_id: string; title: string; type: string; updated_at: string
        }
        Insert: {
          approved_at?: string | null; approved_by?: string | null; code: string
          compensating_controls?: string | null; control_id?: string | null
          created_at?: string; description?: string | null; expiry_date?: string | null
          id?: string; justification?: string | null; metadata?: Json | null
          owner_id?: string | null; risk_id?: string | null; status?: string
          tenant_id: string; title: string; type: string; updated_at?: string
        }
        Update: {
          approved_at?: string | null; approved_by?: string | null; code?: string
          compensating_controls?: string | null; control_id?: string | null
          created_at?: string; description?: string | null; expiry_date?: string | null
          id?: string; justification?: string | null; metadata?: Json | null
          owner_id?: string | null; risk_id?: string | null; status?: string
          tenant_id?: string; title?: string; type?: string; updated_at?: string
        }
        Relationships: []
      }
      findings: {
        Row: {
          affected_resource: string | null; code: string; control_id: string | null
          created_at: string; description: string | null; due_date: string | null
          external_id: string | null; id: string; integration_id: string | null
          metadata: Json | null; owner_id: string | null; remediated_at: string | null
          remediation: string | null; severity: string; source: string; status: string
          tenant_id: string; title: string; updated_at: string
        }
        Insert: {
          affected_resource?: string | null; code: string; control_id?: string | null
          created_at?: string; description?: string | null; due_date?: string | null
          external_id?: string | null; id?: string; integration_id?: string | null
          metadata?: Json | null; owner_id?: string | null; remediated_at?: string | null
          remediation?: string | null; severity: string; source?: string; status?: string
          tenant_id: string; title: string; updated_at?: string
        }
        Update: {
          affected_resource?: string | null; code?: string; control_id?: string | null
          created_at?: string; description?: string | null; due_date?: string | null
          external_id?: string | null; id?: string; integration_id?: string | null
          metadata?: Json | null; owner_id?: string | null; remediated_at?: string | null
          remediation?: string | null; severity?: string; source?: string; status?: string
          tenant_id?: string; title?: string; updated_at?: string
        }
        Relationships: []
      }
      frameworks: {
        Row: {
          code: string; compliant: number; created_at: string; description: string | null
          gaps: number; id: string; name: string; partial: number; score: number
          status: string; tenant_id: string; total_requirements: number
          updated_at: string; version: string | null
        }
        Insert: {
          code: string; compliant?: number; created_at?: string; description?: string | null
          gaps?: number; id?: string; name: string; partial?: number; score?: number
          status?: string; tenant_id: string; total_requirements?: number
          updated_at?: string; version?: string | null
        }
        Update: {
          code?: string; compliant?: number; created_at?: string; description?: string | null
          gaps?: number; id?: string; name?: string; partial?: number; score?: number
          status?: string; tenant_id?: string; total_requirements?: number
          updated_at?: string; version?: string | null
        }
        Relationships: []
      }
      integration_assets: {
        Row: {
          compliance_status: string | null; configuration: Json | null
          discovered_at: string; external_id: string; id: string
          integration_id: string; linked_control_id: string | null; name: string
          region: string | null; resource_type: string; status: string | null
          tags: Json | null; updated_at: string
        }
        Insert: {
          compliance_status?: string | null; configuration?: Json | null
          discovered_at?: string; external_id: string; id?: string
          integration_id: string; linked_control_id?: string | null; name: string
          region?: string | null; resource_type: string; status?: string | null
          tags?: Json | null; updated_at?: string
        }
        Update: {
          compliance_status?: string | null; configuration?: Json | null
          discovered_at?: string; external_id?: string; id?: string
          integration_id?: string; linked_control_id?: string | null; name?: string
          region?: string | null; resource_type?: string; status?: string | null
          tags?: Json | null; updated_at?: string
        }
        Relationships: []
      }
      integrations: {
        Row: {
          asset_count: number; capabilities: string[] | null; config: Json
          created_at: string; created_by: string | null; finding_count: number
          id: string; last_sync_at: string | null; last_sync_status: string | null
          name: string; provider: string; status: string
          sync_schedule: string | null; tenant_id: string; updated_at: string
        }
        Insert: {
          asset_count?: number; capabilities?: string[] | null; config?: Json
          created_at?: string; created_by?: string | null; finding_count?: number
          id?: string; last_sync_at?: string | null; last_sync_status?: string | null
          name: string; provider: string; status?: string
          sync_schedule?: string | null; tenant_id: string; updated_at?: string
        }
        Update: {
          asset_count?: number; capabilities?: string[] | null; config?: Json
          created_at?: string; created_by?: string | null; finding_count?: number
          id?: string; last_sync_at?: string | null; last_sync_status?: string | null
          name?: string; provider?: string; status?: string
          sync_schedule?: string | null; tenant_id?: string; updated_at?: string
        }
        Relationships: []
      }
      risk_controls: {
        Row: { control_id: string; id: string; risk_id: string }
        Insert: { control_id: string; id?: string; risk_id: string }
        Update: { control_id?: string; id?: string; risk_id?: string }
        Relationships: []
      }
      risks: {
        Row: {
          category: string; code: string; created_at: string; description: string | null
          id: string; impact: number; inherent_score: number | null; likelihood: number
          metadata: Json | null; owner_id: string | null; residual_impact: number | null
          residual_likelihood: number | null; residual_score: number | null
          review_date: string | null; status: string; tenant_id: string; title: string
          treatment: string | null; updated_at: string
        }
        Insert: {
          category?: string; code: string; created_at?: string; description?: string | null
          id?: string; impact: number; likelihood: number
          metadata?: Json | null; owner_id?: string | null; residual_impact?: number | null
          residual_likelihood?: number | null; review_date?: string | null
          status?: string; tenant_id: string; title: string; treatment?: string | null
          updated_at?: string
        }
        Update: {
          category?: string; code?: string; created_at?: string; description?: string | null
          id?: string; impact?: number; likelihood?: number
          metadata?: Json | null; owner_id?: string | null; residual_impact?: number | null
          residual_likelihood?: number | null; review_date?: string | null
          status?: string; tenant_id?: string; title?: string; treatment?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sync_jobs: {
        Row: {
          assets_discovered: number | null; completed_at: string | null
          errors: Json | null; findings_discovered: number | null; id: string
          integration_id: string; metadata: Json | null; started_at: string; status: string
        }
        Insert: {
          assets_discovered?: number | null; completed_at?: string | null
          errors?: Json | null; findings_discovered?: number | null; id?: string
          integration_id: string; metadata?: Json | null; started_at?: string; status?: string
        }
        Update: {
          assets_discovered?: number | null; completed_at?: string | null
          errors?: Json | null; findings_discovered?: number | null; id?: string
          integration_id?: string; metadata?: Json | null; started_at?: string; status?: string
        }
        Relationships: []
      }
      tenants: {
        Row: {
          created_at: string; domain: string | null; id: string; name: string
          plan: string; settings: Json | null; slug: string; updated_at: string
        }
        Insert: {
          created_at?: string; domain?: string | null; id?: string; name: string
          plan?: string; settings?: Json | null; slug: string; updated_at?: string
        }
        Update: {
          created_at?: string; domain?: string | null; id?: string; name?: string
          plan?: string; settings?: Json | null; slug?: string; updated_at?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          avatar_url: string | null; created_at: string; department: string | null
          email: string; full_name: string; id: string; is_active: boolean
          last_login_at: string | null; role: string; tenant_id: string
          title: string | null; updated_at: string
        }
        Insert: {
          avatar_url?: string | null; created_at?: string; department?: string | null
          email: string; full_name: string; id?: string; is_active?: boolean
          last_login_at?: string | null; role?: string; tenant_id: string
          title?: string | null; updated_at?: string
        }
        Update: {
          avatar_url?: string | null; created_at?: string; department?: string | null
          email?: string; full_name?: string; id?: string; is_active?: boolean
          last_login_at?: string | null; role?: string; tenant_id?: string
          title?: string | null; updated_at?: string
        }
        Relationships: []
      }
      vendors: {
        Row: {
          category: string | null; certifications: string[] | null
          contract_end: string | null; contract_start: string | null
          created_at: string; data_classification: string | null; id: string
          metadata: Json | null; name: string; next_review: string | null
          owner_id: string | null; risk_score: number | null; risk_tier: string | null
          status: string; tenant_id: string; updated_at: string
        }
        Insert: {
          category?: string | null; certifications?: string[] | null
          contract_end?: string | null; contract_start?: string | null
          created_at?: string; data_classification?: string | null; id?: string
          metadata?: Json | null; name: string; next_review?: string | null
          owner_id?: string | null; risk_score?: number | null; risk_tier?: string | null
          status?: string; tenant_id: string; updated_at?: string
        }
        Update: {
          category?: string | null; certifications?: string[] | null
          contract_end?: string | null; contract_start?: string | null
          created_at?: string; data_classification?: string | null; id?: string
          metadata?: Json | null; name?: string; next_review?: string | null
          owner_id?: string | null; risk_score?: number | null; risk_tier?: string | null
          status?: string; tenant_id?: string; updated_at?: string
        }
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: { [_ in never]: never }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}

// Convenience types
export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];
export type InsertDto<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Insert'];
export type UpdateDto<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Update'];
