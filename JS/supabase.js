(() => {
  "use strict";

  const SUPABASE_URL = "https://hxdqkzddnhrtholentpd.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_6KaRkpdI7-AJZ9kjk5g47Q_Va81qI59";
  const MEDIA_BUCKET = "skillnet-media";

  if (!window.supabase?.createClient) {
    console.error("Supabase JS SDK belum dimuat.");
    return;
  }

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });

  const state = {
    session: null,
    user: null,
    profile: null
  };

  async function refreshAuthState() {
    const { data, error } = await sb.auth.getSession();
    if (error) {
      console.error("Gagal membaca sesi Supabase:", error);
      state.session = null;
      state.user = null;
      state.profile = null;
      return state;
    }

    state.session = data?.session || null;
    state.user = state.session?.user || null;

    if (state.user) {
      state.profile = await fetchProfile(state.user.id);
    } else {
      state.profile = null;
    }

    return state;
  }

  async function fetchProfile(userId) {
    if (!userId) return null;
    const { data, error } = await sb
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      console.error("Gagal mengambil profil:", error);
      return null;
    }
    return data || null;
  }

  async function uploadMedia(folder, file) {
    const user = state.user;
    if (!user) throw new Error("Silakan login terlebih dahulu.");

    const safeExt = (file.name?.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const filePath = `${user.id}/${folder}/${Date.now()}-${Math.random().toString(16).slice(2)}.${safeExt}`;

    const { error: uploadError } = await sb.storage
      .from(MEDIA_BUCKET)
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: true,
        contentType: file.type || undefined
      });

    if (uploadError) throw uploadError;

    const { data } = sb.storage.from(MEDIA_BUCKET).getPublicUrl(filePath);
    return data.publicUrl;
  }

  window.sb = sb;
  window.SkillNetDB = {
    sb,
    MEDIA_BUCKET,
    state,
    refreshAuthState,
    fetchProfile,
    uploadMedia
  };
})();
