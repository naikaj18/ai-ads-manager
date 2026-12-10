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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ads: {
        Row: {
          angle: NonNullable<Json>
          campaign_id: string
          created_at: string
          id: string
          product_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          angle: NonNullable<Json>
          campaign_id: string
          created_at?: string
          id?: string
          product_id?: string | null
          workspace_id?: string
        }
        Update: {
          angle?: NonNullable<Json>
          campaign_id?: string
          created_at?: string
          id?: string
          product_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ads_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ads_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ads_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      brands: {
        Row: {
          created_at: string
          domain: string
          error: string | null
          id: string
          insight: string | null
          kit: NonNullable<Json>
          presets: NonNullable<Json>
          progress: string[]
          report: NonNullable<Json>
          status: string
          updated_at: string
          url: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domain: string
          error?: string | null
          id?: string
          insight?: string | null
          kit?: NonNullable<Json>
          presets?: NonNullable<Json>
          progress?: string[]
          report?: NonNullable<Json>
          status?: string
          updated_at?: string
          url: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          domain?: string
          error?: string | null
          id?: string
          insight?: string | null
          kit?: NonNullable<Json>
          presets?: NonNullable<Json>
          progress?: string[]
          report?: NonNullable<Json>
          status?: string
          updated_at?: string
          url?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "brands_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          brand_id: string
          brief: NonNullable<Json>
          created_at: string
          direction: string | null
          id: string
          name: string
          product_id: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          brand_id: string
          brief?: NonNullable<Json>
          created_at?: string
          direction?: string | null
          id?: string
          name: string
          product_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          brand_id?: string
          brief?: NonNullable<Json>
          created_at?: string
          direction?: string | null
          id?: string
          name?: string
          product_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          created_at: string
          id: number
          payload: NonNullable<Json>
          type: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          payload?: NonNullable<Json>
          type: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          id?: never
          payload?: NonNullable<Json>
          type?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          created_at: string
          id: string
          text: string
          variant_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          text: string
          variant_id: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          text?: string
          variant_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          message: NonNullable<Json>
          position: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          id: string
          message: NonNullable<Json>
          position?: number
          workspace_id?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          message?: NonNullable<Json>
          position?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          available: boolean
          brand_id: string
          compare_at_price: number | null
          created_at: string
          currency: string | null
          description: string | null
          external_id: string
          hero: Json | null
          id: string
          images: NonNullable<Json>
          price: number | null
          product_type: string | null
          tags: string[]
          title: string
          url: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          brand_id: string
          compare_at_price?: number | null
          created_at?: string
          currency?: string | null
          description?: string | null
          external_id: string
          hero?: Json | null
          id?: string
          images?: NonNullable<Json>
          price?: number | null
          product_type?: string | null
          tags?: string[]
          title: string
          url?: string | null
          workspace_id?: string
        }
        Update: {
          available?: boolean
          brand_id?: string
          compare_at_price?: number | null
          created_at?: string
          currency?: string | null
          description?: string | null
          external_id?: string
          hero?: Json | null
          id?: string
          images?: NonNullable<Json>
          price?: number | null
          product_type?: string | null
          tags?: string[]
          title?: string
          url?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      store_cache: {
        Row: {
          data: NonNullable<Json>
          domain: string
          fetched_at: string
        }
        ComputedFields: never
        Insert: {
          data: NonNullable<Json>
          domain: string
          fetched_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          domain?: string
          fetched_at?: string
        }
        Relationships: []
      }
      variants: {
        Row: {
          ad_id: string
          approved_at: string | null
          background_path: string | null
          change_summary: string | null
          created_at: string
          critic: Json | null
          error: string | null
          id: string
          layers: NonNullable<Json>
          parent_id: string | null
          png_path: string | null
          ratio: string
          status: string
          style: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ad_id: string
          approved_at?: string | null
          background_path?: string | null
          change_summary?: string | null
          created_at?: string
          critic?: Json | null
          error?: string | null
          id?: string
          layers: NonNullable<Json>
          parent_id?: string | null
          png_path?: string | null
          ratio?: string
          status?: string
          style?: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          ad_id?: string
          approved_at?: string | null
          background_path?: string | null
          change_summary?: string | null
          created_at?: string
          critic?: Json | null
          error?: string | null
          id?: string
          layers?: NonNullable<Json>
          parent_id?: string | null
          png_path?: string | null
          ratio?: string
          status?: string
          style?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "variants_ad_id_fkey"
            columns: ["ad_id"]
            isOneToOne: false
            referencedRelation: "ads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variants_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variants_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      my_workspace: { Args: Record<PropertyKey, never>; Returns: string }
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
