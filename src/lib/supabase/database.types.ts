export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      achievements: {
        Row: {
          criteria: NonNullable<Json>;
          description: string;
          icon: string;
          id: string;
          name: string;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          criteria: NonNullable<Json>;
          description: string;
          icon?: string;
          id: string;
          name: string;
          sort?: number;
        };
        Update: {
          criteria?: NonNullable<Json>;
          description?: string;
          icon?: string;
          id?: string;
          name?: string;
          sort?: number;
        };
        Relationships: [];
      };
      ai_battle_timelines: {
        Row: {
          battle_id: string;
          owner_id: string;
          params: NonNullable<Json>;
          timeline: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          battle_id: string;
          owner_id: string;
          params: NonNullable<Json>;
          timeline: NonNullable<Json>;
        };
        Update: {
          battle_id?: string;
          owner_id?: string;
          params?: NonNullable<Json>;
          timeline?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "ai_battle_timelines_battle_id_fkey";
            columns: ["battle_id"];
            isOneToOne: true;
            referencedRelation: "ai_battles";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_battles: {
        Row: {
          ai_correct: number;
          ai_score: number;
          completed_at: string | null;
          duration_ms: number | null;
          id: string;
          level: string;
          outcome: string | null;
          owner_id: string;
          question_count: number;
          rating_after: number | null;
          rating_before: number | null;
          seconds_per_question: number;
          seed: number;
          session_id: string;
          started_at: string;
          status: string;
          user_correct: number;
          user_score: number;
        };
        ComputedFields: never;
        Insert: {
          ai_correct?: number;
          ai_score?: number;
          completed_at?: string | null;
          duration_ms?: number | null;
          id?: string;
          level: string;
          outcome?: string | null;
          owner_id: string;
          question_count: number;
          rating_after?: number | null;
          rating_before?: number | null;
          seconds_per_question: number;
          seed: number;
          session_id: string;
          started_at?: string;
          status?: string;
          user_correct?: number;
          user_score?: number;
        };
        Update: {
          ai_correct?: number;
          ai_score?: number;
          completed_at?: string | null;
          duration_ms?: number | null;
          id?: string;
          level?: string;
          outcome?: string | null;
          owner_id?: string;
          question_count?: number;
          rating_after?: number | null;
          rating_before?: number | null;
          seconds_per_question?: number;
          seed?: number;
          session_id?: string;
          started_at?: string;
          status?: string;
          user_correct?: number;
          user_score?: number;
        };
        Relationships: [
          {
            foreignKeyName: "ai_battles_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: true;
            referencedRelation: "quiz_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_usage: {
        Row: {
          cache_hits: number;
          cost_usd: number;
          created_at: string;
          day: string;
          error: string | null;
          id: number;
          input_tokens: number;
          latency_ms: number | null;
          model: string;
          ok: boolean;
          output_tokens: number;
          purpose: string;
          words: number;
        };
        ComputedFields: never;
        Insert: {
          cache_hits?: number;
          cost_usd?: number;
          created_at?: string;
          day?: string;
          error?: string | null;
          id?: never;
          input_tokens?: number;
          latency_ms?: number | null;
          model: string;
          ok?: boolean;
          output_tokens?: number;
          purpose: string;
          words?: number;
        };
        Update: {
          cache_hits?: number;
          cost_usd?: number;
          created_at?: string;
          day?: string;
          error?: string | null;
          id?: never;
          input_tokens?: number;
          latency_ms?: number | null;
          model?: string;
          ok?: boolean;
          output_tokens?: number;
          purpose?: string;
          words?: number;
        };
        Relationships: [];
      };
      analytics_events: {
        Row: {
          created_at: string;
          id: number;
          name: string;
          owner_id: string | null;
          props: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          name: string;
          owner_id?: string | null;
          props?: NonNullable<Json>;
        };
        Update: {
          created_at?: string;
          id?: never;
          name?: string;
          owner_id?: string | null;
          props?: NonNullable<Json>;
        };
        Relationships: [];
      };
      cron_runs: {
        Row: {
          detail: NonNullable<Json>;
          finished_at: string | null;
          id: number;
          job: string;
          ok: boolean;
          started_at: string;
        };
        ComputedFields: never;
        Insert: {
          detail?: NonNullable<Json>;
          finished_at?: string | null;
          id?: never;
          job: string;
          ok: boolean;
          started_at?: string;
        };
        Update: {
          detail?: NonNullable<Json>;
          finished_at?: string | null;
          id?: never;
          job?: string;
          ok?: boolean;
          started_at?: string;
        };
        Relationships: [];
      };
      daily_activity: {
        Row: {
          active: boolean;
          goal_met: boolean;
          local_date: string;
          minutes: number;
          owner_id: string;
          questions: number;
          sessions: number;
          words_added: number;
          words_enriched: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          goal_met?: boolean;
          local_date: string;
          minutes?: number;
          owner_id: string;
          questions?: number;
          sessions?: number;
          words_added?: number;
          words_enriched?: number;
        };
        Update: {
          active?: boolean;
          goal_met?: boolean;
          local_date?: string;
          minutes?: number;
          owner_id?: string;
          questions?: number;
          sessions?: number;
          words_added?: number;
          words_enriched?: number;
        };
        Relationships: [];
      };
      enrichment_jobs: {
        Row: {
          attempts: number;
          created_at: string;
          finished_at: string | null;
          id: string;
          last_error: string | null;
          owner_id: string;
          run_after: string;
          started_at: string | null;
          status: string;
          use_strong_model: boolean;
          word_ids: string[];
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          finished_at?: string | null;
          id?: string;
          last_error?: string | null;
          owner_id: string;
          run_after?: string;
          started_at?: string | null;
          status?: string;
          use_strong_model?: boolean;
          word_ids: string[];
        };
        Update: {
          attempts?: number;
          created_at?: string;
          finished_at?: string | null;
          id?: string;
          last_error?: string | null;
          owner_id?: string;
          run_after?: string;
          started_at?: string | null;
          status?: string;
          use_strong_model?: boolean;
          word_ids?: string[];
        };
        Relationships: [];
      };
      fsrs_params: {
        Row: {
          log_loss_after: number | null;
          log_loss_before: number | null;
          owner_id: string;
          request_retention: number;
          review_count: number;
          updated_at: string;
          w: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          log_loss_after?: number | null;
          log_loss_before?: number | null;
          owner_id: string;
          request_retention?: number;
          review_count?: number;
          updated_at?: string;
          w: NonNullable<Json>;
        };
        Update: {
          log_loss_after?: number | null;
          log_loss_before?: number | null;
          owner_id?: string;
          request_retention?: number;
          review_count?: number;
          updated_at?: string;
          w?: NonNullable<Json>;
        };
        Relationships: [];
      };
      lexicon_entries: {
        Row: {
          created_at: string;
          id: string;
          language: string;
          model: string;
          normalized_text: string;
          payload: NonNullable<Json>;
          prompt_version: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          language: string;
          model: string;
          normalized_text: string;
          payload: NonNullable<Json>;
          prompt_version: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          language?: string;
          model?: string;
          normalized_text?: string;
          payload?: NonNullable<Json>;
          prompt_version?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          battles_completed: number;
          created_at: string;
          daily_goal_type: string;
          daily_goal_value: number;
          display_name: string;
          id: string;
          last_reminder_date: string | null;
          native_language: string | null;
          new_words_per_day: number;
          onboarding_done: boolean;
          pending_timezone: string | null;
          pending_timezone_from: string | null;
          purpose: string | null;
          quiet_hours_end: string;
          quiet_hours_start: string;
          reminder_time: string;
          reminders_enabled: boolean;
          rival_rating: number;
          theme: string;
          timer_setting: string;
          timezone: string;
          updated_at: string;
          weekly_email: boolean;
        };
        ComputedFields: never;
        Insert: {
          battles_completed?: number;
          created_at?: string;
          daily_goal_type?: string;
          daily_goal_value?: number;
          display_name?: string;
          id: string;
          last_reminder_date?: string | null;
          native_language?: string | null;
          new_words_per_day?: number;
          onboarding_done?: boolean;
          pending_timezone?: string | null;
          pending_timezone_from?: string | null;
          purpose?: string | null;
          quiet_hours_end?: string;
          quiet_hours_start?: string;
          reminder_time?: string;
          reminders_enabled?: boolean;
          rival_rating?: number;
          theme?: string;
          timer_setting?: string;
          timezone?: string;
          updated_at?: string;
          weekly_email?: boolean;
        };
        Update: {
          battles_completed?: number;
          created_at?: string;
          daily_goal_type?: string;
          daily_goal_value?: number;
          display_name?: string;
          id?: string;
          last_reminder_date?: string | null;
          native_language?: string | null;
          new_words_per_day?: number;
          onboarding_done?: boolean;
          pending_timezone?: string | null;
          pending_timezone_from?: string | null;
          purpose?: string | null;
          quiet_hours_end?: string;
          quiet_hours_start?: string;
          reminder_time?: string;
          reminders_enabled?: boolean;
          rival_rating?: number;
          theme?: string;
          timer_setting?: string;
          timezone?: string;
          updated_at?: string;
          weekly_email?: boolean;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          owner_id: string;
          p256dh: string;
        };
        ComputedFields: never;
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          owner_id: string;
          p256dh: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          owner_id?: string;
          p256dh?: string;
        };
        Relationships: [];
      };
      question_reports: {
        Row: {
          comment: string | null;
          created_at: string;
          id: string;
          owner_id: string;
          question_id: string | null;
          reason: string;
          status: string;
          word_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          comment?: string | null;
          created_at?: string;
          id?: string;
          owner_id: string;
          question_id?: string | null;
          reason: string;
          status?: string;
          word_id?: string | null;
        };
        Update: {
          comment?: string | null;
          created_at?: string;
          id?: string;
          owner_id?: string;
          question_id?: string | null;
          reason?: string;
          status?: string;
          word_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "question_reports_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "quiz_questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "question_reports_word_id_fkey";
            columns: ["word_id"];
            isOneToOne: false;
            referencedRelation: "words";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_answer_keys: {
        Row: {
          answer: NonNullable<Json>;
          example: string | null;
          explanation: string;
          owner_id: string;
          question_id: string;
        };
        ComputedFields: never;
        Insert: {
          answer: NonNullable<Json>;
          example?: string | null;
          explanation?: string;
          owner_id: string;
          question_id: string;
        };
        Update: {
          answer?: NonNullable<Json>;
          example?: string | null;
          explanation?: string;
          owner_id?: string;
          question_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_answer_keys_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: true;
            referencedRelation: "quiz_questions";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_questions: {
        Row: {
          id: string;
          is_first_exposure: boolean;
          options: NonNullable<Json>;
          owner_id: string;
          position: number;
          prompt: NonNullable<Json>;
          reask_of: string | null;
          sense_id: string | null;
          served_at: string | null;
          session_id: string;
          template_version: string;
          type: string;
          word_id: string | null;
          word_ids: string[];
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          is_first_exposure?: boolean;
          options?: NonNullable<Json>;
          owner_id: string;
          position: number;
          prompt: NonNullable<Json>;
          reask_of?: string | null;
          sense_id?: string | null;
          served_at?: string | null;
          session_id: string;
          template_version: string;
          type: string;
          word_id?: string | null;
          word_ids?: string[];
        };
        Update: {
          id?: string;
          is_first_exposure?: boolean;
          options?: NonNullable<Json>;
          owner_id?: string;
          position?: number;
          prompt?: NonNullable<Json>;
          reask_of?: string | null;
          sense_id?: string | null;
          served_at?: string | null;
          session_id?: string;
          template_version?: string;
          type?: string;
          word_id?: string | null;
          word_ids?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "quiz_questions_reask_of_fkey";
            columns: ["reask_of"];
            isOneToOne: false;
            referencedRelation: "quiz_questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_questions_sense_id_fkey";
            columns: ["sense_id"];
            isOneToOne: false;
            referencedRelation: "word_senses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_questions_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "quiz_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_questions_word_id_fkey";
            columns: ["word_id"];
            isOneToOne: false;
            referencedRelation: "words";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_sessions: {
        Row: {
          accuracy: number | null;
          answered_count: number;
          completed_at: string | null;
          correct_count: number;
          difficulty: string;
          duration_ms: number | null;
          expires_at: string;
          feedback_mode: string;
          game: string | null;
          game_state: NonNullable<Json>;
          id: string;
          list_ids: string[];
          local_date: string;
          mode: string;
          outcome: Json | null;
          owner_id: string;
          parent_session_id: string | null;
          question_count: number;
          question_set_hash: string | null;
          score: number;
          seconds_per_question: number | null;
          smart_kind: string | null;
          started_at: string;
          status: string;
          timed: boolean;
          xp_earned: number;
        };
        ComputedFields: never;
        Insert: {
          accuracy?: number | null;
          answered_count?: number;
          completed_at?: string | null;
          correct_count?: number;
          difficulty?: string;
          duration_ms?: number | null;
          expires_at?: string;
          feedback_mode?: string;
          game?: string | null;
          game_state?: NonNullable<Json>;
          id?: string;
          list_ids?: string[];
          local_date: string;
          mode: string;
          outcome?: Json | null;
          owner_id: string;
          parent_session_id?: string | null;
          question_count?: number;
          question_set_hash?: string | null;
          score?: number;
          seconds_per_question?: number | null;
          smart_kind?: string | null;
          started_at?: string;
          status?: string;
          timed?: boolean;
          xp_earned?: number;
        };
        Update: {
          accuracy?: number | null;
          answered_count?: number;
          completed_at?: string | null;
          correct_count?: number;
          difficulty?: string;
          duration_ms?: number | null;
          expires_at?: string;
          feedback_mode?: string;
          game?: string | null;
          game_state?: NonNullable<Json>;
          id?: string;
          list_ids?: string[];
          local_date?: string;
          mode?: string;
          outcome?: Json | null;
          owner_id?: string;
          parent_session_id?: string | null;
          question_count?: number;
          question_set_hash?: string | null;
          score?: number;
          seconds_per_question?: number | null;
          smart_kind?: string | null;
          started_at?: string;
          status?: string;
          timed?: boolean;
          xp_earned?: number;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_sessions_parent_session_id_fkey";
            columns: ["parent_session_id"];
            isOneToOne: false;
            referencedRelation: "quiz_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      rate_limits: {
        Row: {
          bucket: string;
          count: number;
          owner_id: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          bucket: string;
          count?: number;
          owner_id: string;
          window_start: string;
        };
        Update: {
          bucket?: string;
          count?: number;
          owner_id?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      review_logs: {
        Row: {
          difficulty: number;
          elapsed_days: number;
          id: string;
          owner_id: string;
          question_type: string;
          rating: number;
          response_ms: number;
          reviewed_at: string;
          scheduled_days: number;
          stability: number;
          state: number;
          word_id: string;
        };
        ComputedFields: never;
        Insert: {
          difficulty: number;
          elapsed_days?: number;
          id?: string;
          owner_id: string;
          question_type: string;
          rating: number;
          response_ms: number;
          reviewed_at?: string;
          scheduled_days?: number;
          stability: number;
          state: number;
          word_id: string;
        };
        Update: {
          difficulty?: number;
          elapsed_days?: number;
          id?: string;
          owner_id?: string;
          question_type?: string;
          rating?: number;
          response_ms?: number;
          reviewed_at?: string;
          scheduled_days?: number;
          stability?: number;
          state?: number;
          word_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "review_logs_word_id_fkey";
            columns: ["word_id"];
            isOneToOne: false;
            referencedRelation: "words";
            referencedColumns: ["id"];
          },
        ];
      };
      scoring_config: {
        Row: {
          key: string;
          updated_at: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          updated_at?: string;
          value: NonNullable<Json>;
        };
        Update: {
          key?: string;
          updated_at?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      streaks: {
        Row: {
          current: number;
          freezes_available: number;
          last_active_date: string | null;
          last_covered_date: string | null;
          longest: number;
          owner_id: string;
          pending_notice: string | null;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          current?: number;
          freezes_available?: number;
          last_active_date?: string | null;
          last_covered_date?: string | null;
          longest?: number;
          owner_id: string;
          pending_notice?: string | null;
          updated_at?: string;
          version?: number;
        };
        Update: {
          current?: number;
          freezes_available?: number;
          last_active_date?: string | null;
          last_covered_date?: string | null;
          longest?: number;
          owner_id?: string;
          pending_notice?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      user_achievements: {
        Row: {
          achievement_id: string;
          owner_id: string;
          unlocked_at: string;
        };
        ComputedFields: never;
        Insert: {
          achievement_id: string;
          owner_id: string;
          unlocked_at?: string;
        };
        Update: {
          achievement_id?: string;
          owner_id?: string;
          unlocked_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_achievements_achievement_id_fkey";
            columns: ["achievement_id"];
            isOneToOne: false;
            referencedRelation: "achievements";
            referencedColumns: ["id"];
          },
        ];
      };
      user_answers: {
        Row: {
          created_at: string;
          grade: string;
          id: string;
          idempotency_key: string;
          is_correct: boolean;
          local_date: string;
          offline: boolean;
          owner_id: string;
          points: number;
          question_id: string;
          response_ms: number;
          result: NonNullable<Json>;
          session_id: string;
          submitted: NonNullable<Json>;
          word_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          grade: string;
          id?: string;
          idempotency_key: string;
          is_correct: boolean;
          local_date: string;
          offline?: boolean;
          owner_id: string;
          points?: number;
          question_id: string;
          response_ms: number;
          result: NonNullable<Json>;
          session_id: string;
          submitted: NonNullable<Json>;
          word_id?: string | null;
        };
        Update: {
          created_at?: string;
          grade?: string;
          id?: string;
          idempotency_key?: string;
          is_correct?: boolean;
          local_date?: string;
          offline?: boolean;
          owner_id?: string;
          points?: number;
          question_id?: string;
          response_ms?: number;
          result?: NonNullable<Json>;
          session_id?: string;
          submitted?: NonNullable<Json>;
          word_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "user_answers_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: true;
            referencedRelation: "quiz_questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_answers_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "quiz_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_answers_word_id_fkey";
            columns: ["word_id"];
            isOneToOne: false;
            referencedRelation: "words";
            referencedColumns: ["id"];
          },
        ];
      };
      vocabulary_lists: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          is_starter_pack: boolean;
          name: string;
          owner_id: string;
          shared_from: string | null;
          starter_pack_key: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          is_starter_pack?: boolean;
          name: string;
          owner_id: string;
          shared_from?: string | null;
          starter_pack_key?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          is_starter_pack?: boolean;
          name?: string;
          owner_id?: string;
          shared_from?: string | null;
          starter_pack_key?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "vocabulary_lists_shared_from_fkey";
            columns: ["shared_from"];
            isOneToOne: false;
            referencedRelation: "vocabulary_lists";
            referencedColumns: ["id"];
          },
        ];
      };
      weekly_reports: {
        Row: {
          created_at: string;
          emailed_at: string | null;
          owner_id: string;
          payload: NonNullable<Json>;
          week_start: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          emailed_at?: string | null;
          owner_id: string;
          payload: NonNullable<Json>;
          week_start: string;
        };
        Update: {
          created_at?: string;
          emailed_at?: string | null;
          owner_id?: string;
          payload?: NonNullable<Json>;
          week_start?: string;
        };
        Relationships: [];
      };
      word_antonyms: {
        Row: {
          id: string;
          note: string | null;
          owner_id: string;
          sense_id: string;
          text: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          note?: string | null;
          owner_id: string;
          sense_id: string;
          text: string;
        };
        Update: {
          id?: string;
          note?: string | null;
          owner_id?: string;
          sense_id?: string;
          text?: string;
        };
        Relationships: [
          {
            foreignKeyName: "word_antonyms_sense_id_fkey";
            columns: ["sense_id"];
            isOneToOne: false;
            referencedRelation: "word_senses";
            referencedColumns: ["id"];
          },
        ];
      };
      word_examples: {
        Row: {
          id: string;
          owner_id: string;
          sense_id: string;
          source: string;
          target_form: string;
          text: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          owner_id: string;
          sense_id: string;
          source?: string;
          target_form: string;
          text: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          sense_id?: string;
          source?: string;
          target_form?: string;
          text?: string;
        };
        Relationships: [
          {
            foreignKeyName: "word_examples_sense_id_fkey";
            columns: ["sense_id"];
            isOneToOne: false;
            referencedRelation: "word_senses";
            referencedColumns: ["id"];
          },
        ];
      };
      word_extras: {
        Row: {
          cefr: string | null;
          collocations: string[];
          difficulty: string | null;
          edited_fields: string[];
          etymology: string | null;
          ipa: string | null;
          memory_tip: string | null;
          owner_id: string;
          translation: string | null;
          translation_lang: string | null;
          word_family: string[];
          word_id: string;
        };
        ComputedFields: never;
        Insert: {
          cefr?: string | null;
          collocations?: string[];
          difficulty?: string | null;
          edited_fields?: string[];
          etymology?: string | null;
          ipa?: string | null;
          memory_tip?: string | null;
          owner_id: string;
          translation?: string | null;
          translation_lang?: string | null;
          word_family?: string[];
          word_id: string;
        };
        Update: {
          cefr?: string | null;
          collocations?: string[];
          difficulty?: string | null;
          edited_fields?: string[];
          etymology?: string | null;
          ipa?: string | null;
          memory_tip?: string | null;
          owner_id?: string;
          translation?: string | null;
          translation_lang?: string | null;
          word_family?: string[];
          word_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "word_extras_word_id_fkey";
            columns: ["word_id"];
            isOneToOne: true;
            referencedRelation: "words";
            referencedColumns: ["id"];
          },
        ];
      };
      word_progress: {
        Row: {
          accuracy: number;
          attempts: number;
          correct: number;
          difficulty: number;
          due_at: string;
          elapsed_days: number;
          lapses: number;
          last_review_at: string | null;
          learning_steps: number;
          median_response_ms: number | null;
          owner_id: string;
          recent_results: boolean[];
          reps: number;
          scheduled_days: number;
          stability: number;
          state: number;
          successful_reviews: number;
          word_id: string;
        };
        ComputedFields: never;
        Insert: {
          accuracy?: number;
          attempts?: number;
          correct?: number;
          difficulty?: number;
          due_at?: string;
          elapsed_days?: number;
          lapses?: number;
          last_review_at?: string | null;
          learning_steps?: number;
          median_response_ms?: number | null;
          owner_id: string;
          recent_results?: boolean[];
          reps?: number;
          scheduled_days?: number;
          stability?: number;
          state?: number;
          successful_reviews?: number;
          word_id: string;
        };
        Update: {
          accuracy?: number;
          attempts?: number;
          correct?: number;
          difficulty?: number;
          due_at?: string;
          elapsed_days?: number;
          lapses?: number;
          last_review_at?: string | null;
          learning_steps?: number;
          median_response_ms?: number | null;
          owner_id?: string;
          recent_results?: boolean[];
          reps?: number;
          scheduled_days?: number;
          stability?: number;
          state?: number;
          successful_reviews?: number;
          word_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "word_progress_word_id_fkey";
            columns: ["word_id"];
            isOneToOne: true;
            referencedRelation: "words";
            referencedColumns: ["id"];
          },
        ];
      };
      word_senses: {
        Row: {
          antonym_note: string | null;
          confidence: number;
          created_at: string;
          definition: string;
          edited_by_user: boolean;
          id: string;
          is_context_sense: boolean;
          owner_id: string;
          part_of_speech: string;
          position: number;
          register: string;
          sense_key: string;
          usage_note: string | null;
          word_id: string;
        };
        ComputedFields: never;
        Insert: {
          antonym_note?: string | null;
          confidence?: number;
          created_at?: string;
          definition: string;
          edited_by_user?: boolean;
          id?: string;
          is_context_sense?: boolean;
          owner_id: string;
          part_of_speech?: string;
          position?: number;
          register?: string;
          sense_key: string;
          usage_note?: string | null;
          word_id: string;
        };
        Update: {
          antonym_note?: string | null;
          confidence?: number;
          created_at?: string;
          definition?: string;
          edited_by_user?: boolean;
          id?: string;
          is_context_sense?: boolean;
          owner_id?: string;
          part_of_speech?: string;
          position?: number;
          register?: string;
          sense_key?: string;
          usage_note?: string | null;
          word_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "word_senses_word_id_fkey";
            columns: ["word_id"];
            isOneToOne: false;
            referencedRelation: "words";
            referencedColumns: ["id"];
          },
        ];
      };
      word_synonyms: {
        Row: {
          id: string;
          note: string | null;
          owner_id: string;
          sense_id: string;
          text: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          note?: string | null;
          owner_id: string;
          sense_id: string;
          text: string;
        };
        Update: {
          id?: string;
          note?: string | null;
          owner_id?: string;
          sense_id?: string;
          text?: string;
        };
        Relationships: [
          {
            foreignKeyName: "word_synonyms_sense_id_fkey";
            columns: ["sense_id"];
            isOneToOne: false;
            referencedRelation: "word_senses";
            referencedColumns: ["id"];
          },
        ];
      };
      words: {
        Row: {
          ai_model: string | null;
          context_sentence: string | null;
          created_at: string;
          enrichment_attempts: number;
          enrichment_note: string | null;
          enrichment_status: string;
          favourite: boolean;
          id: string;
          is_sample: boolean;
          language: string;
          lexicon_entry_id: string | null;
          list_id: string;
          normalized_text: string;
          owner_id: string;
          prompt_version: string | null;
          source: string | null;
          status_override: string | null;
          suggested_spelling: string | null;
          tags: string[];
          text: string;
          updated_at: string;
          user_meaning: string | null;
          user_notes: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_model?: string | null;
          context_sentence?: string | null;
          created_at?: string;
          enrichment_attempts?: number;
          enrichment_note?: string | null;
          enrichment_status?: string;
          favourite?: boolean;
          id?: string;
          is_sample?: boolean;
          language?: string;
          lexicon_entry_id?: string | null;
          list_id: string;
          normalized_text: string;
          owner_id: string;
          prompt_version?: string | null;
          source?: string | null;
          status_override?: string | null;
          suggested_spelling?: string | null;
          tags?: string[];
          text: string;
          updated_at?: string;
          user_meaning?: string | null;
          user_notes?: string | null;
        };
        Update: {
          ai_model?: string | null;
          context_sentence?: string | null;
          created_at?: string;
          enrichment_attempts?: number;
          enrichment_note?: string | null;
          enrichment_status?: string;
          favourite?: boolean;
          id?: string;
          is_sample?: boolean;
          language?: string;
          lexicon_entry_id?: string | null;
          list_id?: string;
          normalized_text?: string;
          owner_id?: string;
          prompt_version?: string | null;
          source?: string | null;
          status_override?: string | null;
          suggested_spelling?: string | null;
          tags?: string[];
          text?: string;
          updated_at?: string;
          user_meaning?: string | null;
          user_notes?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "words_lexicon_entry_id_fkey";
            columns: ["lexicon_entry_id"];
            isOneToOne: false;
            referencedRelation: "lexicon_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "words_list_id_fkey";
            columns: ["list_id"];
            isOneToOne: false;
            referencedRelation: "vocabulary_lists";
            referencedColumns: ["id"];
          },
        ];
      };
      xp_transactions: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          local_date: string;
          owner_id: string;
          reason: string;
          reference_id: string;
          word_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          local_date: string;
          owner_id: string;
          reason: string;
          reference_id: string;
          word_id?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          local_date?: string;
          owner_id?: string;
          reason?: string;
          reference_id?: string;
          word_id?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      bump_daily_counter: {
        Args: {
          p_by: number;
          p_field: string;
          p_local_date: string;
          p_owner: string;
        };
        Returns: number;
      };
      claim_enrichment_jobs: {
        Args: { p_limit: number };
        Returns: {
          attempts: number;
          created_at: string;
          finished_at: string | null;
          id: string;
          last_error: string | null;
          owner_id: string;
          run_after: string;
          started_at: string | null;
          status: string;
          use_strong_model: boolean;
          word_ids: string[];
        }[];
        SetofOptions: {
          from: "*";
          to: "enrichment_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      finalize_session: {
        Args: {
          p_accuracy: number;
          p_awards: Json;
          p_correct: number;
          p_counts_as_active: boolean;
          p_duration_ms: number;
          p_local_date: string;
          p_minutes: number;
          p_owner: string;
          p_questions: number;
          p_score: number;
          p_session: string;
        };
        Returns: boolean;
      };
      rate_limit_hit: {
        Args: {
          p_bucket: string;
          p_max: number;
          p_owner: string;
          p_window_seconds: number;
        };
        Returns: boolean;
      };
      requeue_stale_enrichment_jobs: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      xp_totals: {
        Args: { p_owner: string; p_today: string };
        Returns: {
          today: number;
          total: number;
          week: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
