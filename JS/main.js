(() => {
  "use strict";

  const { sb, state, fetchProfile, uploadMedia } = window.SkillNetDB || {};
  if (!sb) return;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const currentUser = () => state.user || null;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
  const alertMsg = (message, type) => {
    if (window.SkillNetToast?.show) {
      window.SkillNetToast.show(message, type);
    } else {
      window.alert(message);
    }
  };

  const cache = {
    skills: [],
    skillOffers: [],
    portfolio: [],
    sessions: [],
    sentRequests: [],
    incomingRequests: [],
    progress: [],
    achievements: [],
    reviews: [],
    notifications: [],
    partnerCount: 0,
    matchesCount: 0
  };

  const style = document.createElement("style");
  style.textContent = `
    .sn-modal-backdrop{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:18px;background:rgba(15,35,54,.52);backdrop-filter:blur(5px)}
    .sn-modal{width:min(560px,100%);max-height:90vh;overflow:auto;padding:26px;border:1px solid #e5edf4;border-radius:20px;background:#fff;box-shadow:0 24px 80px rgba(12,35,55,.25)}
    .sn-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:15px;margin-bottom:20px}.sn-modal-head h2{font-size:1.35rem}.sn-close{width:34px;height:34px;border:0;border-radius:10px;background:#eef5fa;color:#18344f;font-size:1.25rem}
    .sn-form{display:grid;gap:14px}.sn-field{display:grid;gap:6px}.sn-field label{font-size:.86rem;font-weight:700;color:#263b4e}.sn-field input,.sn-field textarea,.sn-field select{width:100%;padding:11px 12px;border:1px solid #dce7ef;border-radius:10px;background:#fff;color:#263b4e}.sn-field textarea{min-height:88px;resize:vertical}.sn-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:5px}
    .sn-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-top:18px}.sn-card{padding:17px;border:1px solid #e3ebf2;border-radius:15px;background:#fff}.sn-card h3{margin-bottom:7px;font-size:1rem}.sn-card p{font-size:.88rem;line-height:1.6}.sn-card img{width:100%;max-height:170px;object-fit:cover;border-radius:10px;margin-bottom:10px}.sn-chip{display:inline-block;margin:7px 5px 0 0;padding:4px 9px;border-radius:20px;background:#eaf5fc;color:#17649a;font-size:.75rem;font-weight:700}.sn-empty{padding:22px;text-align:center;color:#718397;border:1px dashed #d8e5ef;border-radius:14px}.sn-result-count{margin-top:14px;color:#718397;font-size:.85rem}
    .sn-inline-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.sn-danger{color:#b44949!important}
    .sn-section-subhead{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:22px;margin-bottom:8px}
  `;
  document.head.appendChild(style);

  function openModal(title, body, onSubmit) {
    closeModal();
    const backdrop = document.createElement("div");
    backdrop.className = "sn-modal-backdrop";
    backdrop.innerHTML = `<section class="sn-modal" role="dialog" aria-modal="true"><div class="sn-modal-head"><h2>${esc(title)}</h2><button class="sn-close" type="button" aria-label="Close">×</button></div>${body}</section>`;
    document.body.appendChild(backdrop);
    backdrop.addEventListener("click", e => { if (e.target === backdrop || e.target.closest(".sn-close")) closeModal(); });
    const form = $("form", backdrop);
    form?.addEventListener("submit", async e => { e.preventDefault(); await onSubmit(new FormData(form), form); });
    $("input,textarea,select,button", backdrop)?.focus();
  }
  function closeModal() { $(".sn-modal-backdrop")?.remove(); }
  const field = (label, name, placeholder = "", type = "text", required = false) =>
    `<div class="sn-field"><label>${esc(label)}</label><input name="${name}" type="${type}" placeholder="${esc(placeholder)}" ${required ? "required" : ""}></div>`;
  const area = (label, name, placeholder = "") =>
    `<div class="sn-field"><label>${esc(label)}</label><textarea name="${name}" placeholder="${esc(placeholder)}"></textarea></div>`;
  const actions = `<div class="sn-actions"><button type="button" class="btn btn-outline" data-sn-cancel>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>`;
  const bindCancel = () => $("[data-sn-cancel]")?.addEventListener("click", closeModal);

  function profileDisplayName(p, fallback = "SkillNet member") {
    return p?.full_name || p?.username || fallback;
  }

  function orderedPair(a, b) {
    return a < b ? [a, b] : [b, a];
  }

  // Profile & Reviews received
  function renderProfile() {
    const user = currentUser();
    if (!user) return;
    const profile = state.profile || {};
    const display = profile.full_name || user.user_metadata?.full_name || profile.username || user.email;
    const target = $("#page-profile .profile-panel");
    if (target) {
      const p = target.querySelector("p");
      if (p) {
        p.textContent = [profile.location || "Location not added", profile.languages || ""].filter(Boolean).join(" · ");
      }
      const h = target.querySelector("h2");
      if (h) h.textContent = display;
      const bio = target.querySelector(".sn-profile-bio");
      if (bio) {
        bio.textContent = profile.bio || "Add a short introduction to your profile.";
      } else if (p) {
        p.insertAdjacentHTML("afterend", `<p class="sn-profile-bio">${esc(profile.bio || "Add a short introduction to your profile.")}</p>`);
      }
    }

    const pageProfile = $("#page-profile");
    if (pageProfile) {
      pageProfile.querySelector(".sn-profile-reviews-panel")?.remove();
      const reviewsPanel = document.createElement("section");
      reviewsPanel.className = "panel sn-profile-reviews-panel";
      reviewsPanel.style.marginTop = "18px";

      const avg = cache.reviews.length
        ? (cache.reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / cache.reviews.length).toFixed(1)
        : null;

      reviewsPanel.innerHTML = `
        <div class="panel-heading">
          <div>
            <h2>Reviews & ratings</h2>
            <p>${avg ? `Average rating: ★ ${avg} (${cache.reviews.length} review${cache.reviews.length > 1 ? "s" : ""})` : "Feedback from your learning partners."}</p>
          </div>
        </div>
        <div class="sn-list">
          ${cache.reviews.map(r => `
            <article class="sn-card">
              <h3>${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)} · ${esc(r.reviewerName)}</h3>
              <p>${esc(r.comment || "No written comment.")}</p>
              <small>${new Date(r.created_at).toLocaleDateString()}</small>
            </article>
          `).join("") || `<div class="sn-empty">No reviews yet. Complete learning exchanges to receive ratings and feedback.</div>`}
        </div>`;
      pageProfile.appendChild(reviewsPanel);
    }
  }

  function editProfile() {
    const user = currentUser();
    if (!user) return;
    const p = { ...(state.profile || {}) };
    let removeAvatar = false;
    const body = `<form class="sn-form">
      <div class="sn-field">
        <label>Profile photo (optional)</label>
        <input name="avatarFile" type="file" accept="image/png,image/jpeg,image/webp">
        <small>JPG, PNG, or WebP. Maximum 2 MB. Leave empty to keep your current photo.</small>
        <div class="sn-photo-preview" style="display:flex;align-items:center;gap:12px;margin-top:8px">
          <div class="sn-photo-circle" style="width:64px;height:64px;border-radius:50%;background:#dff0fa center/cover no-repeat;display:grid;place-items:center;font-weight:800;color:#245b91">${esc((p.full_name || p.username || "S").charAt(0).toUpperCase())}</div>
          <span class="sn-photo-hint">Current profile photo</span>
        </div>
        <button type="button" class="text-button" data-remove-avatar>Remove photo</button>
      </div>
      ${field("Full name", "fullName", "Your name", "text", true)}
      ${field("Location", "location", "City, country")}
      ${field("Languages", "languages", "Indonesian, English")}
      ${area("About me", "bio", "Tell others about yourself")}
      ${actions}
    </form>`;

    openModal("Edit my profile", body, async (fd, form) => {
      const submitBtn = $('button[type="submit"]', form);
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving...";

      try {
        const file = fd.get("avatarFile");
        let avatarUrl = removeAvatar ? "" : (p.avatar_url || "");

        if (file && file.size) {
          if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
            alertMsg("Gunakan foto JPG, PNG, atau WebP.");
            return;
          }
          if (file.size > 2 * 1024 * 1024) {
            alertMsg("Ukuran foto maksimal 2 MB.");
            return;
          }
          avatarUrl = await uploadMedia("avatars", file);
        }

        const payload = {
          id: user.id,
          full_name: String(fd.get("fullName") || "").trim(),
          location: String(fd.get("location") || "").trim(),
          languages: String(fd.get("languages") || "").trim(),
          bio: String(fd.get("bio") || "").trim(),
          avatar_url: avatarUrl
        };

        const { error } = await sb.from("profiles").upsert(payload);
        if (error) throw error;

        state.profile = await fetchProfile(user.id);
        window.SkillNetAuth?.refreshUserInterface();
        renderProfile();
        closeModal();
        alertMsg("Profil berhasil diperbarui.");
      } catch (error) {
        console.error("Update profile error:", error);
        alertMsg("Gagal memperbarui profil. Coba lagi.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Save";
      }
    });

    const f = $(".sn-modal form");
    const map = { fullName: p.full_name || "", location: p.location || "", languages: p.languages || "", bio: p.bio || "" };
    Object.entries(map).forEach(([n, val]) => {
      const el = $(`[name="${n}"]`, f);
      if (el) el.value = val;
    });
    const preview = $(".sn-photo-circle", f);
    if (preview && p.avatar_url) {
      preview.style.backgroundImage = `url("${p.avatar_url}")`;
      preview.textContent = "";
    }
    const fileInput = $('[name="avatarFile"]', f);
    fileInput?.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (!file || !preview || !file.type.startsWith("image/")) return;
      removeAvatar = false;
      const reader = new FileReader();
      reader.onload = () => {
        preview.style.backgroundImage = `url("${reader.result}")`;
        preview.textContent = "";
      };
      reader.readAsDataURL(file);
    });
    $("[data-remove-avatar]", f)?.addEventListener("click", () => {
      removeAvatar = true;
      if (preview) {
        preview.style.backgroundImage = "";
        preview.textContent = (p.full_name || p.username || "S").charAt(0).toUpperCase();
      }
      if (fileInput) fileInput.value = "";
    });
    bindCancel();
  }

  // Skills & Skill Offers
  async function loadSkills() {
    const user = currentUser();
    if (!user) {
      cache.skills = [];
      cache.skillOffers = [];
      return;
    }
    const [skillsRes, offersRes] = await Promise.all([
      sb.from("skills").select("*").eq("user_id", user.id).order("created_at", { ascending: true }),
      sb.from("skill_offers").select("*").eq("user_id", user.id).order("created_at", { ascending: true })
    ]);
    if (skillsRes.error) console.error("Load skills error:", skillsRes.error);
    if (offersRes.error) console.error("Load skill_offers error:", offersRes.error);
    cache.skills = skillsRes.data || [];
    cache.skillOffers = offersRes.data || [];
  }

  function renderSkills() {
    const panels = $$("#page-my-skills .two-panel > .panel");
    ["teach", "learn"].forEach((type, i) => {
      const panel = panels[i];
      if (!panel) return;
      const items = cache.skills.filter(x => x.type === type);
      panel.querySelector(".sn-skill-list")?.remove();
      const empty = panel.querySelector(".empty-state");
      if (empty) empty.style.display = items.length ? "none" : "block";
      const list = document.createElement("div");
      list.className = "sn-skill-list sn-list";
      list.innerHTML = items.map(item => {
        const offer = type === "teach" ? cache.skillOffers.find(o => o.skill_id === item.id) : null;
        return `
        <article class="sn-card">
          <h3>${esc(item.name)}</h3>
          <p>${esc(item.level || "Level not set")}${offer ? ` · ${esc(offer.method)}` : ""}</p>
          ${offer?.description ? `<p><small>${esc(offer.description)}</small></p>` : ""}
          <div class="sn-inline-actions">
            <button class="text-button" type="button" data-edit-skill="${esc(item.id)}">Edit</button>
            <button class="text-button sn-danger" type="button" data-remove-skill="${esc(item.id)}">Remove</button>
          </div>
        </article>`;
      }).join("");
      panel.appendChild(list);
    });
  }

  function addSkill(type, existing = null) {
    const user = currentUser();
    if (!user) return;
    const existingOffer = existing && type === "teach"
      ? cache.skillOffers.find(o => o.skill_id === existing.id)
      : null;

    const body = `<form class="sn-form">
      ${field("Skill name", "name", "e.g. Graphic design", "text", true)}
      <div class="sn-field"><label>Experience level</label>
        <select name="level"><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select>
      </div>
      ${type === "teach" ? `
        <div class="sn-field"><label>Teaching method</label>
          <select name="method"><option>Online and offline</option><option>Online</option><option>Offline</option></select>
        </div>
        ${area("Offer description (optional)", "description", "What topics can you cover?")}
      ` : ""}
      ${actions}
    </form>`;

    openModal(
      existing ? "Edit skill" : (type === "teach" ? "Add a skill you can teach" : "Add a skill you want to learn"),
      body,
      async (fd, form) => {
        const name = String(fd.get("name") || "").trim();
        const level = String(fd.get("level") || "Beginner");
        const method = String(fd.get("method") || state.profile?.method || "Online and offline");
        const description = String(fd.get("description") || "").trim();
        if (!name) return;

        const submitBtn = $('button[type="submit"]', form);
        submitBtn.disabled = true;
        submitBtn.textContent = "Saving...";

        try {
          if (existing) {
            const { error } = await sb
              .from("skills")
              .update({ name, level })
              .eq("id", existing.id)
              .eq("user_id", user.id);
            if (error) throw error;

            if (type === "teach") {
              if (existingOffer) {
                await sb
                  .from("skill_offers")
                  .update({ skill_name: name, level, method, description })
                  .eq("id", existingOffer.id)
                  .eq("user_id", user.id);
              } else {
                await sb.from("skill_offers").insert({
                  user_id: user.id,
                  skill_id: existing.id,
                  skill_name: name,
                  level,
                  method,
                  description,
                  is_active: true
                });
              }
            }
          } else {
            const { data: insertedSkill, error } = await sb
              .from("skills")
              .insert({ user_id: user.id, name, level, type })
              .select("*")
              .single();
            if (error) throw error;

            if (type === "teach" && insertedSkill) {
              const { error: offerErr } = await sb.from("skill_offers").insert({
                user_id: user.id,
                skill_id: insertedSkill.id,
                skill_name: name,
                level,
                method,
                description,
                is_active: true
              });
              if (offerErr) console.error("Insert skill_offer error:", offerErr);
            }
          }

          await loadSkills();
          await syncAchievements();
          renderSkills();
          renderDashboard();
          renderCommunityPages();
          window.SkillNetMatching?.render();
          closeModal();
        } catch (error) {
          console.error("Save skill error:", error);
          alertMsg("Gagal menyimpan skill.");
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "Save";
        }
      }
    );

    const form = $(".sn-modal form");
    if (existing && form) {
      form.elements.name.value = existing.name;
      form.elements.level.value = existing.level || "Beginner";
      if (existingOffer && form.elements.method) {
        form.elements.method.value = existingOffer.method || "Online and offline";
      }
      if (existingOffer && form.elements.description) {
        form.elements.description.value = existingOffer.description || "";
      }
    }
    bindCancel();
  }

  // Portfolio (public.portfolio)
  async function loadPortfolio() {
    const user = currentUser();
    if (!user) { cache.portfolio = []; return; }
    const { data, error } = await sb
      .from("portfolio")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) console.error("Load portfolio error:", error);
    cache.portfolio = data || [];
  }

  function renderPortfolio() {
    const panel = $("#page-portfolio .panel");
    if (!panel) return;
    const items = cache.portfolio;
    panel.querySelector(".sn-portfolio-list")?.remove();
    const empty = panel.querySelector(".empty-state");
    if (empty) empty.style.display = items.length ? "none" : "block";
    const list = document.createElement("div");
    list.className = "sn-portfolio-list sn-list";
    list.innerHTML = items.map(item => `
      <article class="sn-card">
        ${item.image_url ? `<img src="${esc(item.image_url)}" alt="${esc(item.title)}">` : ""}
        <h3>${esc(item.title)}</h3>
        <p>${esc(item.description || "No description added.")}</p>
        ${item.link ? `<p><a href="${esc(item.link)}" target="_blank" rel="noopener">Open project ↗</a></p>` : ""}
        <div class="sn-inline-actions">
          <button class="text-button" type="button" data-edit-project="${esc(item.id)}">Edit</button>
          <button class="text-button sn-danger" type="button" data-remove-project="${esc(item.id)}">Remove project</button>
        </div>
      </article>`).join("");
    panel.appendChild(list);
  }

  function addProject(existing = null) {
    const user = currentUser();
    if (!user) return;
    const body = `<form class="sn-form">
      ${field("Project title", "title", "e.g. SkillNet website", "text", true)}
      ${area("Description", "description", "What is this project about?")}
      ${field("Project link (optional)", "link", "https://...")}
      <div class="sn-field">
        <label>Project photo (optional)</label>
        <input name="image" type="file" accept="image/*">
        <small>Optional. Maximum 3 MB.</small>
      </div>
      ${actions}
    </form>`;

    openModal(existing ? "Edit portfolio project" : "Add portfolio project", body, async (fd, form) => {
      const title = String(fd.get("title") || "").trim();
      if (!title) return;

      let safeLink = String(fd.get("link") || "").trim();
      if (safeLink) {
        try {
          const parsed = new URL(safeLink);
          if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("protocol");
          safeLink = parsed.href;
        } catch {
          alertMsg("Tautan harus menggunakan alamat https:// atau http:// yang valid.");
          return;
        }
      }

      const file = fd.get("image");
      if (file && file.size) {
        if (!file.type.startsWith("image/")) {
          alertMsg("Pilih file gambar.");
          return;
        }
        if (file.size > 3 * 1024 * 1024) {
          alertMsg("Ukuran foto maksimal 3 MB.");
          return;
        }
      }

      const submitBtn = $('button[type="submit"]', form);
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving...";

      try {
        let imageUrl = existing?.image_url || "";
        if (file && file.size) {
          imageUrl = await uploadMedia("portfolio", file);
        }

        const payload = {
          title,
          description: String(fd.get("description") || "").trim(),
          link: safeLink,
          image_url: imageUrl
        };

        if (existing) {
          const { error } = await sb
            .from("portfolio")
            .update(payload)
            .eq("id", existing.id)
            .eq("user_id", user.id);
          if (error) throw error;
        } else {
          const { error } = await sb
            .from("portfolio")
            .insert({ ...payload, user_id: user.id });
          if (error) throw error;
        }

        await loadPortfolio();
        await syncAchievements();
        renderPortfolio();
        renderDashboard();
        renderCommunityPages();
        closeModal();
      } catch (error) {
        console.error("Save portfolio error:", error);
        alertMsg("Gagal menyimpan portfolio.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Save";
      }
    });

    const form = $(".sn-modal form");
    if (existing && form) {
      form.elements.title.value = existing.title;
      form.elements.description.value = existing.description || "";
      form.elements.link.value = existing.link || "";
    }
    bindCancel();
  }

  // Learning Sessions
  async function loadSessions() {
    const user = currentUser();
    if (!user) { cache.sessions = []; return; }
    const { data, error } = await sb
      .from("learning_sessions")
      .select("*")
      .or(`creator_id.eq.${user.id},partner_id.eq.${user.id}`)
      .order("session_date", { ascending: true });
    if (error) console.error("Load sessions error:", error);
    cache.sessions = data || [];
  }

  function renderSessions() {
    const panel = $("#page-sessions .panel");
    if (!panel) return;
    const items = cache.sessions;
    panel.querySelector(".sn-session-list")?.remove();
    const empty = panel.querySelector(".empty-state");
    if (empty) empty.style.display = items.length ? "none" : "block";
    const list = document.createElement("div");
    list.className = "sn-session-list sn-list";
    list.innerHTML = items.map(item => `
      <article class="sn-card">
        <h3>${esc(item.title)}</h3>
        <p>${esc(item.session_date)} · ${esc(item.session_time)}</p>
        <p>${esc(item.method)}${item.partner_name ? ` · ${esc(item.partner_name)}` : ""}</p>
        <p>${esc(item.notes || "No notes")}</p>
        ${item.creator_id === currentUser()?.id ? `
          <div class="sn-inline-actions">
            <button class="text-button" type="button" data-edit-session="${esc(item.id)}">Edit</button>
            <button class="text-button sn-danger" type="button" data-remove-session="${esc(item.id)}">Cancel session</button>
          </div>` : ""}
      </article>`).join("");
    panel.appendChild(list);
  }

  function createSession(existing = null) {
    const user = currentUser();
    if (!user) return;
    const today = new Date().toISOString().slice(0, 10);
    const body = `<form class="sn-form">
      ${field("Session title", "title", "e.g. Beginner English exchange", "text", true)}
      ${field("Date", "session_date", "", "date", true)}
      ${field("Time", "session_time", "", "time", true)}
      ${field("Partner name (optional)", "partner_name", "Partner name")}
      <div class="sn-field"><label>Meeting method</label>
        <select name="method"><option>Online</option><option>Offline</option></select>
      </div>
      ${area("Notes (optional)", "notes", "Topic or meeting details")}
      ${actions}
    </form>`;

    openModal(existing ? "Edit learning session" : "Create learning session", body, async (fd, form) => {
      const sessionDate = String(fd.get("session_date") || "");
      if (sessionDate < today) {
        alertMsg("Pilih tanggal hari ini atau setelahnya.");
        return;
      }

      const submitBtn = $('button[type="submit"]', form);
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving...";

      try {
        const data = {
          title: String(fd.get("title") || "").trim(),
          session_date: sessionDate,
          session_time: String(fd.get("session_time") || ""),
          partner_name: String(fd.get("partner_name") || "").trim(),
          method: String(fd.get("method") || "Online"),
          notes: String(fd.get("notes") || "").trim()
        };

        if (existing) {
          const { error } = await sb
            .from("learning_sessions")
            .update(data)
            .eq("id", existing.id)
            .eq("creator_id", user.id);
          if (error) throw error;
        } else {
          const { error } = await sb
            .from("learning_sessions")
            .insert({ ...data, creator_id: user.id });
          if (error) throw error;
        }

        await loadSessions();
        await syncAchievements();
        renderSessions();
        renderDashboard();
        renderCommunityPages();
        closeModal();
      } catch (error) {
        console.error("Save session error:", error);
        alertMsg("Gagal menyimpan sesi belajar.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Save";
      }
    });

    const dateInput = $('[name="session_date"]');
    if (dateInput) dateInput.min = today;
    const form = $(".sn-modal form");
    if (existing && form) {
      ["title", "session_date", "session_time", "partner_name", "method", "notes"].forEach(k => {
        if (form.elements[k]) form.elements[k].value = existing[k] || "";
      });
    }
    bindCancel();
  }

  // Learning requests (public.learning_requests)
  async function loadRequests() {
    const user = currentUser();
    if (!user) {
      cache.sentRequests = [];
      cache.incomingRequests = [];
      return;
    }

    const { data, error } = await sb
      .from("learning_requests")
      .select("*")
      .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Load learning_requests error:", error);
      return;
    }

    const rows = data || [];
    const profileIds = [...new Set(rows.flatMap(r => [r.sender_id, r.receiver_id]).filter(id => id && id !== user.id))];
    let profileMap = {};
    if (profileIds.length) {
      const { data: profiles } = await sb
        .from("profiles")
        .select("id, full_name, username")
        .in("id", profileIds);
      profileMap = Object.fromEntries((profiles || []).map(p => [p.id, profileDisplayName(p)]));
    }

    cache.sentRequests = rows
      .filter(r => r.sender_id === user.id)
      .map(r => ({ ...r, name: profileMap[r.receiver_id] || "SkillNet member" }));

    cache.incomingRequests = rows
      .filter(r => r.receiver_id === user.id)
      .map(r => ({ ...r, name: profileMap[r.sender_id] || "SkillNet member" }));
  }

  function renderRequests() {
    const panels = $$("#page-requests .two-panel > .panel");
    [cache.incomingRequests, cache.sentRequests].forEach((items, i) => {
      const panel = panels[i];
      if (!panel) return;
      panel.querySelector(".sn-request-list")?.remove();
      const empty = panel.querySelector(".empty-state");
      if (empty) empty.style.display = items.length ? "none" : "block";
      const list = document.createElement("div");
      list.className = "sn-request-list sn-list";
      list.innerHTML = items.map(item => `
        <article class="sn-card">
          <h3>${esc(item.name)}</h3>
          ${item.skill_name ? `<p><span class="sn-chip">${esc(item.skill_name)}</span></p>` : ""}
          ${item.message ? `<p>${esc(item.message)}</p>` : ""}
          <p>Request ${esc(String(item.status || "Pending").toLowerCase())}</p>
          <small>${new Date(item.created_at || Date.now()).toLocaleDateString()}</small>
          ${i === 0 && item.status === "Pending" ? `
            <div class="sn-inline-actions">
              <button class="btn btn-primary btn-small" data-request-action="accept" data-request-id="${esc(item.id)}" data-request-sender="${esc(item.sender_id)}">Accept</button>
              <button class="btn btn-outline btn-small" data-request-action="decline" data-request-id="${esc(item.id)}" data-request-sender="${esc(item.sender_id)}">Decline</button>
            </div>` : ""}
        </article>`).join("");
      panel.appendChild(list);
      const count = panel.querySelector(".count-pill");
      if (count) count.textContent = String(items.length);
    });
  }

  // Learning Progress (public.learning_progress)
  async function loadProgress() {
    const user = currentUser();
    if (!user) { cache.progress = []; return; }
    const { data, error } = await sb
      .from("learning_progress")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    if (error) console.error("Load learning_progress error:", error);
    cache.progress = data || [];
  }

  function addOrEditProgress(existing = null) {
    const user = currentUser();
    if (!user) return;
    const body = `<form class="sn-form">
      ${field("Skill name", "skill_name", "e.g. English speaking", "text", true)}
      ${field("Progress (%)", "percent", "0 - 100", "number", true)}
      ${field("Completed sessions", "completed_sessions", "0", "number", true)}
      ${area("Notes (optional)", "notes", "What have you practiced?")}
      ${actions}
    </form>`;

    openModal(existing ? "Update learning progress" : "Track skill progress", body, async (fd, form) => {
      const skillName = String(fd.get("skill_name") || "").trim();
      const percent = Math.max(0, Math.min(100, Number(fd.get("percent") || 0)));
      const completedSessions = Math.max(0, Number(fd.get("completed_sessions") || 0));
      const notes = String(fd.get("notes") || "").trim();
      if (!skillName) return;

      const submitBtn = $('button[type="submit"]', form);
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving...";

      try {
        const { error } = await sb.from("learning_progress").upsert(
          {
            user_id: user.id,
            skill_name: skillName,
            percent,
            completed_sessions: completedSessions,
            notes,
            updated_at: new Date().toISOString()
          },
          { onConflict: "user_id,skill_name" }
        );
        if (error) throw error;

        await loadProgress();
        renderDashboard();
        renderCommunityPages();
        closeModal();
      } catch (error) {
        console.error("Save progress error:", error);
        alertMsg("Gagal menyimpan progres belajar.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Save";
      }
    });

    const form = $(".sn-modal form");
    if (form) {
      form.elements.percent.min = "0";
      form.elements.percent.max = "100";
      form.elements.completed_sessions.min = "0";
      if (existing) {
        form.elements.skill_name.value = existing.skill_name;
        form.elements.percent.value = existing.percent;
        form.elements.completed_sessions.value = existing.completed_sessions;
        form.elements.notes.value = existing.notes || "";
      } else {
        form.elements.percent.value = "10";
        form.elements.completed_sessions.value = "1";
      }
    }
    bindCancel();
  }

  // Achievements (public.achievements)
  async function loadAchievements() {
    const user = currentUser();
    if (!user) { cache.achievements = []; return; }
    const { data, error } = await sb
      .from("achievements")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    if (error) console.error("Load achievements error:", error);
    cache.achievements = data || [];
  }

  async function syncAchievements() {
    const user = currentUser();
    if (!user) return;

    const definitions = [
      {
        code: "first_skill",
        title: "First skill added",
        description: "Add a skill you can teach or want to learn.",
        unlocked: cache.skills.length > 0
      },
      {
        code: "first_match",
        title: "First partner connection",
        description: "Connect with a learning partner via SkillNet.",
        unlocked: cache.matchesCount > 0 || cache.sentRequests.some(r => r.status === "Accepted") || cache.incomingRequests.some(r => r.status === "Accepted")
      },
      {
        code: "first_session",
        title: "First learning session",
        description: "Schedule your first knowledge exchange.",
        unlocked: cache.sessions.length > 0
      },
      {
        code: "first_portfolio",
        title: "First portfolio project",
        description: "Showcase something you have created.",
        unlocked: cache.portfolio.length > 0
      },
      {
        code: "first_review",
        title: "First community review",
        description: "Receive or share feedback with a learning partner.",
        unlocked: cache.reviews.length > 0
      }
    ];

    const now = new Date().toISOString();
    const existingMap = Object.fromEntries(cache.achievements.map(a => [a.code, a]));
    const rowsToUpsert = definitions
      .filter(def => {
        const prev = existingMap[def.code];
        return !prev || prev.unlocked !== def.unlocked;
      })
      .map(def => ({
        user_id: user.id,
        code: def.code,
        title: def.title,
        description: def.description,
        unlocked: def.unlocked,
        unlocked_at: def.unlocked ? (existingMap[def.code]?.unlocked_at || now) : null
      }));

    if (rowsToUpsert.length) {
      const { error } = await sb
        .from("achievements")
        .upsert(rowsToUpsert, { onConflict: "user_id,code" });
      if (error) console.error("Sync achievements error:", error);
      await loadAchievements();
    }
  }

  // Reviews received (public.reviews)
  async function loadReviews() {
    const user = currentUser();
    if (!user) { cache.reviews = []; return; }
    const { data, error } = await sb
      .from("reviews")
      .select("*")
      .eq("reviewed_user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Load reviews error:", error);
      cache.reviews = [];
      return;
    }

    const rows = data || [];
    const reviewerIds = [...new Set(rows.map(r => r.reviewer_id).filter(Boolean))];
    let reviewerMap = {};
    if (reviewerIds.length) {
      const { data: profiles } = await sb
        .from("profiles")
        .select("id, full_name, username")
        .in("id", reviewerIds);
      reviewerMap = Object.fromEntries((profiles || []).map(p => [p.id, profileDisplayName(p)]));
    }

    cache.reviews = rows.map(r => ({
      ...r,
      reviewerName: reviewerMap[r.reviewer_id] || "SkillNet member"
    }));
  }

  // Notifications
  async function loadNotifications() {
    const user = currentUser();
    if (!user) { cache.notifications = []; return; }
    const { data, error } = await sb
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) console.error("Load notifications error:", error);
    cache.notifications = data || [];
  }

  function renderNotifications() {
    const panel = $("#page-notifications .panel");
    if (!panel) return;
    const items = cache.notifications;
    panel.querySelector(".sn-notification-list")?.remove();
    const empty = panel.querySelector(".empty-state");
    if (empty) empty.style.display = items.length ? "none" : "block";
    const list = document.createElement("div");
    list.className = "sn-notification-list sn-list";
    list.innerHTML = items.map(x => `
      <article class="sn-card">
        <p>${esc(x.message)}</p>
        <small>${new Date(x.created_at).toLocaleString()} · ${x.is_read ? "Read" : "Unread"}</small>
        ${!x.is_read ? `<div class="sn-inline-actions"><button class="text-button" type="button" data-mark-notif-read="${esc(x.id)}">Mark as read</button></div>` : ""}
      </article>`).join("");
    panel.appendChild(list);
  }

  async function loadPartnerAndMatchCounts() {
    const user = currentUser();
    if (!user) {
      cache.partnerCount = 0;
      cache.matchesCount = 0;
      return;
    }
    const [profilesRes, matchesRes] = await Promise.all([
      sb.from("profiles").select("id", { count: "exact", head: true }).neq("id", user.id),
      sb.from("matches").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "connected")
    ]);
    if (!profilesRes.error) cache.partnerCount = profilesRes.count || 0;
    if (!matchesRes.error) cache.matchesCount = matchesRes.count || 0;
  }

  function computeOverallProgress() {
    if (cache.progress.length) {
      const total = cache.progress.reduce((sum, item) => sum + Number(item.percent || 0), 0);
      return Math.round(total / cache.progress.length);
    }
    return Math.min(100, cache.sessions.length * 10 + cache.portfolio.length * 5 + cache.skills.length * 3);
  }

  function renderDashboard() {
    const skills = cache.skills;
    const sessions = cache.sessions;
    const unlockedCount = cache.achievements.filter(a => a.unlocked).length;
    const stats = $$("#page-dashboard .stat-card strong");

    [cache.partnerCount, skills.length, sessions.length, unlockedCount].forEach((n, i) => {
      if (stats[i]) stats[i].textContent = String(n).padStart(2, "0");
    });

    const progress = computeOverallProgress();
    const ring = $("#page-dashboard .progress-ring");
    if (ring) ring.textContent = `${progress}%`;
    const ringCopy = $("#page-dashboard .progress-empty strong");
    if (ringCopy) ringCopy.textContent = progress ? "You are building momentum." : "Your journey starts here.";
    const ringText = $("#page-dashboard .progress-empty p");
    if (ringText) {
      ringText.textContent = progress
        ? "Keep adding skills, projects, and learning sessions."
        : "Add a skill or schedule a session to begin.";
    }
  }

  function renderCommunityPages() {
    const progressPanel = $("#page-progress .panel");
    if (progressPanel) {
      const empty = progressPanel.querySelector(".empty-state");
      if (empty) empty.style.display = "none";

      progressPanel.querySelector(".sn-progress-content")?.remove();
      const content = document.createElement("div");
      content.className = "sn-progress-content";
      const pct = computeOverallProgress();

      content.innerHTML = `
        <div class="sn-section-subhead">
          <strong>Overall activity: ${pct}%</strong>
          <button class="btn btn-primary btn-small" type="button" data-add-progress>＋ Track progress</button>
        </div>
        <article class="sn-card">
          <h3>${pct}% learning progress</h3>
          <div class="sn-progress-track"><span style="width:${pct}%"></span></div>
          <p>${cache.progress.length ? "Calculated from your tracked learning progress entries." : "Estimated from your saved skills, sessions, and portfolio projects."}</p>
        </article>
        <div class="sn-list">
          <article class="sn-card"><h3>${cache.skills.length} skills</h3><p>Skills added to your profile</p></article>
          <article class="sn-card"><h3>${cache.sessions.length} sessions</h3><p>Learning sessions scheduled</p></article>
          <article class="sn-card"><h3>${cache.portfolio.length} projects</h3><p>Portfolio projects added</p></article>
        </div>
        <div class="sn-list">
          ${cache.progress.map(item => `
            <article class="sn-card">
              <h3>${esc(item.skill_name)} · ${item.percent}%</h3>
              <div class="sn-progress-track"><span style="width:${item.percent}%"></span></div>
              <p>${item.completed_sessions} session(s) completed</p>
              ${item.notes ? `<p><small>${esc(item.notes)}</small></p>` : ""}
              <div class="sn-inline-actions">
                <button class="text-button" type="button" data-edit-progress="${esc(item.id)}">Update</button>
                <button class="text-button sn-danger" type="button" data-remove-progress="${esc(item.id)}">Remove</button>
              </div>
            </article>
          `).join("")}
        </div>`;
      progressPanel.appendChild(content);
    }

    const achievementsPanel = $("#page-achievements .panel");
    if (achievementsPanel) {
      const items = cache.achievements;
      achievementsPanel.querySelector(".sn-achievement-list")?.remove();
      const empty = achievementsPanel.querySelector(".empty-state");
      if (empty) empty.style.display = items.length ? "none" : "block";
      const list = document.createElement("div");
      list.className = "sn-achievement-list sn-list";
      list.innerHTML = items.map(x => `
        <article class="sn-card">
          <h3>${x.unlocked ? "✦" : "○"} ${esc(x.title)}</h3>
          <p>${esc(x.description)}</p>
          <span class="sn-chip">${x.unlocked ? "Unlocked" : "In progress"}</span>
        </article>`).join("");
      achievementsPanel.appendChild(list);
    }
  }

  // English / Indonesian text switch for the main app UI.
  const translations = {
    "Dashboard":"Dasbor","Find partners":"Cari Partner","My skills":"Keahlianku","Exchange requests":"Permintaan Pertukaran","Sessions":"Sesi","Messages":"Pesan","Progress":"Progres","Portfolio":"Portofolio","My profile":"Profil Saya","Achievements":"Pencapaian","Notifications":"Notifikasi","Settings":"Pengaturan","YOUR LEARNING SPACE":"RUANG BELAJARMU","Welcome back, ":"Selamat datang kembali, ","Find your learning partner.":"Temukan partner belajarmu.","My skills.":"Keahlianku.","Learning sessions.":"Sesi belajar.","My portfolio.":"Portofolioku.","Keep your information clear so people can get to know you.":"Lengkapi informasimu agar orang lain mengenalmu.","Show what you can teach and what you are excited to learn.":"Tampilkan keahlian yang bisa kamu ajarkan dan ingin kamu pelajari.","Plan your online or offline knowledge exchange.":"Rencanakan pertukaran pengetahuan secara online atau offline.","Collect projects and work that represent your skills.":"Kumpulkan proyek dan karya yang menunjukkan keahlianmu.","My work":"Karyaku","A space for your projects and creations.":"Tempat untuk proyek dan kreasimu.","＋ Add project":"＋ Tambah proyek","＋ Add skill":"＋ Tambah keahlian","＋ Create session":"＋ Buat sesi","Edit profile":"Edit profil","Language":"Bahasa","Choose your preferred language.":"Pilih bahasa yang kamu inginkan.","Learning preference":"Preferensi belajar","Choose how you prefer to meet.":"Pilih cara belajar yang kamu sukai.","Account":"Akun","Manage your sign-in and profile details.":"Kelola login dan detail profilmu.","Save":"Simpan","Cancel":"Batal","Search":"Cari","Smart matching":"Pencocokan cerdas","Manual search":"Pencarian manual","Skills I can teach":"Keahlian yang bisa kuajarkan","Skills I want to learn":"Keahlian yang ingin kupelajari","Upcoming sessions":"Sesi mendatang","No sessions scheduled":"Belum ada sesi terjadwal","Your work deserves to be seen.":"Karyamu layak untuk ditampilkan.","Your learning wishlist is empty":"Daftar keinginan belajarmu masih kosong","No teaching skills yet":"Belum ada keahlian untuk diajarkan"
  };
  const langKey = () => `skillnet_language_${currentUser()?.id || "guest"}`;

  function applyLanguage(lang) {
    localStorage.setItem(langKey(), lang);
    document.documentElement.lang = lang === "id" ? "id" : "en";
    const walker = document.createTreeWalker(document.querySelector("#screen-app") || document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const reverse = Object.fromEntries(Object.entries(translations).map(([a, b]) => [b, a]));
    nodes.forEach(node => {
      const original = node.nodeValue;
      const trimmed = original.trim();
      if (lang === "id" && translations[trimmed]) {
        node.nodeValue = original.replace(trimmed, translations[trimmed]);
      } else if (lang !== "id" && reverse[trimmed]) {
        node.nodeValue = original.replace(trimmed, reverse[trimmed]);
      }
    });
    const title = $("#page-title");
    if (title) {
      const page = title.textContent.trim();
      title.textContent = lang === "id" ? (translations[page] || page) : (reverse[page] || page);
    }
  }

  async function refreshAll() {
    if (!currentUser()) {
      cache.skills = [];
      cache.skillOffers = [];
      cache.portfolio = [];
      cache.sessions = [];
      cache.sentRequests = [];
      cache.incomingRequests = [];
      cache.progress = [];
      cache.achievements = [];
      cache.reviews = [];
      cache.notifications = [];
      cache.partnerCount = 0;
      cache.matchesCount = 0;
      return;
    }

    await Promise.all([
      loadSkills(),
      loadPortfolio(),
      loadSessions(),
      loadRequests(),
      loadProgress(),
      loadAchievements(),
      loadReviews(),
      loadNotifications(),
      loadPartnerAndMatchCounts()
    ]);

    await syncAchievements();

    renderSkills();
    renderPortfolio();
    renderSessions();
    renderProfile();
    renderRequests();
    renderNotifications();
    renderDashboard();
    renderCommunityPages();
    syncSettingsUI();
  }

  function syncSettingsUI() {
    const settingsSelects = $$("#page-settings .settings-row select");
    if (settingsSelects[0]) {
      const savedLang = localStorage.getItem(langKey()) || "en";
      settingsSelects[0].value = savedLang === "id" ? "Bahasa Indonesia" : "English";
      applyLanguage(savedLang);
    }
    if (settingsSelects[1] && state.profile?.method) {
      settingsSelects[1].value = state.profile.method;
    }
  }

  // Click handlers
  document.addEventListener("click", async event => {
    const target = event.target.closest("button");
    if (!target) return;

    if (target.closest("#page-my-skills") && (target.textContent.includes("Add skill") || target.textContent.includes("Tambah keahlian"))) {
      const panel = target.closest(".panel");
      const type = $$("#page-my-skills .panel").indexOf(panel) === 0 ? "teach" : "learn";
      addSkill(type);
      return;
    }

    if (target.closest("#page-portfolio") && (target.textContent.includes("Add project") || target.textContent.includes("Tambah proyek"))) {
      addProject();
      return;
    }

    if (target.closest("#page-profile") && (target.textContent.includes("Edit profile") || target.textContent.includes("Edit profil"))) {
      editProfile();
      return;
    }

    if (target.closest("#page-settings") && target.textContent.includes("Manage account")) {
      const user = currentUser();
      if (!user) return;
      const displayName = state.profile?.full_name || state.profile?.username || user.email;
      openModal("Account details", `
        <div class="sn-card">
          <h3>${esc(displayName)}</h3>
          <p>${esc(user.email)}</p>
          <p><small>Connected to Supabase Auth & Postgres.</small></p>
        </div>
        <div class="sn-actions">
          <button type="button" class="btn btn-outline" data-sn-cancel>Close</button>
          <button type="button" class="btn btn-primary" data-account-logout>Log out</button>
        </div>`, () => {});
      $("[data-account-logout]")?.addEventListener("click", async () => {
        await sb.auth.signOut();
        state.session = null;
        state.user = null;
        state.profile = null;
        closeModal();
        window.SkillNetAuth?.emitAuthChanged();
        window.SkillNetAuth?.showScreen("home");
      });
      bindCancel();
      return;
    }

    if (target.closest("#page-sessions") && (target.textContent.includes("Create session") || target.textContent.includes("Buat sesi"))) {
      createSession();
      return;
    }

    if (target.hasAttribute("data-add-progress")) {
      addOrEditProgress();
      return;
    }

    const editProgressId = target.dataset.editProgress;
    if (editProgressId) {
      const item = cache.progress.find(x => x.id === editProgressId);
      if (item) addOrEditProgress(item);
      return;
    }

    const removeProgressId = target.dataset.removeProgress;
    if (removeProgressId) {
      const { error } = await sb.from("learning_progress").delete().eq("id", removeProgressId).eq("user_id", currentUser()?.id);
      if (error) { alertMsg("Gagal menghapus progres."); return; }
      await loadProgress();
      renderDashboard();
      renderCommunityPages();
      return;
    }

    const editSkill = target.dataset.editSkill;
    if (editSkill) {
      const item = cache.skills.find(x => x.id === editSkill);
      if (item) addSkill(item.type, item);
      return;
    }

    const removeSkill = target.dataset.removeSkill;
    if (removeSkill) {
      const { error } = await sb.from("skills").delete().eq("id", removeSkill).eq("user_id", currentUser()?.id);
      if (error) { alertMsg("Gagal menghapus skill."); return; }
      await loadSkills();
      await syncAchievements();
      renderSkills();
      renderDashboard();
      renderCommunityPages();
      window.SkillNetMatching?.render();
      return;
    }

    const editProject = target.dataset.editProject;
    if (editProject) {
      const item = cache.portfolio.find(x => x.id === editProject);
      if (item) addProject(item);
      return;
    }

    const removeProject = target.dataset.removeProject;
    if (removeProject) {
      const { error } = await sb.from("portfolio").delete().eq("id", removeProject).eq("user_id", currentUser()?.id);
      if (error) { alertMsg("Gagal menghapus project."); return; }
      await loadPortfolio();
      await syncAchievements();
      renderPortfolio();
      renderDashboard();
      renderCommunityPages();
      return;
    }

    const editSession = target.dataset.editSession;
    if (editSession) {
      const item = cache.sessions.find(x => x.id === editSession);
      if (item) createSession(item);
      return;
    }

    const removeSession = target.dataset.removeSession;
    if (removeSession) {
      const { error } = await sb.from("learning_sessions").delete().eq("id", removeSession).eq("creator_id", currentUser()?.id);
      if (error) { alertMsg("Gagal membatalkan sesi."); return; }
      await loadSessions();
      await syncAchievements();
      renderSessions();
      renderDashboard();
      renderCommunityPages();
      return;
    }

    const requestAction = target.dataset.requestAction;
    if (requestAction) {
      const user = currentUser();
      const status = requestAction === "accept" ? "Accepted" : "Declined";
      const senderId = target.dataset.requestSender;
      const { error } = await sb
        .from("learning_requests")
        .update({ status })
        .eq("id", target.dataset.requestId)
        .eq("receiver_id", user?.id);
      if (error) {
        alertMsg("Gagal memperbarui permintaan.");
        return;
      }

      if (status === "Accepted" && user && senderId) {
        await sb.from("matches").upsert(
          { user_id: user.id, partner_id: senderId, status: "connected" },
          { onConflict: "user_id,partner_id" }
        );
        const [p1, p2] = orderedPair(user.id, senderId);
        await sb.from("conversations").upsert(
          { participant_one: p1, participant_two: p2 },
          { onConflict: "participant_one,participant_two" }
        );
      }

      await refreshAll();
      window.SkillNetMessages?.refresh();
      return;
    }

    const notifId = target.dataset.markNotifRead;
    if (notifId) {
      await sb.from("notifications").update({ is_read: true }).eq("id", notifId).eq("user_id", currentUser()?.id);
      await loadNotifications();
      renderNotifications();
      return;
    }

    if (target.dataset.page) {
      const page = target.dataset.page;
      if (page === "find-partners") window.SkillNetMatching?.render();
      if (page === "messages") window.SkillNetMessages?.refresh();
      if (["requests", "notifications", "dashboard", "progress", "achievements", "profile"].includes(page)) {
        refreshAll();
      }
    }
  });

  // Settings selectors
  const settingsSelects = $$("#page-settings .settings-row select");
  if (settingsSelects[0]) {
    settingsSelects[0].addEventListener("change", () => {
      applyLanguage(settingsSelects[0].value === "Bahasa Indonesia" ? "id" : "en");
    });
  }
  if (settingsSelects[1]) {
    settingsSelects[1].addEventListener("change", async () => {
      const user = currentUser();
      if (!user) return;
      const method = settingsSelects[1].value;
      const { error } = await sb
        .from("profiles")
        .update({ method })
        .eq("id", user.id);
      if (error) {
        alertMsg("Gagal menyimpan preferensi belajar.");
        return;
      }
      if (state.profile) state.profile.method = method;
      alertMsg("Learning preference saved.");
    });
  }

  window.addEventListener("skillnet:auth-changed", () => {
    refreshAll();
  });

  window.SkillNetMain = {
    refreshAll,
    openModal,
    closeModal,
    getSkills: () => cache.skills,
    getSentRequests: () => cache.sentRequests
  };

  if (currentUser()) {
    refreshAll();
  }
})();
