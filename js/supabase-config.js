const SUPABASE_URL = "https://vatedfoeiharfsgxiyvy.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_zKOiequpFZqEf6mYvETGNQ_UpAELmc6";

const klientSupabase = supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

window.klientSupabase = klientSupabase;