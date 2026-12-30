(() => {
  const sb = window.SkillNetDB?.sb;
  if (!sb) return;

  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  function navigate(page) {
    const btn = document.createElement("button");
    btn.dataset.page = page;
    btn.hidden = true;
    document.body.appendChild(btn);
    btn.click();
    btn.remove();
  }

  async function open(memberId) {
    if (!memberId) return;
    window.SkillNetPublicMemberId = memberId;
    navigate("public-profile");
    await load(memberId);
  }

  async function load(memberId) {
    const el = $("#public-profile-content");
    if (!el) return;
    el.innerHTML = "<p>Memuat profil...</p>";

    const [{ data: user, error }, { data: skills }, { data: reviews }] =
      await Promise.all([
        sb.from("profiles").select("*").eq("id", memberId).single(),
        sb.from("skills").select("*").eq("user_id", memberId),
        sb.from("reviews").select("rating").eq("reviewed_user_id", memberId)
      ]);

    if (error || !user) {
      el.innerHTML = "<p>Profil tidak ditemukan.</p>";
      return;
    }

    const ratings = reviews || [];
    const average = ratings.length
      ? (ratings.reduce((sum, r) => sum + Number(r.rating || 0), 0) / ratings.length).toFixed(1)
      : "0.0";

    const offers = (skills || []).filter(s => s.type === "teach");
    const learns = (skills || []).filter(s => s.type === "learn");

    el.innerHTML = `
      <div class="sn-public-profile-hero">
        <div class="sn-public-profile-avatar-wrap">
          <img class="sn-public-profile-avatar"
            src="${esc(user.avatar_url || "https://placehold.co/120x120?text=User")}"
            alt="Foto profil">
        </div>
        <h2>${esc(user.full_name || user.username || "Member")}</h2>
        <p>@${esc(user.username || "member")}</p>
        <p>${esc(user.location || "Lokasi belum diatur")}</p>
        <p>${esc(user.bio || "Belum ada bio.")}</p>
      </div>

      <div class="sn-profile-stats">
        <div><strong>${offers.length}</strong><span>Skill Ditawarkan</span></div>
        <div><strong>${learns.length}</strong><span>Ingin Dipelajari</span></div>
        <div><strong>${ratings.length}</strong><span>Reviews</span></div>
        <div><strong>${average}</strong><span>Rating</span></div>
      </div>

      <h3>Skill yang Bisa Diajarkan</h3>
      <div class="sn-profile-skills">
        ${offers.length ? offers.map(s => `
          <span class="sn-profile-skill">${esc(s.name)} · ${esc(s.level || "Pemula")}</span>
        `).join("") : "<p>Belum ada skill.</p>"}
      </div>

      <h3>Skill yang Ingin Dipelajari</h3>
      <div class="sn-profile-skills">
        ${learns.length ? learns.map(s => `
          <span class="sn-profile-skill">${esc(s.name)} · ${esc(s.level || "Pemula")}</span>
        `).join("") : "<p>Belum ada skill.</p>"}
      </div>

      <div class="sn-profile-actions">
        <button type="button" class="btn btn-outline btn-small" data-page="find-partners">← Back to Partners</button>
        <button type="button" class="btn btn-outline btn-small" data-open-reviews="${esc(memberId)}">Lihat Reviews</button>
        <button type="button" class="btn btn-primary btn-small" data-open-portfolio="${esc(memberId)}">Lihat Portfolio</button>
      </div>
    `;
  }

  window.SkillNetProfile = { open, load };

  // ADD-ONLY: Add View Profile button to matching cards
  function addViewProfileButtons() {
    document.querySelectorAll(".sn-matching-module .sn-card").forEach(card => {
      const actions = card.querySelector(".sn-inline-actions");
      const messageButton = card.querySelector("[data-skillnet-message-id]");

      if (!actions || !messageButton) return;
      if (actions.querySelector("[data-skillnet-view-profile]")) return;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-outline btn-small";
      button.textContent = "View Profile";
      button.dataset.skillnetViewProfile = messageButton.dataset.skillnetMessageId;

      actions.appendChild(button);
    });
  }

  // Detect dynamically rendered matching cards
  const matchingRoot = document.getElementById("page-find-partners") || document.body;
  const profileObserver = new MutationObserver(() => {
    addViewProfileButtons();
  });

  profileObserver.observe(matchingRoot, {
    childList: true,
    subtree: true
  });

  // Run once immediately
  addViewProfileButtons();

  // Handle View Profile, Reviews, and Portfolio clicks
  document.addEventListener("click", event => {
    const viewBtn = event.target.closest("[data-skillnet-view-profile]");
    if (viewBtn) {
      const memberId = viewBtn.dataset.skillnetViewProfile;
      if (memberId && window.SkillNetProfile) {
        window.SkillNetProfile.open(memberId);
      }
      return;
    }

    const reviewsBtn = event.target.closest("[data-open-reviews]");
    if (reviewsBtn) {
      const memberId = reviewsBtn.dataset.openReviews;
      if (memberId && window.SkillNetReviews) {
        window.SkillNetReviews.open(memberId);
      }
      return;
    }

    const portfolioBtn = event.target.closest("[data-open-portfolio]");
    if (portfolioBtn) {
      const memberId = portfolioBtn.dataset.openPortfolio;
      if (memberId && window.SkillNetPortfolio) {
        window.SkillNetPortfolio.open(memberId);
      }
    }
  });
})();
