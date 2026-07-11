/* ══════════════════════════════════════════════════════════════════
   SmartTime — supabase-config.js
   Central Supabase configuration
   ══════════════════════════════════════════════════════════════════ */

window.SMARTTIME_SUPABASE_URL =
  "https://fukrunjxzvspfndwssgz.supabase.co";

window.SMARTTIME_SUPABASE_KEY =
  "TA_CLE_ANON_ICI";

const SupabaseConfig = (() => {

    const URL = window.SMARTTIME_SUPABASE_URL;
    const KEY = window.SMARTTIME_SUPABASE_KEY;

    let client = null;
    let enabled = false;
    let initError = null;

    function init() {

        if (!URL || !KEY) {
            initError = "not_configured";
            console.error("Supabase URL/KEY missing.");
            return;
        }

        if (typeof window.supabase === "undefined") {
            initError = "sdk_not_loaded";
            console.error("Supabase SDK not loaded.");
            return;
        }

        try {

            client = window.supabase.createClient(URL, KEY, {
                auth: {
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true
                }
            });

            enabled = true;
            console.log("✅ Supabase Connected");

        } catch (e) {

            initError = "init_failed";
            console.error(e);

        }

    }

    init();

    return {

        getClient: () => client,
        isEnabled: () => enabled,
        getInitError: () => initError,
        getUrl: () => URL

    };

})();