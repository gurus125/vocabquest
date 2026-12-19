import type { Database } from "@/lib/supabase/database.types";

type PublicTables = Database["public"]["Tables"];
export type Row<T extends keyof PublicTables> = PublicTables[T]["Row"];
export type Insert<T extends keyof PublicTables> = PublicTables[T]["Insert"];
export type Update<T extends keyof PublicTables> = PublicTables[T]["Update"];

export type Profile = Row<"profiles">;
export type VocabList = Row<"vocabulary_lists">;
export type Word = Row<"words">;
export type WordSense = Row<"word_senses">;
export type QuizSession = Row<"quiz_sessions">;
export type QuizQuestion = Row<"quiz_questions">;
