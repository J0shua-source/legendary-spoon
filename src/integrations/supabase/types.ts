export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      agent_communications: {
        Row: {
          content: Json | null
          created_at: string
          from_agent: string
          id: string
          message_type: string | null
          session_id: string
          to_agent: string
        }
        Insert: {
          content?: Json | null
          created_at?: string
          from_agent: string
          id?: string
          message_type?: string | null
          session_id: string
          to_agent: string
        }
        Update: {
          content?: Json | null
          created_at?: string
          from_agent?: string
          id?: string
          message_type?: string | null
          session_id?: string
          to_agent?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_communications_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "agent_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_performance: {
        Row: {
          accuracy_score: number | null
          agent_type: string
          created_at: string
          id: string
          notes: string | null
          session_id: string | null
          user_feedback: number | null
        }
        Insert: {
          accuracy_score?: number | null
          agent_type: string
          created_at?: string
          id?: string
          notes?: string | null
          session_id?: string | null
          user_feedback?: number | null
        }
        Update: {
          accuracy_score?: number | null
          agent_type?: string
          created_at?: string
          id?: string
          notes?: string | null
          session_id?: string | null
          user_feedback?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_performance_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "agent_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_sessions: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          mode: string
          prompt: string
          status: string
          user_id: string | null
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          mode: string
          prompt: string
          status?: string
          user_id?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          mode?: string
          prompt?: string
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      agent_tasks: {
        Row: {
          agent_type: string
          completed_at: string | null
          confidence_score: number | null
          created_at: string
          id: string
          input_data: Json | null
          output_data: Json | null
          reasoning: string | null
          session_id: string
          started_at: string | null
          status: string
        }
        Insert: {
          agent_type: string
          completed_at?: string | null
          confidence_score?: number | null
          created_at?: string
          id?: string
          input_data?: Json | null
          output_data?: Json | null
          reasoning?: string | null
          session_id: string
          started_at?: string | null
          status?: string
        }
        Update: {
          agent_type?: string
          completed_at?: string | null
          confidence_score?: number | null
          created_at?: string
          id?: string
          input_data?: Json | null
          output_data?: Json | null
          reasoning?: string | null
          session_id?: string
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_tasks_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "agent_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolio_outputs: {
        Row: {
          agent_consensus: Json | null
          created_at: string
          description: string | null
          diversification: Json | null
          expected_return: string | null
          holdings: Json | null
          id: string
          portfolio_name: string | null
          risk_profile: string | null
          session_id: string
          total_value: number | null
        }
        Insert: {
          agent_consensus?: Json | null
          created_at?: string
          description?: string | null
          diversification?: Json | null
          expected_return?: string | null
          holdings?: Json | null
          id?: string
          portfolio_name?: string | null
          risk_profile?: string | null
          session_id: string
          total_value?: number | null
        }
        Update: {
          agent_consensus?: Json | null
          created_at?: string
          description?: string | null
          diversification?: Json | null
          expected_return?: string | null
          holdings?: Json | null
          id?: string
          portfolio_name?: string | null
          risk_profile?: string | null
          session_id?: string
          total_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_outputs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "agent_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      strategy_outputs: {
        Row: {
          agent_consensus: Json | null
          chart_data: Json | null
          code_files: Json | null
          created_at: string
          description: string | null
          id: string
          metrics: Json | null
          risk_assessment: Json | null
          session_id: string
          signals: Json | null
          strategy_name: string | null
        }
        Insert: {
          agent_consensus?: Json | null
          chart_data?: Json | null
          code_files?: Json | null
          created_at?: string
          description?: string | null
          id?: string
          metrics?: Json | null
          risk_assessment?: Json | null
          session_id: string
          signals?: Json | null
          strategy_name?: string | null
        }
        Update: {
          agent_consensus?: Json | null
          chart_data?: Json | null
          code_files?: Json | null
          created_at?: string
          description?: string | null
          id?: string
          metrics?: Json | null
          risk_assessment?: Json | null
          session_id?: string
          signals?: Json | null
          strategy_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "strategy_outputs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "agent_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
