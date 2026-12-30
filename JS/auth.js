(() => {
  "use strict";

  const { sb, state, refreshAuthState, fetchProfile } = window.SkillNetDB || {};
  if (!sb) return;

  const OTP_EMAIL_KEY = "skillnet_pending_otp_email";
  const RESET_EMAIL_KEY = "skillnet_pending_reset_email";
  const screenNames = ["home", "login", "register", "verify-otp", "setup", "forgot", "reset-otp", "app"];
  const pageTitles = {
    dashboard: "Dashboard",
    "find-partners": "Find partners",
    "my-skills": "My skills",
    requests: "Exchange requests",
    sessions: "Learning sessions",
    messages: "Messages",
    progress: "Learning progress",
    portfolio: "My portfolio",
    profile: "My profile",
    achievements: "Achievements",
    notifications: "Notifications",
    settings: "Settings",
    "public-profile": "Member Profile",
    "member-reviews": "Ratings & Reviews",
    "member-portfolio": "Member Portfolio"
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function getCurrentUser() {
    return state.user || null;
  }

  let pendingOtpEmail = sessionStorage.getItem(OTP_EMAIL_KEY) || "";
  let pendingResetEmail = sessionStorage.getItem(RESET_EMAIL_KEY) || "";
  let resendTimer = null;
  let resetResendTimer = null;

  function setPendingOtpEmail(email) {
    pendingOtpEmail = String(email || "").trim().toLowerCase();
    if (pendingOtpEmail) {
      sessionStorage.setItem(OTP_EMAIL_KEY, pendingOtpEmail);
    } else {
      sessionStorage.removeItem(OTP_EMAIL_KEY);
    }
    const label = $("#otp-email-display");
    if (label) label.textContent = pendingOtpEmail || "your email";
  }

  function setPendingResetEmail(email) {
    pendingResetEmail = String(email || "").trim().toLowerCase();
    if (pendingResetEmail) {
      sessionStorage.setItem(RESET_EMAIL_KEY, pendingResetEmail);
    } else {
      sessionStorage.removeItem(RESET_EMAIL_KEY);
    }
    const label = $("#reset-email-display");
    if (label) label.textContent = pendingResetEmail || "your email";
  }

  function startResendCooldown(seconds = 60) {
    const btn = $("#resend-otp-btn");
    if (!btn) return;
    if (resendTimer) clearInterval(resendTimer);
    let remaining = seconds;
    btn.disabled = true;
    btn.textContent = `Resend in ${remaining}s`;
    resendTimer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(resendTimer);
        resendTimer = null;
        btn.disabled = false;
        btn.textContent = "Resend verification code";
      } else {
        btn.textContent = `Resend in ${remaining}s`;
      }
    }, 1000);
  }

  function startResetResendCooldown(seconds = 60) {
    const btn = $("#resend-reset-otp-btn");
    if (!btn) return;
    if (resetResendTimer) clearInterval(resetResendTimer);
    let remaining = seconds;
    btn.disabled = true;
    btn.textContent = `Resend in ${remaining}s`;
    resetResendTimer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(resetResendTimer);
        resetResendTimer = null;
        btn.disabled = false;
        btn.textContent = "Resend reset code";
      } else {
        btn.textContent = `Resend in ${remaining}s`;
      }
    }, 1000);
  }

  function showScreen(name, options = {}) {
    if (!screenNames.includes(name)) name = "home";

    if (name === "app" && !getCurrentUser()) name = "login";

    $$(".screen").forEach(screen => {
      screen.classList.toggle("is-active", screen.dataset.screen === name);
    });

    if (name === "app") {
      showAppPage(options.page || "dashboard");
      refreshUserInterface();
    }

    if (name === "setup" && !getCurrentUser()) {
      name = "login";
      $$(".screen").forEach(screen => {
        screen.classList.toggle("is-active", screen.dataset.screen === name);
      });
    }

    if (options.updateHash !== false) {
      history.replaceState(null, "", `#${name}`);
    }

    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function showAppPage(pageName) {
    const target = $(`[data-app-page="${pageName}"]`);
    if (!target) return;

    $$("[data-app-page]").forEach(page => {
      page.classList.toggle("is-active", page === target);
    });

    $$("[data-page]").forEach(button => {
      if (button.classList.contains("side-link")) {
        button.classList.toggle("is-current", button.dataset.page === pageName);
        if (button.dataset.page === pageName) {
          button.setAttribute("aria-current", "page");
        } else {
          button.removeAttribute("aria-current");
        }
      }
    });

    const title = $("#page-title");
    if (title) title.textContent = pageTitles[pageName] || "SkillNet";

    history.replaceState(null, "", `#${pageName}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function refreshUserInterface() {
    const user = getCurrentUser();
    if (!user) return;

    const profile = state.profile || {};
    const displayName =
      profile.full_name ||
      user.user_metadata?.full_name ||
      profile.username ||
      user.user_metadata?.username ||
      user.email?.split("@")[0] ||
      "Member";
    const firstName = displayName.trim().split(/\s+/)[0];
    const initial = displayName.trim().charAt(0).toUpperCase() || "S";

    const welcome = $("#welcome-name");
    const sidebarName = $("#sidebar-user-name");
    const profileName = $("#profile-display-name");
    const sidebarAvatar = $(".sidebar-profile .profile-avatar");
    const topbarAvatar = $(".topbar-avatar");
    const profileAvatar = $(".profile-avatar-large");

    if (welcome) welcome.textContent = firstName;
    if (sidebarName) sidebarName.textContent = displayName;
    if (profileName) profileName.textContent = displayName;

    const photo = profile.avatar_url || "";
    [sidebarAvatar, topbarAvatar, profileAvatar].forEach(el => {
      if (!el) return;
      el.textContent = "";
      el.style.backgroundImage = photo ? `url("${photo}")` : "";
      el.style.backgroundSize = photo ? "cover" : "";
      el.style.backgroundPosition = photo ? "center" : "";
      el.style.backgroundRepeat = photo ? "no-repeat" : "";
      if (!photo) el.textContent = initial;
      el.setAttribute("aria-label", photo ? `${displayName} profile photo` : `${displayName} avatar`);
    });

    const profileParagraph = profileName?.parentElement?.querySelector("p");
    if (profileParagraph) {
      profileParagraph.textContent = [
        "SkillNet member",
        profile.location || "Location not added"
      ].join(" · ");
    }
  }

  function notify(message, type) {
    if (window.SkillNetToast?.show) {
      window.SkillNetToast.show(message, type);
    } else {
      window.alert(message);
    }
  }

  function emitAuthChanged() {
    window.dispatchEvent(new CustomEvent("skillnet:auth-changed", { detail: { user: state.user, profile: state.profile } }));
  }

  // Navigation buttons: home, login, register, setup, forgot, app.
  document.addEventListener("click", async event => {
    const goButton = event.target.closest("[data-go]");
    if (goButton) {
      event.preventDefault();
      const destination = goButton.dataset.go;

      if (destination === "app" && !getCurrentUser()) {
        showScreen("login");
        return;
      }

      if (destination === "home" && goButton.classList.contains("signout-link")) {
        await sb.auth.signOut();
        state.session = null;
        state.user = null;
        state.profile = null;
        emitAuthChanged();
        showScreen("home");
        notify("Kamu sudah logout dari SkillNet.");
        return;
      }

      showScreen(destination);
      return;
    }

    const pageButton = event.target.closest("[data-page]");
    if (pageButton) {
      event.preventDefault();
      if (!getCurrentUser()) {
        showScreen("login");
        notify("Silakan login terlebih dahulu untuk mengakses fitur SkillNet.");
        return;
      }
      showScreen("app", { page: pageButton.dataset.page });
    }
  });

  // Registration: create account in Supabase Auth, then move to profile setup.
  const registerForm = $("#register-form");
  registerForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!registerForm.reportValidity()) return;

    const name = $("#register-name").value.trim();
    const username = $("#register-username").value.trim().toLowerCase();
    const email = $("#register-email").value.trim().toLowerCase();
    const password = $("#register-password").value;
    const confirmPassword = $("#register-confirm").value;

    if (username.length < 3 || !/^[a-z0-9._-]+$/i.test(username)) {
      notify("Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.");
      $("#register-username").focus();
      return;
    }
    if (password.length < 8) {
      notify("Password minimal 8 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      notify("Konfirmasi password belum sama.");
      $("#register-confirm").focus();
      return;
    }

    const submitButton = $('button[type="submit"]', registerForm);
    const originalText = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = "Creating account...";

    try {
      const { data: available, error: availError } = await sb.rpc("is_username_available", {
        p_username: username
      });
      if (availError) throw availError;
      if (!available) {
        notify("Username sudah dipakai. Silakan pilih username lain.");
        return;
      }

      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: name,
            username
          }
        }
      });

      if (error) {
        notify(`Gagal mendaftar: ${error.message}`);
        return;
      }

      if (data.session) {
        setPendingOtpEmail("");
        await refreshAuthState();
        emitAuthChanged();
        registerForm.reset();
        showScreen("setup");
        notify("Akun berhasil dibuat! Sekarang lengkapi profil SkillNet kamu.");
      } else {
        setPendingOtpEmail(email);
        registerForm.reset();
        showScreen("verify-otp");
        startResendCooldown(60);
        notify("Akun berhasil dibuat! Masukkan kode OTP yang dikirim ke email kamu.");
      }
    } catch (error) {
      console.error("Registration error:", error);
      notify("Akun belum berhasil dibuat. Coba lagi.");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  });

  // Login: resolve username or email, then sign in with Supabase Auth.
  const loginForm = $("#login-form");
  loginForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!loginForm.reportValidity()) return;

    const identity = $("#login-identity").value.trim().toLowerCase();
    const password = $("#login-password").value;

    const submitButton = $('button[type="submit"]', loginForm);
    const originalText = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = "Logging in...";

    try {
      let email = identity;
      if (!identity.includes("@")) {
        const { data: resolvedEmail, error: resolveError } = await sb.rpc("resolve_login_email", {
          p_identity: identity
        });
        if (resolveError) throw resolveError;
        if (!resolvedEmail) {
          notify("Email/username atau password tidak cocok. Periksa kembali atau buat akun baru.");
          return;
        }
        email = resolvedEmail;
      }

      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        if (error.message.toLowerCase().includes("email not confirmed")) {
          setPendingOtpEmail(email);
          showScreen("verify-otp");
          notify("Email kamu belum diverifikasi. Masukkan kode OTP dari email atau klik kirim ulang.");
        } else {
          notify("Email/username atau password tidak cocok. Periksa kembali.");
        }
        return;
      }

      await refreshAuthState();
      refreshUserInterface();
      emitAuthChanged();
      showScreen("app", { page: "dashboard" });
      loginForm.reset();
    } catch (error) {
      console.error("Login error:", error);
      notify("Gagal login. Coba lagi.");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  });

  // Save profile & initial skills collected after first registration.
  const setupForm = $("#profile-setup-form");
  setupForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!setupForm.reportValidity()) return;

    const user = getCurrentUser();
    if (!user) {
      showScreen("login");
      return;
    }

    const submitButton = $('button[type="submit"]', setupForm);
    const originalText = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = "Saving...";

    try {
      const formData = new FormData(setupForm);
      const profilePayload = {
        id: user.id,
        full_name: state.profile?.full_name || user.user_metadata?.full_name || "",
        username: state.profile?.username || user.user_metadata?.username || null,
        bio: String(formData.get("bio") || "").trim(),
        location: String(formData.get("location") || "").trim(),
        languages: String(formData.get("languages") || "").trim(),
        level: String(formData.get("level") || "").trim(),
        method: String(formData.get("method") || "both").trim()
      };

      const { error: profileError } = await sb.from("profiles").upsert(profilePayload);
      if (profileError) throw profileError;

      const skillLevel = profilePayload.level || "Beginner";
      const parseSkills = (raw, type) =>
        String(raw || "")
          .split(",")
          .map(s => s.trim())
          .filter(Boolean)
          .map(name => ({ user_id: user.id, name, level: skillLevel, type }));

      const skillsToInsert = [
        ...parseSkills(formData.get("teachSkills"), "teach"),
        ...parseSkills(formData.get("learnSkills"), "learn")
      ];

      if (skillsToInsert.length) {
        const { data: insertedSkills, error: skillError } = await sb
          .from("skills")
          .insert(skillsToInsert)
          .select("id, user_id, name, level, type");
        if (skillError) throw skillError;

        const teachOffers = (insertedSkills || [])
          .filter(s => s.type === "teach")
          .map(s => ({
            user_id: user.id,
            skill_id: s.id,
            skill_name: s.name,
            level: s.level || "Beginner",
            method: profilePayload.method || "Online and offline",
            is_active: true
          }));

        if (teachOffers.length) {
          const { error: offerError } = await sb.from("skill_offers").insert(teachOffers);
          if (offerError) console.error("Skill offers setup error:", offerError);
        }
      }

      state.profile = await fetchProfile(user.id);
      refreshUserInterface();
      emitAuthChanged();
      showScreen("app", { page: "dashboard" });
      notify("Profil berhasil disimpan. Selamat datang di SkillNet!");
    } catch (error) {
      console.error("Profile setup error:", error);
      notify("Gagal menyimpan profil. Coba lagi.");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  });

  // Verify email OTP code sent by Supabase Auth.
  const otpForm = $("#otp-form");
  otpForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!otpForm.reportValidity()) return;

    const email = pendingOtpEmail || sessionStorage.getItem(OTP_EMAIL_KEY) || "";
    const token = $("#otp-code").value.trim().replace(/\s+/g, "");

    if (!email) {
      notify("Email verifikasi tidak ditemukan. Silakan daftar atau login ulang.");
      showScreen("login");
      return;
    }

    const submitButton = $('button[type="submit"]', otpForm);
    const originalText = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = "Verifying...";

    try {
      const { error } = await sb.auth.verifyOtp({
        email,
        token,
        type: "signup"
      });

      if (error) {
        notify(`Kode OTP tidak valid atau kedaluwarsa: ${error.message}`);
        return;
      }

      setPendingOtpEmail("");
      otpForm.reset();
      await refreshAuthState();
      refreshUserInterface();
      emitAuthChanged();
      showScreen("setup");
      notify("Email berhasil diverifikasi! Sekarang lengkapi profil SkillNet kamu.");
    } catch (error) {
      console.error("OTP verification error:", error);
      notify("Gagal memverifikasi kode OTP. Coba lagi.");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  });

  // Resend OTP verification code with cooldown to avoid rate limits.
  $("#resend-otp-btn")?.addEventListener("click", async () => {
    const email = pendingOtpEmail || sessionStorage.getItem(OTP_EMAIL_KEY) || "";
    if (!email) {
      notify("Email verifikasi tidak ditemukan. Silakan daftar ulang.");
      showScreen("register");
      return;
    }

    const btn = $("#resend-otp-btn");
    btn.disabled = true;
    btn.textContent = "Sending...";

    try {
      const { error } = await sb.auth.resend({
        type: "signup",
        email
      });
      if (error) {
        btn.disabled = false;
        btn.textContent = "Resend verification code";
        notify(`Gagal mengirim ulang kode: ${error.message}`);
        return;
      }
      startResendCooldown(60);
      notify(`Kode OTP baru sudah dikirim ke ${email}.`);
    } catch (error) {
      console.error("Resend OTP error:", error);
      btn.disabled = false;
      btn.textContent = "Resend verification code";
      notify("Gagal mengirim ulang kode OTP.");
    }
  });

  // Forgot password via Supabase Auth email OTP recovery.
  const forgotForm = $("#forgot-form");
  forgotForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!forgotForm.reportValidity()) return;

    const email = $("#forgot-email").value.trim().toLowerCase();
    const submitButton = $('button[type="submit"]', forgotForm);
    const originalText = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = "Sending...";

    try {
      const { error } = await sb.auth.resetPasswordForEmail(email);
      if (error) {
        notify(`Gagal mengirim kode reset: ${error.message}`);
        return;
      }
      setPendingResetEmail(email);
      forgotForm.reset();
      showScreen("reset-otp");
      startResetResendCooldown(60);
      notify("Kode OTP reset password telah dikirim ke email kamu (jika terdaftar).");
    } catch (error) {
      console.error("Forgot password error:", error);
      notify("Gagal mengirim kode reset password.");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  });

  // Verify reset password OTP and update password.
  const resetOtpForm = $("#reset-otp-form");
  resetOtpForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!resetOtpForm.reportValidity()) return;

    const email = pendingResetEmail || sessionStorage.getItem(RESET_EMAIL_KEY) || "";
    const token = $("#reset-otp-code").value.trim().replace(/\s+/g, "");
    const newPassword = $("#reset-new-password").value;
    const confirmPassword = $("#reset-confirm-password").value;

    if (!email) {
      notify("Email reset tidak ditemukan. Silakan ulangi permintaan reset password.");
      showScreen("forgot");
      return;
    }
    if (newPassword.length < 8) {
      notify("Password baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      notify("Konfirmasi password baru belum sama.");
      $("#reset-confirm-password").focus();
      return;
    }

    const submitButton = $('button[type="submit"]', resetOtpForm);
    const originalText = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = "Updating...";

    try {
      const { error: verifyError } = await sb.auth.verifyOtp({
        email,
        token,
        type: "recovery"
      });
      if (verifyError) {
        notify(`Kode OTP tidak valid atau kedaluwarsa: ${verifyError.message}`);
        return;
      }

      const { error: updateError } = await sb.auth.updateUser({
        password: newPassword
      });
      if (updateError) {
        notify(`Gagal memperbarui password: ${updateError.message}`);
        return;
      }

      setPendingResetEmail("");
      resetOtpForm.reset();
      await refreshAuthState();
      refreshUserInterface();
      emitAuthChanged();
      showScreen("app", { page: "dashboard" });
      notify("Password berhasil diperbarui! Kamu sekarang sudah masuk.");
    } catch (error) {
      console.error("Reset password OTP error:", error);
      notify("Gagal mereset password. Coba lagi.");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  });

  // Resend reset password OTP code.
  $("#resend-reset-otp-btn")?.addEventListener("click", async () => {
    const email = pendingResetEmail || sessionStorage.getItem(RESET_EMAIL_KEY) || "";
    if (!email) {
      notify("Email reset tidak ditemukan. Silakan masukkan email kembali.");
      showScreen("forgot");
      return;
    }

    const btn = $("#resend-reset-otp-btn");
    btn.disabled = true;
    btn.textContent = "Sending...";

    try {
      const { error } = await sb.auth.resetPasswordForEmail(email);
      if (error) {
        btn.disabled = false;
        btn.textContent = "Resend reset code";
        notify(`Gagal mengirim ulang kode reset: ${error.message}`);
        return;
      }
      startResetResendCooldown(60);
      notify(`Kode OTP reset baru sudah dikirim ke ${email}.`);
    } catch (error) {
      console.error("Resend reset OTP error:", error);
      btn.disabled = false;
      btn.textContent = "Resend reset code";
      notify("Gagal mengirim ulang kode reset password.");
    }
  });

  // Keep internal public-page navigation working without opening a new screen.
  $$('.main-nav a, .hero-actions a, a[href="#explore"], a[href="#about"], a[href="#how-it-works"]').forEach(link => {
    link.addEventListener("click", event => {
      const id = link.getAttribute("href");
      const section = id ? $(id) : null;
      if (section && $("#screen-home")?.classList.contains("is-active")) {
        event.preventDefault();
        section.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });

  // Listen to password recovery and external session updates.
  sb.auth.onAuthStateChange(async (event, session) => {
    state.session = session || null;
    state.user = session?.user || null;

    if (event === "PASSWORD_RECOVERY" && state.user) {
      const nextPassword = window.prompt("Masukkan password baru kamu (minimal 8 karakter):");
      if (nextPassword && nextPassword.length >= 8) {
        const { error } = await sb.auth.updateUser({ password: nextPassword });
        notify(error ? `Gagal memperbarui password: ${error.message}` : "Password berhasil diperbarui!");
      }
    }

    if (state.user) {
      state.profile = await fetchProfile(state.user.id);
    } else {
      state.profile = null;
    }
  });

  // Initialize session on page load.
  (async () => {
    await refreshAuthState();

    const initialUser = getCurrentUser();
    const initialHash = window.location.hash.replace("#", "");
    const appPages = Object.keys(pageTitles);

    if (initialUser && initialHash === "app") {
      showScreen("app", { page: "dashboard", updateHash: false });
    } else if (initialUser && appPages.includes(initialHash)) {
      showScreen("app", { page: initialHash, updateHash: false });
    } else if (initialUser && initialHash === "setup") {
      showScreen("setup", { updateHash: false });
    } else if (initialHash === "verify-otp" && pendingOtpEmail) {
      setPendingOtpEmail(pendingOtpEmail);
      showScreen("verify-otp", { updateHash: false });
    } else if (initialHash === "reset-otp" && pendingResetEmail) {
      setPendingResetEmail(pendingResetEmail);
      showScreen("reset-otp", { updateHash: false });
    } else if (initialHash === "login" || initialHash === "register" || initialHash === "forgot") {
      showScreen(initialHash, { updateHash: false });
    } else {
      showScreen("home", { updateHash: false });
    }

    if (!getCurrentUser()) {
      const appScreen = $("#screen-app");
      if (appScreen) appScreen.classList.remove("is-active");
    }

    emitAuthChanged();
  })();

  window.SkillNetAuth = {
    refreshUserInterface,
    showScreen,
    showAppPage,
    emitAuthChanged
  };
})();
