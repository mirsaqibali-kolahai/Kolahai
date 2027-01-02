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
      addresses: {
        Row: {
          address: string
          address_components: Json | null
          city: string
          created_at: string
          formatted_address: string
          id: string
          is_default: boolean
          label: string
          landmark: string
          lat: number
          lng: number
          locality: string
          pin_code: string
          place_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          address_components?: Json | null
          city?: string
          created_at?: string
          formatted_address?: string
          id?: string
          is_default?: boolean
          label: string
          landmark?: string
          lat: number
          lng: number
          locality?: string
          pin_code?: string
          place_id?: string | null
          user_id?: string
        }
        Update: {
          address?: string
          address_components?: Json | null
          city?: string
          created_at?: string
          formatted_address?: string
          id?: string
          is_default?: boolean
          label?: string
          landmark?: string
          lat?: number
          lng?: number
          locality?: string
          pin_code?: string
          place_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      business_approval_audit: {
        Row: {
          decided_at: string
          decided_by: string
          id: string
          new_status: string
          previous_status: string | null
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string
          decided_by: string
          id?: string
          new_status: string
          previous_status?: string | null
          reason?: string
          user_id: string
        }
        Update: {
          decided_at?: string
          decided_by?: string
          id?: string
          new_status?: string
          previous_status?: string | null
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_approval_audit_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      business_approval_notifications: {
        Row: {
          attempt_count: number
          audit_id: string
          created_at: string
          decision: string
          id: string
          last_attempt_at: string | null
          last_error: string
          reason: string
          recipient_email: string
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          audit_id: string
          created_at?: string
          decision: string
          id?: string
          last_attempt_at?: string | null
          last_error?: string
          reason?: string
          recipient_email: string
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          attempt_count?: number
          audit_id?: string
          created_at?: string
          decision?: string
          id?: string
          last_attempt_at?: string | null
          last_error?: string
          reason?: string
          recipient_email?: string
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_approval_notifications_audit_id_fkey"
            columns: ["audit_id"]
            isOneToOne: true
            referencedRelation: "business_approval_audit"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_approval_notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      business_pricing_tiers: {
        Row: {
          active: boolean
          created_at: string
          id: string
          max_jars: number | null
          min_jars: number
          unit_price_paise: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          max_jars?: number | null
          min_jars: number
          unit_price_paise: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          max_jars?: number | null
          min_jars?: number
          unit_price_paise?: number
          updated_at?: string
        }
        Relationships: []
      }
      business_wallets: {
        Row: {
          balance_paise: number
          created_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          balance_paise?: number
          created_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          balance_paise?: number
          created_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      delivery_batches: {
        Row: {
          completed_at: string | null
          created_at: string
          delivery_date: string
          error: string | null
          factory_lat: number | null
          factory_lng: number | null
          generation_token: string | null
          started_at: string | null
          status: string
          unassigned_count: number
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          delivery_date: string
          error?: string | null
          factory_lat?: number | null
          factory_lng?: number | null
          generation_token?: string | null
          started_at?: string | null
          status?: string
          unassigned_count?: number
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          delivery_date?: string
          error?: string | null
          factory_lat?: number | null
          factory_lng?: number | null
          generation_token?: string | null
          started_at?: string | null
          status?: string
          unassigned_count?: number
        }
        Relationships: []
      }
      delivery_holidays: {
        Row: {
          created_at: string
          holiday_date: string
          note: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          holiday_date: string
          note?: string
        }
        Update: {
          created_at?: string
          holiday_date?: string
          note?: string
        }
        Relationships: []
      }
      delivery_routes: {
        Row: {
          capacity_jars: number
          created_at: string
          delivery_date: string
          distance_meters: number
          distance_source: string
          driver_id: string
          duration_seconds: number
          factory_lat: number
          factory_lng: number
          factory_name: string
          id: string
          status: string
          total_jars: number
        }
        ComputedFields: never
        Insert: {
          capacity_jars: number
          created_at?: string
          delivery_date: string
          distance_meters: number
          distance_source?: string
          driver_id: string
          duration_seconds: number
          factory_lat: number
          factory_lng: number
          factory_name: string
          id?: string
          status?: string
          total_jars: number
        }
        Update: {
          capacity_jars?: number
          created_at?: string
          delivery_date?: string
          distance_meters?: number
          distance_source?: string
          driver_id?: string
          duration_seconds?: number
          factory_lat?: number
          factory_lng?: number
          factory_name?: string
          id?: string
          status?: string
          total_jars?: number
        }
        Relationships: [
          {
            foreignKeyName: "delivery_routes_delivery_date_fkey"
            columns: ["delivery_date"]
            isOneToOne: false
            referencedRelation: "delivery_batches"
            referencedColumns: ["delivery_date"]
          },
        ]
      }
      delivery_settings: {
        Row: {
          customer_support_phone: string
          cutoff_time: string
          factory_lat: number | null
          factory_lng: number | null
          factory_name: string
          fssai_license_number: string
          id: boolean
          new_jar_price_paise: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          customer_support_phone?: string
          cutoff_time?: string
          factory_lat?: number | null
          factory_lng?: number | null
          factory_name?: string
          fssai_license_number?: string
          id?: boolean
          new_jar_price_paise?: number | null
          updated_at?: string
        }
        Update: {
          customer_support_phone?: string
          cutoff_time?: string
          factory_lat?: number | null
          factory_lng?: number | null
          factory_name?: string
          fssai_license_number?: string
          id?: boolean
          new_jar_price_paise?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      delivery_zones: {
        Row: {
          boundary: NonNullable<Json>
          created_at: string
          driver_email: string | null
          enabled: boolean
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          boundary: NonNullable<Json>
          created_at?: string
          driver_email?: string | null
          enabled?: boolean
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          boundary?: NonNullable<Json>
          created_at?: string
          driver_email?: string | null
          enabled?: boolean
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_zones_driver_email_fkey"
            columns: ["driver_email"]
            isOneToOne: true
            referencedRelation: "driver_emails"
            referencedColumns: ["email"]
          },
        ]
      }
      driver_emails: {
        Row: {
          available: boolean
          capacity_jars: number | null
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          capacity_jars?: number | null
          created_at?: string
          email: string
        }
        Update: {
          available?: boolean
          capacity_jars?: number | null
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          address: string
          address_components: Json | null
          cancellation_reason: string
          cancelled_by: string | null
          city: string
          created_at: string
          customer_id: string
          customer_name: string
          customer_type: string | null
          delivered_at: string | null
          delivery_date: string | null
          delivery_instructions: string
          driver_id: string | null
          empties_collected: number | null
          formatted_address: string
          id: string
          landmark: string
          lat: number
          lng: number
          locality: string
          new_jar_quantity: number
          new_jar_unit_price_paise: number
          order_number: string
          paid_at: string | null
          payment_method: string
          payment_status: string
          phone: string
          pin_code: string
          place_id: string | null
          quantity: number
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          refund_claimed_at: string | null
          refunded_at: string | null
          route_id: string | null
          rzp_order_id: string | null
          status: string
          stop_sequence: number | null
          total_paise: number
          unit_price_paise: number
          updated_at: string
          zone_id: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          address_components?: Json | null
          cancellation_reason?: string
          cancelled_by?: string | null
          city?: string
          created_at?: string
          customer_id: string
          customer_name: string
          customer_type?: string | null
          delivered_at?: string | null
          delivery_date?: string | null
          delivery_instructions?: string
          driver_id?: string | null
          empties_collected?: number | null
          formatted_address?: string
          id?: string
          landmark?: string
          lat: number
          lng: number
          locality?: string
          new_jar_quantity?: number
          new_jar_unit_price_paise?: number
          order_number?: string
          paid_at?: string | null
          payment_method?: string
          payment_status?: string
          phone: string
          pin_code?: string
          place_id?: string | null
          quantity: number
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          refund_claimed_at?: string | null
          refunded_at?: string | null
          route_id?: string | null
          rzp_order_id?: string | null
          status?: string
          stop_sequence?: number | null
          total_paise: number
          unit_price_paise: number
          updated_at?: string
          zone_id?: string | null
        }
        Update: {
          address?: string
          address_components?: Json | null
          cancellation_reason?: string
          cancelled_by?: string | null
          city?: string
          created_at?: string
          customer_id?: string
          customer_name?: string
          customer_type?: string | null
          delivered_at?: string | null
          delivery_date?: string | null
          delivery_instructions?: string
          driver_id?: string | null
          empties_collected?: number | null
          formatted_address?: string
          id?: string
          landmark?: string
          lat?: number
          lng?: number
          locality?: string
          new_jar_quantity?: number
          new_jar_unit_price_paise?: number
          order_number?: string
          paid_at?: string | null
          payment_method?: string
          payment_status?: string
          phone?: string
          pin_code?: string
          place_id?: string | null
          quantity?: number
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          refund_claimed_at?: string | null
          refunded_at?: string | null
          route_id?: string | null
          rzp_order_id?: string | null
          status?: string
          stop_sequence?: number | null
          total_paise?: number
          unit_price_paise?: number
          updated_at?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "delivery_routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "delivery_zones"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          address: string
          business_approval_reason: string
          business_approval_status: string | null
          business_approved_at: string | null
          business_approved_by: string | null
          business_name: string
          contact_name: string
          created_at: string
          customer_name: string
          customer_number: string
          customer_type: string | null
          email: string
          gst_number: string
          landmark: string
          monthly_consumption: number | null
          phone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          business_approval_reason?: string
          business_approval_status?: string | null
          business_approved_at?: string | null
          business_approved_by?: string | null
          business_name?: string
          contact_name?: string
          created_at?: string
          customer_name?: string
          customer_number?: string
          customer_type?: string | null
          email?: string
          gst_number?: string
          landmark?: string
          monthly_consumption?: number | null
          phone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string
          business_approval_reason?: string
          business_approval_status?: string | null
          business_approved_at?: string | null
          business_approved_by?: string | null
          business_name?: string
          contact_name?: string
          created_at?: string
          customer_name?: string
          customer_number?: string
          customer_type?: string | null
          email?: string
          gst_number?: string
          landmark?: string
          monthly_consumption?: number | null
          phone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      wallet_topups: {
        Row: {
          amount_paise: number
          created_at: string
          currency: string
          id: string
          paid_at: string | null
          razorpay_order_id: string
          razorpay_payment_id: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          razorpay_order_id: string
          razorpay_payment_id?: string | null
          status?: string
          user_id: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          razorpay_order_id?: string
          razorpay_payment_id?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_topups_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      wallet_transactions: {
        Row: {
          amount_paise: number
          closing_balance_paise: number
          created_at: string
          created_by: string | null
          direction: string
          entry_no: number
          id: string
          idempotency_key: string
          note: string
          opening_balance_paise: number
          order_id: string | null
          razorpay_payment_id: string | null
          topup_id: string | null
          tx_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          closing_balance_paise: number
          created_at?: string
          created_by?: string | null
          direction: string
          entry_no?: never
          id?: string
          idempotency_key: string
          note?: string
          opening_balance_paise: number
          order_id?: string | null
          razorpay_payment_id?: string | null
          topup_id?: string | null
          tx_type: string
          user_id: string
        }
        Update: {
          amount_paise?: number
          closing_balance_paise?: number
          created_at?: string
          created_by?: string | null
          direction?: string
          entry_no?: never
          id?: string
          idempotency_key?: string
          note?: string
          opening_balance_paise?: number
          order_id?: string | null
          razorpay_payment_id?: string | null
          topup_id?: string | null
          tx_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "wallet_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "business_wallets"
            referencedColumns: ["user_id"]
          },
        ]
      }
      water_quality_reports: {
        Row: {
          created_at: string
          file_path: string
          id: string
          laboratory_name: string
          original_filename: string
          published: boolean
          report_date: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_path: string
          id?: string
          laboratory_name: string
          original_filename: string
          published?: boolean
          report_date: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_path?: string
          id?: string
          laboratory_name?: string
          original_filename?: string
          published?: boolean
          report_date?: string
          uploaded_by?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_delivery_holiday: {
        Args: { _date: string; _note?: string }
        Returns: number
      }
      add_driver: { Args: { _email: string }; Returns: undefined }
      admin_adjust_wallet: {
        Args: {
          _amount_paise: number
          _direction: string
          _idempotency_key: string
          _note: string
          _user_id: string
        }
        Returns: Json
      }
      admin_cancel_order: { Args: { _id: string }; Returns: boolean }
      admin_cancel_order_with_reason: {
        Args: { _id: string; _reason: string }
        Returns: boolean
      }
      admin_payment_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          incomplete_orders: number
          paid_orders: number
          paid_paise: number
          pending_orders: number
          pending_paise: number
          refund_due_orders: number
          refund_due_paise: number
          refunded_orders: number
          refunded_paise: number
        }[]
      }
      approval_caller_admin_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      assign_order: {
        Args: { _driver?: string; _id: string }
        Returns: boolean
      }
      assign_waiting_orders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      assign_zone_driver: {
        Args: { _email: string; _zone: string }
        Returns: undefined
      }
      auto_assign_order: { Args: { _id: string }; Returns: string }
      begin_delivery_batch: { Args: { _date: string }; Returns: string }
      business_unit_price_paise: {
        Args: { _quantity: number }
        Returns: number
      }
      cancel_order: { Args: { _id: string }; Returns: boolean }
      claim_roles: { Args: Record<PropertyKey, never>; Returns: undefined }
      confirm_wallet_topup_atomic: {
        Args: {
          _amount_paise: number
          _razorpay_order_id: string
          _razorpay_payment_id: string
          _topup_id: string
        }
        Returns: Json
      }
      credit_wallet_atomic: {
        Args: {
          _amount_paise: number
          _created_by?: string
          _idempotency_key: string
          _note?: string
          _order_id?: string
          _razorpay_payment_id?: string
          _topup_id?: string
          _tx_type: string
          _user_id: string
        }
        Returns: Json
      }
      debit_wallet_atomic: {
        Args: {
          _amount_paise: number
          _created_by?: string
          _idempotency_key: string
          _note?: string
          _order_id?: string
          _tx_type: string
          _user_id: string
        }
        Returns: Json
      }
      decide_business_approval: {
        Args: { _decision: string; _reason?: string; _user_id: string }
        Returns: Json
      }
      delete_delivery_zone: { Args: { _id: string }; Returns: undefined }
      delivery_active_zone_rows: {
        Args: Record<PropertyKey, never>
        Returns: {
          boundary: Json
          capacity: number
          created_at: string
          driver_id: string
          id: string
          name: string
        }[]
      }
      delivery_availability: {
        Args: Record<PropertyKey, never>
        Returns: {
          delivery_date: string
          remaining_jars: number
        }[]
      }
      delivery_availability_at: {
        Args: { _lat: number; _lng: number }
        Returns: {
          delivery_date: string
          remaining_jars: number
        }[]
      }
      delivery_availability_window: {
        Args: { _lat: number; _lng: number }
        Returns: {
          delivery_date: string
          remaining_jars: number
        }[]
      }
      delivery_available_drivers: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          user_id: string
        }[]
      }
      delivery_booked_jars: { Args: { _date: string }; Returns: number }
      delivery_capacity_jars: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      delivery_closed_days: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      delivery_cycle_clock: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_date: string
          closes_at: string
          server_now: string
          today: string
        }[]
      }
      delivery_cycle_summaries: {
        Args: Record<PropertyKey, never>
        Returns: {
          cancelled_orders: number
          confirmed_orders: number
          delivered_orders: number
          delivery_date: string
          door_due_paise: number
          empties_expected: number
          jars: number
          new_jars: number
          on_the_way_orders: number
          online_paid_orders: number
          online_paid_paise: number
          refund_due_orders: number
          scheduled_orders: number
          total_orders: number
        }[]
      }
      delivery_is_holiday: { Args: { _date: string }; Returns: boolean }
      delivery_point_open: {
        Args: { _lat: number; _lng: number }
        Returns: boolean
      }
      delivery_zone_at: {
        Args: { _lat: number; _lng: number }
        Returns: {
          capacity: number
          id: string
        }[]
      }
      delivery_zone_booked_jars: {
        Args: { _date: string; _zone: string }
        Returns: number
      }
      delivery_zone_map: { Args: Record<PropertyKey, never>; Returns: Json }
      delivery_zone_remaining: {
        Args: { _capacity: number; _date: string; _zone: string }
        Returns: number
      }
      distance_km: {
        Args: { _lat1: number; _lat2: number; _lng1: number; _lng2: number }
        Returns: number
      }
      finish_delivery_batch: {
        Args: { _date: string; _routes: Json; _token: string }
        Returns: number
      }
      first_open_delivery_date: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      list_business_approvals: {
        Args: { _status?: string }
        Returns: {
          address: string
          approval_reason: string
          approval_status: string
          business_name: string
          contact_name: string
          customer_number: string
          decided_at: string
          decided_by: string
          email: string
          gst_number: string
          monthly_consumption: number
          notification_attempts: number
          notification_decision: string
          notification_error: string
          notification_id: string
          notification_last_attempt_at: string
          notification_status: string
          phone: string
          registered_at: string
          user_id: string
        }[]
      }
      list_drivers: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          user_id: string
        }[]
      }
      mark_delivered: {
        Args: { _empties?: number; _id: string }
        Returns: boolean
      }
      my_cancellable_order_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      next_customer_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      order_cancellation_open: {
        Args: { _delivery_date: string }
        Returns: boolean
      }
      place_wallet_order: { Args: { _order: Json }; Returns: Json }
      point_in_boundary: {
        Args: { _boundary: Json; _lat: number; _lng: number }
        Returns: boolean
      }
      publish_water_quality_report: { Args: { _id: string }; Returns: boolean }
      record_business_approval_email_result: {
        Args: { _error?: string; _notification_id: string; _status: string }
        Returns: string
      }
      register_wallet_topup: {
        Args: {
          _amount_paise: number
          _razorpay_order_id: string
          _user_id: string
        }
        Returns: string
      }
      remove_delivery_holiday: { Args: { _date: string }; Returns: boolean }
      remove_driver: { Args: { _email: string }; Returns: undefined }
      save_business_settings: {
        Args: { _fssai: string; _phone: string }
        Returns: undefined
      }
      save_default_address: {
        Args: {
          _address: string
          _address_components?: Json
          _city?: string
          _formatted_address?: string
          _id: string
          _label: string
          _landmark: string
          _lat: number
          _lng: number
          _locality: string
          _pin_code: string
          _place_id?: string
        }
        Returns: string
      }
      save_delivery_settings: {
        Args: { _cutoff: string; _lat: number; _lng: number; _name: string }
        Returns: undefined
      }
      save_delivery_zone: {
        Args: { _boundary: Json; _id: string; _name: string }
        Returns: string
      }
      save_driver_vehicle: {
        Args: { _available: boolean; _capacity: number; _email: string }
        Returns: undefined
      }
      save_new_jar_price: { Args: { _price_paise: number }; Returns: undefined }
      set_delivery_zone_enabled: {
        Args: { _enabled: boolean; _id: string }
        Returns: undefined
      }
      take_orders: { Args: { _ids?: string[] }; Returns: number }
      valid_zone_boundary: { Args: { _b: Json }; Returns: boolean }
      wallet_post_entry: {
        Args: {
          _amount_paise: number
          _created_by: string
          _direction: string
          _idempotency_key: string
          _note: string
          _order_id: string
          _razorpay_payment_id: string
          _topup_id: string
          _tx_type: string
          _user_id: string
        }
        Returns: Json
      }
      wallet_reconciliation_check: {
        Args: Record<PropertyKey, never>
        Returns: {
          balance_paise: number
          entries: number
          last_closing_paise: number
          ledger_net_paise: number
          user_id: string
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "driver"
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
    Enums: {
      app_role: ["admin", "driver"],
    },
  },
} as const
