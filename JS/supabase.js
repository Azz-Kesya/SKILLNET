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

  // Modern toast notification UI (replaces plain browser alert popups).
  const TOAST_META = {
    success: { title: "Berhasil", icon: "✓", role: "status" },
    error: { title: "Perlu perhatian", icon: "!", role: "alert" },
    warning: { title: "Info penting", icon: "i", role: "alert" },
    info: { title: "SkillNet", icon: "✦", role: "status" }
  };

  function inferToastType(message) {
    const text = String(message || "").toLowerCase();
    if (/(gagal|tidak cocok|tidak valid|kedaluwarsa|tidak ditemukan|belum sama|sudah dipakai|belum berhasil|maksimal|gunakan foto|pilih file|pilih tanggal|tautan harus)/.test(text)) {
      return "error";
    }
    if (/(berhasil|terima kasih|tersimpan|sudah dikirim|telah dikirim|sudah logout|saved)/.test(text)) {
      return "success";
    }
    if (/(silakan login|belum diverifikasi|minimal)/.test(text)) {
      return "warning";
    }
    return "info";
  }

  function getToastStack() {
    let stack = document.querySelector(".sn-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "sn-toast-stack";
      stack.setAttribute("aria-live", "polite");
      stack.setAttribute("aria-atomic", "false");
      document.body.appendChild(stack);
    }
    return stack;
  }

  function showToast(message, type, duration = 4200) {
    const resolvedType = type && TOAST_META[type] ? type : inferToastType(message);
    const meta = TOAST_META[resolvedType];
    const stack = getToastStack();

    // Limit visible toasts to 3 so the corner stays clean.
    while (stack.children.length >= 3) {
      stack.firstElementChild?.remove();
    }

    const toast = document.createElement("div");
    toast.className = `sn-toast sn-toast--${resolvedType}`;
    toast.setAttribute("role", meta.role);

    const icon = document.createElement("div");
    icon.className = "sn-toast-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = meta.icon;

    const body = document.createElement("div");
    body.className = "sn-toast-body";
    const title = document.createElement("div");
    title.className = "sn-toast-title";
    title.textContent = meta.title;
    const msg = document.createElement("div");
    msg.className = "sn-toast-message";
    msg.textContent = String(message ?? "");
    body.append(title, msg);

    const closeBtn = document.createElement("button");
    closeBtn.className = "sn-toast-close";
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Tutup notifikasi");
    closeBtn.textContent = "×";

    const progress = document.createElement("div");
    progress.className = "sn-toast-progress";
    progress.style.animationDuration = `${duration}ms`;

    toast.append(icon, body, closeBtn, progress);
    stack.appendChild(toast);

    let removed = false;
    const dismiss = () => {
      if (removed) return;
      removed = true;
      toast.classList.remove("is-visible");
      toast.classList.add("is-leaving");
      setTimeout(() => toast.remove(), 240);
    };

    const timer = setTimeout(dismiss, duration);
    closeBtn.addEventListener("click", () => {
      clearTimeout(timer);
      dismiss();
    });

    requestAnimationFrame(() => toast.classList.add("is-visible"));
    return dismiss;
  }

  window.SkillNetToast = { show: showToast };
})();
