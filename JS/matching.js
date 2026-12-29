

(() => {
  "use strict";

  const { sb, state } = window.SkillNetDB || {};
  if (!sb) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  let loadedPartners = [];

  async function fetchPartners() {
    const user = state.user;
    if (!user) return [];

    const [profilesRes, skillsRes, offersRes, requestsRes, reviewsRes, matchesRes] = await Promise.all([
      sb.from("profiles").select("id, username, full_name, location, level, method, bio").neq("id", user.id),
      sb.from("skills").select("user_id, name, level, type"),
      sb.from("skill_offers").select("user_id, skill_name, level, method, is_active").eq("is_active", true),
      sb.from("learning_requests").select("receiver_id, status").eq("sender_id", user.id),
      sb.from("reviews").select("reviewed_user_id, rating"),
      sb.from("matches").select("partner_id, status").eq("user_id", user.id)
    ]);

    if (profilesRes.error) {
      console.error("Fetch partners error:", profilesRes.error);
      return [];
    }

    const skillsByUser = {};
    (skillsRes.data || []).forEach(skill => {
      if (!skillsByUser[skill.user_id]) skillsByUser[skill.user_id] = { teach: [], learn: [] };
      if (skill.type === "teach") skillsByUser[skill.user_id].teach.push(skill.name);
      if (skill.type === "learn") skillsByUser[skill.user_id].learn.push(skill.name);
    });

    const offersByUser = {};
    (offersRes.data || []).forEach(offer => {
      if (!offersByUser[offer.user_id]) offersByUser[offer.user_id] = [];
      if (!offersByUser[offer.user_id].includes(offer.skill_name)) {
        offersByUser[offer.user_id].push(offer.skill_name);
      }
    });

    const sentStatusByReceiver = Object.fromEntries(
      (requestsRes.data || []).map(r => [r.receiver_id, r.status])
    );

    const existingMatchStatus = Object.fromEntries(
      (matchesRes.data || []).map(m => [m.partner_id, m.status])
    );

    const ratingsByUser = {};
    (reviewsRes.data || []).forEach(rev => {
      if (!ratingsByUser[rev.reviewed_user_id]) ratingsByUser[rev.reviewed_user_id] = { sum: 0, count: 0 };
      ratingsByUser[rev.reviewed_user_id].sum += Number(rev.rating || 0);
      ratingsByUser[rev.reviewed_user_id].count += 1;
    });

    const myLearnSkills = (skillsByUser[user.id]?.learn || []).map(s => s.toLowerCase());

    const partners = (profilesRes.data || []).map(profile => {
      const userSkills = skillsByUser[profile.id] || { teach: [], learn: [] };
      const offers = offersByUser[profile.id]?.length ? offersByUser[profile.id] : userSkills.teach;
      const matchedSkills = offers.filter(skill =>
        myLearnSkills.some(w => skill.toLowerCase().includes(w) || w.includes(skill.toLowerCase()))
      );
      const ratingInfo = ratingsByUser[profile.id];
      const avgRating = ratingInfo ? (ratingInfo.sum / ratingInfo.count).toFixed(1) : null;

      return {
        id: profile.id,
        name: profile.full_name || profile.username || "SkillNet member",
        location: profile.location || "Location not added",
        level: profile.level || "Beginner",
        method: profile.method || "Online and offline",
        teaches: offers,
        learns: userSkills.learn,
        matchedSkills,
        requestStatus: sentStatusByReceiver[profile.id] || null,
        matchStatus: existingMatchStatus[profile.id] || (sentStatusByReceiver[profile.id] === "Accepted" ? "connected" : sentStatusByReceiver[profile.id] ? "requested" : "suggested"),
        avgRating,
        reviewCount: ratingInfo?.count || 0,
        score: matchedSkills.length
      };
    });

    // Persist smart match scores into public.matches
    if (partners.length) {
      const matchRows = partners.map(p => ({
        user_id: user.id,
        partner_id: p.id,
        score: p.score,
        matched_skills: p.matchedSkills,
        status: p.matchStatus,
        updated_at: new Date().toISOString()
      }));
      const { error: matchErr } = await sb
        .from("matches")
        .upsert(matchRows, { onConflict: "user_id,partner_id" });
      if (matchErr) console.error("Sync matches error:", matchErr);
    }

    return partners;
  }

  async function renderMatches(query = "", level = "All levels") {
    const panel = $("#page-find-partners .panel");
    if (!panel) return;

    if (!state.user) {
      panel.querySelector(".sn-matching-module")?.remove();
      return;
    }

    loadedPartners = await fetchPartners();

    const search = query.trim().toLowerCase();
    const matches = loadedPartners
      .filter(partner =>
        (level === "All levels" || partner.level === level) &&
        (!search || [partner.name, partner.location, ...partner.teaches, ...partner.learns]
          .join(" ").toLowerCase().includes(search))
      )
      .sort((a, b) => b.score - a.score);

    panel.querySelector(".sn-matching-module")?.remove();
    const placeholderEmpty = panel.querySelector(":scope > .empty-state");
    if (placeholderEmpty) placeholderEmpty.style.display = "none";

    const wrapper = document.createElement("div");
    wrapper.className = "sn-matching-module";
    wrapper.innerHTML = `
      <p class="sn-result-count">${matches.length} registered member${matches.length === 1 ? "" : "s"} found</p>
      <div class="sn-list">
        ${matches.map(partner => `
          <article class="sn-card">
            <h3>${esc(partner.name)}</h3>
            <p>⌖ ${esc(partner.location)} · ${esc(partner.level)}${partner.avgRating ? ` · ★ ${partner.avgRating} (${partner.reviewCount})` : ""}</p>
            <p><strong>Skill offers</strong><br>${
              partner.teaches.length
                ? partner.teaches.map(skill => `<span class="sn-chip">${esc(skill)}</span>`).join(" ")
                : `<small>No teaching offers listed</small>`
            }</p>
            <p><strong>Wants to learn</strong><br>${
              partner.learns.length
                ? partner.learns.map(skill => `<span class="sn-chip">${esc(skill)}</span>`).join(" ")
                : `<small>No learning goals listed</small>`
            }</p>
            <p>${esc(partner.method)}</p>
            <div class="sn-inline-actions">
              <button
                class="btn btn-outline btn-small"
                type="button"
                data-skillnet-connect="${esc(partner.id)}"
                ${partner.requestStatus ? "disabled" : ""}
              >${partner.requestStatus ? `Request ${esc(partner.requestStatus.toLowerCase())}` : "Send learning request"}</button>
              <button
                class="btn btn-primary btn-small"
                type="button"
                data-skillnet-message-id="${esc(partner.id)}"
                data-skillnet-message-name="${esc(partner.name)}"
              >Message</button>
              <button
                class="text-button"
                type="button"
                data-skillnet-review-id="${esc(partner.id)}"
                data-skillnet-review-name="${esc(partner.name)}"
              >★ Review</button>
            </div>
          </article>
        `).join("") || `<div class="sn-empty">No matching members yet. Try another keyword or invite friends to register on SkillNet.</div>`}
      </div>`;
    panel.appendChild(wrapper);
  }

  async function sendRequest(partner) {
    const user = state.user;
    if (!user) return;

    const chosenSkill = partner.matchedSkills[0] || partner.teaches[0] || "";
    const { error } = await sb.from("learning_requests").insert({
      sender_id: user.id,
      receiver_id: partner.id,
      skill_name: chosenSkill,
      status: "Pending"
    });

    if (error) {
      console.error("Send learning request error:", error);
      window.SkillNetToast?.show("Gagal mengirim learning request.", "error");
      return;
    }

    await sb.from("matches").upsert(
      { user_id: user.id, partner_id: partner.id, score: partner.score, matched_skills: partner.matchedSkills, status: "requested", updated_at: new Date().toISOString() },
      { onConflict: "user_id,partner_id" }
    );

    window.SkillNetToast?.show(`Learning request berhasil dikirim ke ${partner.name}.`, "success");
    await Promise.all([
      renderMatches(
        $(".search-controls input", $("#page-find-partners .panel"))?.value || "",
        $(".search-controls select", $("#page-find-partners .panel"))?.value || "All levels"
      ),
      window.SkillNetMain?.refreshAll()
    ]);
  }

  function openReviewModal(partnerId, partnerName) {
    const user = state.user;
    if (!user || !window.SkillNetMain?.openModal) return;

    const body = `<form class="sn-form">
      <div class="sn-field">
        <label>Rating</label>
        <select name="rating" required>
          <option value="5">★★★★★ (5) — Excellent</option>
          <option value="4">★★★★☆ (4) — Very good</option>
          <option value="3">★★★☆☆ (3) — Good</option>
          <option value="2">★★☆☆☆ (2) — Fair</option>
          <option value="1">★☆☆☆☆ (1) — Poor</option>
        </select>
      </div>
      <div class="sn-field">
        <label>Comment</label>
        <textarea name="comment" placeholder="Share your learning experience with ${esc(partnerName)}..." maxlength="500"></textarea>
      </div>
      <div class="sn-actions">
        <button type="button" class="btn btn-outline" data-sn-cancel>Cancel</button>
        <button class="btn btn-primary" type="submit">Submit review</button>
      </div>
    </form>`;

    window.SkillNetMain.openModal(`Review ${partnerName}`, body, async (fd, form) => {
      const rating = Number(fd.get("rating") || 5);
      const comment = String(fd.get("comment") || "").trim();
      const submitBtn = $('button[type="submit"]', form);
      submitBtn.disabled = true;
      submitBtn.textContent = "Submitting...";

      try {
        const { error } = await sb.from("reviews").insert({
          reviewer_id: user.id,
          reviewed_user_id: partnerId,
          rating,
          comment
        });
        if (error) throw error;

        window.SkillNetMain.closeModal();
        window.SkillNetToast?.show(`Terima kasih! Ulasan untuk ${partnerName} berhasil disimpan.`, "success");
        await Promise.all([
          renderMatches(
            $(".search-controls input", $("#page-find-partners .panel"))?.value || "",
            $(".search-controls select", $("#page-find-partners .panel"))?.value || "All levels"
          ),
          window.SkillNetMain.refreshAll()
        ]);
      } catch (err) {
        console.error("Submit review error:", err);
        window.SkillNetToast?.show("Gagal mengirim ulasan.", "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit review";
      }
    });

    document.querySelector("[data-sn-cancel]")?.addEventListener("click", () => window.SkillNetMain.closeModal());
  }

  function initMatching() {
    const panel = $("#page-find-partners .panel");
    if (!panel || panel.dataset.matchingModuleReady === "true") return;
    panel.dataset.matchingModuleReady = "true";

    const searchInput = $(".search-controls input", panel);
    const levelSelect = $(".search-controls select", panel);
    const searchButton = $(".search-controls button", panel);
    const runSearch = () => renderMatches(searchInput?.value || "", levelSelect?.value || "All levels");

    searchButton?.addEventListener("click", runSearch);
    searchInput?.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        runSearch();
      }
    });
    levelSelect?.addEventListener("change", runSearch);

    $$(".tab-button", panel).forEach(btn => {
      btn.addEventListener("click", () => {
        $$(".tab-button", panel).forEach(x => x.classList.toggle("is-selected", x === btn));
        if (searchInput) {
          searchInput.placeholder = btn.textContent.includes("Manual")
            ? "Search people or skills..."
            : "Search a skill, e.g. UI design";
        }
      });
    });

    panel.addEventListener("click", event => {
      const connectButton = event.target.closest("[data-skillnet-connect]");
      if (connectButton) {
        const partner = loadedPartners.find(p => p.id === connectButton.dataset.skillnetConnect);
        if (partner && !partner.requestStatus) sendRequest(partner);
        return;
      }

      const msgButton = event.target.closest("[data-skillnet-message-id]");
      if (msgButton) {
        const partnerId = msgButton.dataset.skillnetMessageId;
        const partnerName = msgButton.dataset.skillnetMessageName;
        window.SkillNetAuth?.showScreen("app", { page: "messages" });
        window.SkillNetMessages?.openWithPartner(partnerId, partnerName);
        return;
      }

      const reviewButton = event.target.closest("[data-skillnet-review-id]");
      if (reviewButton) {
        openReviewModal(
          reviewButton.dataset.skillnetReviewId,
          reviewButton.dataset.skillnetReviewName || "Partner"
        );
      }
    });

    if (state.user) renderMatches();
  }

  window.addEventListener("skillnet:auth-changed", () => {
    renderMatches();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMatching, { once: true });
  } else {
    initMatching();
  }

  window.SkillNetMatching = {
    render: () => renderMatches(
      $(".search-controls input", $("#page-find-partners .panel"))?.value || "",
      $(".search-controls select", $("#page-find-partners .panel"))?.value || "All levels"
    )
  };
})();