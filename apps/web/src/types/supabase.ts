/**
 * Hand-written Supabase `Database` type.
 *
 * Mirrors the live flat, snake_case schema in the SteelSetu Supabase project.
 * The Prisma schema in packages/database/prisma/schema.prisma describes an
 * aspirational platform and does NOT match the deployed tables — see
 * packages/database/migrations/README.md. This file is the source of truth for
 * the web app.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      products: {
        Row: {
          id: string;
          sku: string;
          name: string;
          category: string;
          thickness_mm: number;
          width_mm: number;
          length_mm: number | null;
          coating: string;
          price_per_ton_inr: number;
          minimum_order_tons: number;
          inventory_tons: number;
          is_in_stock: boolean | null;
          created_at: string | null;
          brand: string | null;
          grade: string | null;
          hsn_code: string | null;
          specifications: Json | null;
          image_url: string | null;
          description: string | null;
          mill_name: string | null;
          uom: string;
          stock_updated_at: string | null;
          updated_by: string | null;
          brand_id: string | null;
          city: string | null;
          supplier_name: string | null;
          colour: string | null;
          is_featured: boolean;
          is_verified: boolean;
          price_range_min_per_ton_inr: number | null;
          price_range_max_per_ton_inr: number | null;
          lead_time_days: number | null;
          /**
           * How the rate is quoted: `'MT'` (per tonne — the default for every
           * pre-existing row) or `'unit'` (per the row's own `uom`, e.g. /Box,
           * /Pc, /Kg). Added by migration 033.
           */
          price_basis: string;
          /**
           * False = merged into another SKU (migration 037 / Phase 2). The row is
           * kept in the table and listed by its hub; listings and the sitemap
           * exclude it, and its URL 301s to the hub.
           */
          is_active: boolean;
          archived_at: string | null;
          /** The canonical hub SKU this row was merged into — the 301 target. */
          merged_into_sku: string | null;
        };
        Insert: {
          id?: string;
          sku: string;
          name: string;
          category: string;
          thickness_mm: number;
          width_mm: number;
          length_mm?: number | null;
          coating: string;
          price_per_ton_inr: number;
          minimum_order_tons: number;
          inventory_tons: number;
          is_in_stock?: boolean | null;
          created_at?: string | null;
          brand?: string | null;
          grade?: string | null;
          hsn_code?: string | null;
          specifications?: Json | null;
          image_url?: string | null;
          description?: string | null;
          mill_name?: string | null;
          uom?: string;
          stock_updated_at?: string | null;
          updated_by?: string | null;
          brand_id?: string | null;
          city?: string | null;
          supplier_name?: string | null;
          colour?: string | null;
          is_featured?: boolean;
          is_verified?: boolean;
          price_range_min_per_ton_inr?: number | null;
          price_range_max_per_ton_inr?: number | null;
          lead_time_days?: number | null;
          /** `'MT'` (default) or `'unit'`. See the Row type. */
          price_basis?: string;
          is_active?: boolean;
          archived_at?: string | null;
          merged_into_sku?: string | null;
        };
        Update: Partial<Database['public']['Tables']['products']['Insert']>;
        Relationships: [];
      };
      rfq_inquiries: {
        Row: {
          id: string;
          reference_id: string;
          buyer_name: string;
          company_name: string;
          gst_number: string;
          product_id: string | null;
          product_name: string | null;
          tons: number;
          delivery_pincode: string;
          custom_specs: string | null;
          status: string;
          created_at: string | null;
          user_id: string | null;
          source: string;
        };
        Insert: {
          id?: string;
          reference_id: string;
          buyer_name: string;
          company_name: string;
          gst_number: string;
          product_id?: string | null;
          product_name?: string | null;
          tons: number;
          delivery_pincode: string;
          custom_specs?: string | null;
          status?: string;
          created_at?: string | null;
          user_id?: string | null;
          source?: string;
        };
        Update: Partial<Database['public']['Tables']['rfq_inquiries']['Insert']>;
        Relationships: [];
      };
      brands: {
        Row: {
          id: string;
          slug: string;
          name: string;
          short_name: string | null;
          origin: string;
          tagline: string | null;
          description: string | null;
          logo_url: string | null;
          website: string | null;
          founded_year: number | null;
          headquarters: string | null;
          mill_locations: string[];
          capacity: string | null;
          product_lines: string[];
          certifications: string[];
          brand_color: string;
          is_featured: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['brands']['Row']> & {
          id: string;
          slug: string;
          name: string;
        };
        Update: Partial<Database['public']['Tables']['brands']['Insert']>;
        Relationships: [];
      };
      brand_products: {
        Row: {
          id: string;
          brand_id: string;
          product_id: string;
          is_primary: boolean;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['brand_products']['Row']> & {
          id: string;
          brand_id: string;
          product_id: string;
        };
        Update: Partial<Database['public']['Tables']['brand_products']['Insert']>;
        Relationships: [];
      };
      suppliers: {
        Row: {
          id: string;
          slug: string;
          name: string;
          brand_id: string | null;
          supplier_type: string;
          city: string;
          state: string;
          country: string;
          gstin: string | null;
          phone: string | null;
          whatsapp: string | null;
          email: string | null;
          website: string | null;
          address: string | null;
          rating: number | null;
          review_count: number;
          min_order_tons: number | null;
          established_year: number | null;
          description: string | null;
          logo_url: string | null;
          specialties: string[];
          is_verified: boolean;
          is_featured: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['suppliers']['Row']> & {
          id: string;
          slug: string;
          name: string;
          city: string;
          state: string;
        };
        Update: Partial<Database['public']['Tables']['suppliers']['Insert']>;
        Relationships: [];
      };
      market_rates: {
        Row: {
          id: string;
          commodity: string;
          spec: string | null;
          grade: string | null;
          unit: string;
          price: number;
          change_pct: number;
          city: string | null;
          display_order: number;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['market_rates']['Row']> & {
          id: string;
          commodity: string;
          price: number;
        };
        Update: Partial<Database['public']['Tables']['market_rates']['Insert']>;
        Relationships: [];
      };
      blog_posts: {
        Row: {
          id: string;
          slug: string;
          title: string;
          excerpt: string;
          content: string;
          cover_image: string | null;
          author: string;
          author_role: string | null;
          category: string;
          tags: string[];
          reading_time_minutes: number;
          is_featured: boolean;
          published_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['blog_posts']['Row']> & {
          id: string;
          slug: string;
          title: string;
          excerpt: string;
          content: string;
        };
        Update: Partial<Database['public']['Tables']['blog_posts']['Insert']>;
        Relationships: [];
      };
      community_groups: {
        Row: {
          id: string;
          slug: string;
          name: string;
          description: string | null;
          category: string;
          member_count: number;
          post_count: number;
          accent_color: string;
          is_active: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_groups']['Row']> & {
          id: string;
          slug: string;
          name: string;
        };
        Update: Partial<Database['public']['Tables']['community_groups']['Insert']>;
        Relationships: [];
      };
      user_profiles: {
        Row: {
          id: string;
          user_id: string;
          first_name: string;
          last_name: string | null;
          email: string | null;
          role: string;
          phone: string | null;
          company: string | null;
          company_type: string | null;
          gstin: string | null;
          city: string | null;
          avatar_url: string | null;
          locale: string;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['user_profiles']['Row']> & {
          user_id: string;
          first_name: string;
        };
        Update: Partial<Database['public']['Tables']['user_profiles']['Insert']>;
        Relationships: [];
      };
      wishlist: {
        Row: {
          id: string;
          user_id: string;
          product_id: string;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['wishlist']['Row']> & {
          user_id: string;
          product_id: string;
        };
        Update: Partial<Database['public']['Tables']['wishlist']['Insert']>;
        Relationships: [];
      };
      saved_searches: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          query: Json;
          alert_frequency: string;
          last_notified_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['saved_searches']['Row']> & {
          user_id: string;
          name: string;
        };
        Update: Partial<Database['public']['Tables']['saved_searches']['Insert']>;
        Relationships: [];
      };
      inquiries: {
        Row: {
          id: string;
          reference_id: string;
          user_id: string | null;
          product_id: string | null;
          product_name: string | null;
          buyer_name: string;
          company_name: string | null;
          phone: string | null;
          email: string | null;
          quantity_tons: number | null;
          message: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['inquiries']['Row']> & {
          reference_id: string;
          buyer_name: string;
        };
        Update: Partial<Database['public']['Tables']['inquiries']['Insert']>;
        Relationships: [];
      };
      support_tickets: {
        Row: {
          id: string;
          ticket_ref: string;
          user_id: string | null;
          subject: string;
          category: string;
          priority: string;
          status: string;
          message: string;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['support_tickets']['Row']> & {
          ticket_ref: string;
          subject: string;
          message: string;
        };
        Update: Partial<Database['public']['Tables']['support_tickets']['Insert']>;
        Relationships: [];
      };
      quality_claims: {
        Row: {
          id: string;
          claim_ref: string;
          user_id: string | null;
          against_entity_type: string;
          against_entity_name: string;
          supplier_id: string | null;
          brand_id: string | null;
          product_id: string | null;
          rfq_reference_id: string | null;
          invoice_or_batch_no: string;
          reporter_role: string;
          issue_category: string;
          measured_vs_billed_spec: string | null;
          description: string;
          is_verified_original: boolean;
          resolution_status: string;
          settlement_type: string | null;
          credit_note_or_settlement_ref: string | null;
          resolved_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['quality_claims']['Row']> & {
          claim_ref: string;
          against_entity_type: string;
          against_entity_name: string;
          invoice_or_batch_no: string;
          reporter_role: string;
          issue_category: string;
          description: string;
        };
        Update: Partial<Database['public']['Tables']['quality_claims']['Insert']>;
        Relationships: [];
      };
      // --- Phase 1: Community & Trust (migration 20261122_006) -------------
      community_questions: {
        Row: {
          id: string;
          group_id: string | null;
          user_id: string | null;
          author_name: string;
          company: string | null;
          title: string;
          content: string;
          standard_ref: string | null;
          is_verified_answer: boolean;
          upvotes: number;
          replies_count: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_questions']['Row']> & {
          author_name: string;
          title: string;
          content: string;
        };
        Update: Partial<Database['public']['Tables']['community_questions']['Insert']>;
        Relationships: [];
      };
      community_answers: {
        Row: {
          id: string;
          question_id: string;
          user_id: string | null;
          author_name: string;
          company: string | null;
          content: string;
          upvotes: number;
          is_verified: boolean;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_answers']['Row']> & {
          question_id: string;
          author_name: string;
          content: string;
        };
        Update: Partial<Database['public']['Tables']['community_answers']['Insert']>;
        Relationships: [];
      };
      community_upvotes: {
        Row: {
          id: string;
          question_id: string | null;
          answer_id: string | null;
          user_id: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_upvotes']['Row']>;
        Update: Partial<Database['public']['Tables']['community_upvotes']['Insert']>;
        Relationships: [];
      };
      community_buy_requirements: {
        Row: {
          id: string;
          group_id: string | null;
          user_id: string | null;
          buyer_name: string;
          company: string;
          requirement: string;
          location: string | null;
          target_price: string | null;
          quantity_tons: number | null;
          is_active: boolean;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_buy_requirements']['Row']> & {
          buyer_name: string;
          company: string;
          requirement: string;
        };
        Update: Partial<Database['public']['Tables']['community_buy_requirements']['Insert']>;
        Relationships: [];
      };
      community_logistics_updates: {
        Row: {
          id: string;
          user_id: string | null;
          route: string;
          vehicle_type: string;
          rate_per_mt: string | null;
          availability: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_logistics_updates']['Row']> & {
          route: string;
          vehicle_type: string;
        };
        Update: Partial<Database['public']['Tables']['community_logistics_updates']['Insert']>;
        Relationships: [];
      };
      community_polls: {
        Row: {
          id: string;
          group_id: string | null;
          question: string;
          options: Json;
          total_votes: number;
          is_active: boolean;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_polls']['Row']> & {
          question: string;
        };
        Update: Partial<Database['public']['Tables']['community_polls']['Insert']>;
        Relationships: [];
      };
      community_poll_votes: {
        Row: {
          id: string;
          poll_id: string;
          option_id: string;
          user_id: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_poll_votes']['Row']> & {
          poll_id: string;
          option_id: string;
        };
        Update: Partial<Database['public']['Tables']['community_poll_votes']['Insert']>;
        Relationships: [];
      };
      supplier_trust_scores: {
        Row: {
          id: string;
          supplier_id: string;
          trust_score: number;
          verification_status: string;
          tier: string;
          response_rate_pct: number;
          on_time_delivery_pct: number;
          complaint_count: number;
          order_count: number;
          last_computed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['supplier_trust_scores']['Row']> & {
          supplier_id: string;
        };
        Update: Partial<Database['public']['Tables']['supplier_trust_scores']['Insert']>;
        Relationships: [];
      };
      trust_badges: {
        Row: {
          code: string;
          label: string;
          description: string | null;
          min_score: number;
          accent_color: string;
          sort_order: number;
        };
        Insert: Partial<Database['public']['Tables']['trust_badges']['Row']> & {
          code: string;
          label: string;
        };
        Update: Partial<Database['public']['Tables']['trust_badges']['Insert']>;
        Relationships: [];
      };
      trust_recompute_runs: {
        Row: {
          id: string;
          started_at: string;
          finished_at: string | null;
          actor: string | null;
          source: string;
          suppliers_updated: number;
          badges_written: number;
          badges_revoked: number;
          badges_restored: number;
          note: string | null;
        };
        Insert: Partial<Database['public']['Tables']['trust_recompute_runs']['Row']>;
        Update: Partial<Database['public']['Tables']['trust_recompute_runs']['Insert']>;
        Relationships: [];
      };
      supplier_badges: {
        Row: {
          id: string;
          supplier_id: string;
          badge_code: string;
          awarded_at: string;
          /** NULL = active. Set when the recompute (or staff) withdraws the badge. */
          revoked_at: string | null;
          revoked_by: string | null;
          revoke_reason: string | null;
        };
        Insert: Partial<Database['public']['Tables']['supplier_badges']['Row']> & {
          supplier_id: string;
          badge_code: string;
        };
        Update: Partial<Database['public']['Tables']['supplier_badges']['Insert']>;
        Relationships: [];
      };
      complaints: {
        Row: {
          id: string;
          complaint_ref: string;
          user_id: string | null;
          buyer_name: string;
          mobile: string;
          invoice_no: string | null;
          against_entity_type: string | null;
          against_entity_name: string | null;
          supplier_id: string | null;
          rfq_reference_id: string | null;
          discrepancy_type: string;
          description: string;
          status: string;
          resolution_status: string;
          whatsapp_sent: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['complaints']['Row']> & {
          complaint_ref: string;
          buyer_name: string;
          mobile: string;
          discrepancy_type: string;
          description: string;
        };
        Update: Partial<Database['public']['Tables']['complaints']['Insert']>;
        Relationships: [];
      };
      community_reports: {
        Row: {
          id: string;
          reporter_user_id: string | null;
          target_type: string;
          target_id: string;
          reason: string;
          details: string | null;
          status: string;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['community_reports']['Row']> & {
          target_type: string;
          target_id: string;
          reason: string;
        };
        Update: Partial<Database['public']['Tables']['community_reports']['Insert']>;
        Relationships: [];
      };
      quotes: {
        Row: {
          id: string;
          quote_ref: string;
          token: string;
          rfq_id: string | null;
          rfq_reference: string | null;
          supplier_id: string | null;
          supplier_name: string | null;
          buyer_user_id: string | null;
          buyer_name: string | null;
          buyer_company: string | null;
          status: string;
          rate_basis: string;
          currency: string;
          subtotal_inr: number | null;
          freight_inr: number | null;
          gst_pct: number | null;
          total_inr: number | null;
          valid_until: string | null;
          notes: string | null;
          issued_by: string | null;
          issued_at: string;
          /**
           * Migration 039 — which confidential supplier offer this buyer quote
           * was priced from. Desk provenance only; never rendered to a buyer.
           */
          source_supplier_quote_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['quotes']['Row']> & {
          quote_ref: string;
          token: string;
        };
        Update: Partial<Database['public']['Tables']['quotes']['Insert']>;
        Relationships: [];
      };
      quote_items: {
        Row: {
          id: string;
          quote_id: string;
          position: number;
          product_id: string | null;
          product_name: string;
          sku: string | null;
          grade: string | null;
          size_mm: number | null;
          quantity_tons: number | null;
          rate_per_ton_inr: number | null;
          line_total_inr: number | null;
          lead_time_days: number | null;
          notes: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['quote_items']['Row']> & {
          quote_id: string;
          product_name: string;
        };
        Update: Partial<Database['public']['Tables']['quote_items']['Insert']>;
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          order_ref: string;
          rfq_id: string | null;
          quote_id: string | null;
          buyer_user_id: string | null;
          buyer_name: string | null;
          buyer_company: string | null;
          supplier_id: string | null;
          supplier_name: string | null;
          status: string;
          quantity_tons: number | null;
          total_inr: number | null;
          placed_at: string;
          dispatched_at: string | null;
          completed_at: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['orders']['Row']> & {
          order_ref: string;
        };
        Update: Partial<Database['public']['Tables']['orders']['Insert']>;
        Relationships: [];
      };
      order_status_events: {
        Row: {
          id: string;
          order_id: string;
          from_status: string | null;
          to_status: string;
          note: string | null;
          actor_role: string;
          actor_user_id: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['order_status_events']['Row']> & {
          order_id: string;
          to_status: string;
        };
        Update: Partial<Database['public']['Tables']['order_status_events']['Insert']>;
        Relationships: [];
      };
      merchants: {
        Row: {
          id: string;
          owner_user_id: string;
          legal_name: string;
          brand_name: string | null;
          gstin: string | null;
          pan: string | null;
          phone: string | null;
          email: string | null;
          address: string | null;
          city: string | null;
          state: string | null;
          pincode: string | null;
          invoice_prefix: string;
          default_gst_pct: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['merchants']['Row']> & {
          owner_user_id: string;
          legal_name: string;
        };
        Update: Partial<Database['public']['Tables']['merchants']['Insert']>;
        Relationships: [];
      };
      merchant_members: {
        Row: {
          id: string;
          merchant_id: string;
          user_id: string;
          role: string;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['merchant_members']['Row']> & {
          merchant_id: string;
          user_id: string;
        };
        Update: Partial<Database['public']['Tables']['merchant_members']['Insert']>;
        Relationships: [];
      };
      erp_customers: {
        Row: {
          id: string;
          merchant_id: string;
          name: string;
          company_name: string | null;
          gstin: string | null;
          pan: string | null;
          phone: string | null;
          email: string | null;
          city: string | null;
          state: string | null;
          credit_limit_inr: number;
          opening_balance_inr: number;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['erp_customers']['Row']> & {
          merchant_id: string;
          name: string;
        };
        Update: Partial<Database['public']['Tables']['erp_customers']['Insert']>;
        Relationships: [];
      };
      erp_vendors: {
        Row: {
          id: string;
          merchant_id: string;
          name: string;
          mill_name: string | null;
          category: string | null;
          city: string | null;
          gstin: string | null;
          phone: string | null;
          opening_balance_inr: number;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['erp_vendors']['Row']> & {
          merchant_id: string;
          name: string;
        };
        Update: Partial<Database['public']['Tables']['erp_vendors']['Insert']>;
        Relationships: [];
      };
      stock_items: {
        Row: {
          id: string;
          merchant_id: string;
          product_id: string | null;
          sku: string;
          description: string;
          grade: string | null;
          hsn: string | null;
          uom: string;
          quantity: number;
          reorder_level: number;
          avg_cost_per_unit: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['stock_items']['Row']> & {
          merchant_id: string;
          sku: string;
          description: string;
        };
        Update: Partial<Database['public']['Tables']['stock_items']['Insert']>;
        Relationships: [];
      };
      erp_documents: {
        Row: {
          id: string;
          merchant_id: string;
          doc_type: string;
          doc_number: string;
          doc_date: string;
          due_date: string | null;
          customer_id: string | null;
          vendor_id: string | null;
          party_name: string | null;
          party_gstin: string | null;
          place_of_supply: string | null;
          is_interstate: boolean;
          subtotal_inr: number;
          freight_inr: number;
          loading_inr: number;
          discount_inr: number;
          cgst_inr: number;
          sgst_inr: number;
          igst_inr: number;
          round_off_inr: number;
          grand_total_inr: number;
          status: string;
          notes: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['erp_documents']['Row']> & {
          merchant_id: string;
          doc_type: string;
          doc_number: string;
        };
        Update: Partial<Database['public']['Tables']['erp_documents']['Insert']>;
        Relationships: [];
      };
      erp_document_items: {
        Row: {
          id: string;
          document_id: string;
          merchant_id: string;
          position: number;
          stock_item_id: string | null;
          description: string;
          grade_or_spec: string | null;
          hsn: string | null;
          quantity: number;
          uom: string;
          rate_per_unit: number;
          taxable_value: number;
          gst_rate_pct: number;
          cgst_inr: number;
          sgst_inr: number;
          igst_inr: number;
          line_total_inr: number;
        };
        Insert: Partial<Database['public']['Tables']['erp_document_items']['Row']> & {
          document_id: string;
          merchant_id: string;
          description: string;
        };
        Update: Partial<Database['public']['Tables']['erp_document_items']['Insert']>;
        Relationships: [];
      };
      stock_movements: {
        Row: {
          id: string;
          merchant_id: string;
          stock_item_id: string;
          document_id: string | null;
          movement_type: string;
          quantity_delta: number;
          balance_after: number | null;
          reason: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['stock_movements']['Row']> & {
          merchant_id: string;
          stock_item_id: string;
          movement_type: string;
          quantity_delta: number;
        };
        Update: Partial<Database['public']['Tables']['stock_movements']['Insert']>;
        Relationships: [];
      };
      ledger_entries: {
        Row: {
          id: string;
          merchant_id: string;
          entry_date: string;
          account_type: string;
          party_id: string | null;
          party_name: string | null;
          voucher_type: string;
          voucher_ref: string | null;
          document_id: string | null;
          narration: string | null;
          debit_inr: number;
          credit_inr: number;
          created_by: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['ledger_entries']['Row']> & {
          merchant_id: string;
          account_type: string;
        };
        Update: Partial<Database['public']['Tables']['ledger_entries']['Insert']>;
        Relationships: [];
      };
      erp_document_status_events: {
        Row: {
          id: string;
          document_id: string;
          merchant_id: string;
          from_status: string | null;
          to_status: string;
          actor: string | null;
          note: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['erp_document_status_events']['Row']> & {
          document_id: string;
          merchant_id: string;
          to_status: string;
        };
        Update: Partial<Database['public']['Tables']['erp_document_status_events']['Insert']>;
        Relationships: [];
      };
      /**
       * Migration 038 — who may act for a mill. A user is a member of a supplier
       * through this table, which is what `is_supplier_member()` reads. The web
       * app only ever reads its OWN rows (RLS: `user_id = auth.uid()`); it never
       * writes here.
       */
      supplier_accounts: {
        Row: {
          id: string;
          supplier_id: string;
          user_id: string;
          role: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          supplier_id: string;
          user_id: string;
          role?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['supplier_accounts']['Insert']>;
        Relationships: [];
      };
      /**
       * Migration 039 — the desk-mediated routing hop: which mill was sent which
       * RFQ, and how far it got. `rfq_id`/`supplier_id` are immutable (guard
       * trigger); a mill may only move `status` to viewed / quoted / declined.
       */
      rfq_distributions: {
        Row: {
          id: string;
          rfq_id: string;
          supplier_id: string;
          status: string;
          sent_at: string;
          viewed_at: string | null;
          responded_at: string | null;
          supplier_quote_id: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          rfq_id: string;
          supplier_id: string;
          status?: string;
          sent_at?: string;
          viewed_at?: string | null;
          responded_at?: string | null;
          supplier_quote_id?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['rfq_distributions']['Insert']>;
        Relationships: [];
      };
      /**
       * Migration 039 — a mill's CONFIDENTIAL offer to the desk. Never visible to
       * a buyer; the buyer sees only the separate repriced `quotes` row.
       */
      supplier_quotes: {
        Row: {
          id: string;
          quote_ref: string;
          distribution_id: string | null;
          rfq_id: string;
          supplier_id: string;
          status: string;
          rate_basis: string;
          currency: string;
          subtotal_inr: number | null;
          freight_inr: number;
          gst_pct: number;
          total_inr: number | null;
          lead_time_days: number | null;
          valid_until: string | null;
          notes: string | null;
          submitted_at: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          quote_ref: string;
          distribution_id?: string | null;
          rfq_id: string;
          supplier_id: string;
          status?: string;
          rate_basis?: string;
          currency?: string;
          subtotal_inr?: number | null;
          freight_inr?: number;
          gst_pct?: number;
          total_inr?: number | null;
          lead_time_days?: number | null;
          valid_until?: string | null;
          notes?: string | null;
          submitted_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['supplier_quotes']['Insert']>;
        Relationships: [];
      };
      /** Migration 039 — the lines of a confidential offer. Scoped through the parent. */
      supplier_quote_items: {
        Row: {
          id: string;
          supplier_quote_id: string;
          position: number;
          product_id: string | null;
          product_name: string | null;
          sku: string | null;
          grade: string | null;
          size_mm: number | null;
          quantity_tons: number | null;
          rate_per_ton_inr: number | null;
          line_total_inr: number | null;
          lead_time_days: number | null;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          supplier_quote_id: string;
          position?: number;
          product_id?: string | null;
          product_name?: string | null;
          sku?: string | null;
          grade?: string | null;
          size_mm?: number | null;
          quantity_tons?: number | null;
          rate_per_ton_inr?: number | null;
          line_total_inr?: number | null;
          lead_time_days?: number | null;
          notes?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['supplier_quote_items']['Insert']>;
        Relationships: [];
      };
      /** Migration 042 — a per-quote follow-up: owner, due date, one closure. */
      quote_follow_ups: {
        Row: {
          id: string;
          quote_id: string;
          due_on: string;
          channel: string;
          note: string | null;
          staff_assignee: string | null;
          completed_at: string | null;
          completed_by: string | null;
          actor_role: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          quote_id: string;
          due_on: string;
          channel?: string;
          note?: string | null;
          staff_assignee?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          actor_role?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['quote_follow_ups']['Insert']>;
        Relationships: [];
      };
      /**
       * Migration 042/043 — the desk's append-only trail of a quotation's
       * status round-trips. Written by a trigger on `quotes`, never by the app,
       * and readable by staff only (043 dropped the buyer's read policy).
       */
      quote_status_events: {
        Row: {
          id: string;
          quote_id: string;
          from_status: string | null;
          to_status: string;
          note: string | null;
          actor_role: string;
          actor_user_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          quote_id: string;
          from_status?: string | null;
          to_status: string;
          note?: string | null;
          actor_role?: string;
          actor_user_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['quote_status_events']['Insert']>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      invite_merchant_member: {
        Args: { p_email: string; p_role?: string };
        Returns: string;
      };
      /** Co-member contacts for the caller's own tenant (SECURITY DEFINER, migration 020). */
      get_co_member_contacts: {
        Args: Record<string, never>;
        Returns: { user_id: string; email: string | null; full_name: string | null }[];
      };
      get_quote_by_token: {
        Args: { p_token: string };
        Returns: Json;
      };
      respond_to_quote: {
        Args: { p_token: string; p_action: string; p_note?: string | null };
        Returns: Json;
      };
      place_order_from_quote: {
        Args: { p_token: string; p_note?: string | null };
        Returns: Json;
      };
      /**
       * Aggregate-only staff integrity view (SECURITY DEFINER, migration 038).
       * Replaces the raw staff cross-tenant reads on the ERP tables. Returns
       * counts per tenant; it cannot project a party name, amount or GSTIN.
       */
      /** Is the caller a member of this mill? (SECURITY DEFINER, migration 038.) */
      is_supplier_member: {
        Args: { p_supplier_id: string };
        Returns: boolean;
      };
      /**
       * The anonymised requirement inbox (SECURITY DEFINER, migration 039).
       * Structurally cannot return buyer_name / company_name / gst_number /
       * user_id — those columns are absent from its select list.
       */
      supplier_matched_requirements: {
        Args: Record<string, never>;
        Returns: {
          distribution_id: string;
          rfq_reference: string;
          product_name: string | null;
          category: string | null;
          grade: string | null;
          size_mm: number | null;
          spec: string | null;
          quantity_tons: number | null;
          delivery_pincode: string | null;
          delivery_window: string | null;
          raised_on: string | null;
          distribution_status: string;
          sent_at: string | null;
        }[];
      };
      staff_erp_integrity: {
        Args: Record<string, never>;
        Returns: {
          merchant_id: string;
          ledger_entries: number;
          stock_items: number;
          stock_movements: number;
          documents: number;
          document_status_events: number;
          negative_stock_items: number;
          ledger_rows_without_document: number;
          documents_without_status_event: number;
          latest_activity_at: string | null;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
