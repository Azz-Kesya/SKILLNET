

(() => {
  "use strict";

  const { sb, state } = window.SkillNetDB || {};
  if (!sb) {
    console.error("SkillNetDB atau Supabase belum tersedia.");
    return;
  }

  const $ = (selector, root = document) =>
    root.querySelector(selector);

  const $$ = (selector, root = document) =>
    [...root.querySelectorAll(selector)];

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));

  let loadedPartners = [];
  let isRendering = false;

  // ==========================================
  // HELPERS
  // ==========================================

  function getPanel() {
    return $("#page-find-partners .panel");
  }

  function showToast(message, type = "info") {
    window.SkillNetToast?.show(message, type);
  }

  function getSearchValues() {
    const panel = getPanel();

    return {
      query: $(".search-controls input", panel)?.value || "",
      level: $(".search-controls select", panel)?.value || "All levels"
    };
  }

  function getInitials(name) {
    return String(name || "S")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(word => word.charAt(0).toUpperCase())
      .join("") || "S";
  }

  function renderAvatar(url, name, className = "sn-partner-avatar") {
    const safeName = esc(name);

    if (url) {
      return `
        <img
          class="${className}"
          src="${esc(url)}"
          alt="${safeName}"
          loading="lazy"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
        >
        <span
          class="${className} sn-avatar-fallback"
          style="display:none"
        >
          ${esc(getInitials(name))}
        </span>
      `;
    }

    return `
      <span class="${className} sn-avatar-fallback">
        ${esc(getInitials(name))}
      </span>
    `;
  }

  // ==========================================
  // FETCH PARTNERS
  // ==========================================

  async function fetchPartners() {
    const user = state.user;
    if (!user) return [];

    const [
      profilesRes,
      skillsRes,
      offersRes,
      requestsRes,
      reviewsRes,
      matchesRes
    ] = await Promise.all([
      sb.from("profiles")
        .select(
          "id, username, full_name, avatar_url, location, level, method, bio"
        )
        .neq("id", user.id),

      sb.from("skills")
        .select("user_id, name, level, type"),

      sb.from("skill_offers")
        .select("user_id, skill_name, level, method, is_active")
        .eq("is_active", true),

      sb.from("learning_requests")
        .select("receiver_id, status")
        .eq("sender_id", user.id),

      sb.from("reviews")
        .select("reviewed_user_id, rating"),

      sb.from("matches")
        .select("partner_id, status")
        .eq("user_id", user.id)
    ]);

    if (profilesRes.error) {
      console.error("Fetch profiles error:", profilesRes.error);
      showToast("Gagal memuat daftar anggota.", "error");
      return [];
    }

    if (skillsRes.error) {
      console.error("Fetch skills error:", skillsRes.error);
    }

    if (offersRes.error) {
      console.error("Fetch offers error:", offersRes.error);
    }

    if (requestsRes.error) {
      console.error("Fetch requests error:", requestsRes.error);
    }

    if (reviewsRes.error) {
      console.error("Fetch reviews error:", reviewsRes.error);
    }

    if (matchesRes.error) {
      console.error("Fetch matches error:", matchesRes.error);
    }

    // GROUP SKILLS
    const skillsByUser = {};

    (skillsRes.data || []).forEach(skill => {
      if (!skillsByUser[skill.user_id]) {
        skillsByUser[skill.user_id] = {
          teach: [],
          learn: []
        };
      }

      if (skill.type === "teach") {
        skillsByUser[skill.user_id].teach.push(skill.name);
      }

      if (skill.type === "learn") {
        skillsByUser[skill.user_id].learn.push(skill.name);
      }
    });

    // GROUP OFFERS
    const offersByUser = {};

    (offersRes.data || []).forEach(offer => {
      if (!offersByUser[offer.user_id]) {
        offersByUser[offer.user_id] = [];
      }

      if (
        offer.skill_name &&
        !offersByUser[offer.user_id].includes(offer.skill_name)
      ) {
        offersByUser[offer.user_id].push(offer.skill_name);
      }
    });

    // REQUEST STATUS
    const sentStatusByReceiver = Object.fromEntries(
      (requestsRes.data || []).map(request => [
        request.receiver_id,
        request.status
      ])
    );

    // MATCH STATUS
    const existingMatchStatus = Object.fromEntries(
      (matchesRes.data || []).map(match => [
        match.partner_id,
        match.status
      ])
    );

    // RATINGS
    const ratingsByUser = {};

    (reviewsRes.data || []).forEach(review => {
      if (!ratingsByUser[review.reviewed_user_id]) {
        ratingsByUser[review.reviewed_user_id] = {
          sum: 0,
          count: 0
        };
      }

      ratingsByUser[review.reviewed_user_id].sum +=
        Number(review.rating || 0);

      ratingsByUser[review.reviewed_user_id].count += 1;
    });

    const myLearnSkills = (
      skillsByUser[user.id]?.learn || []
    ).map(skill => skill.toLowerCase());

    const partners = (profilesRes.data || []).map(profile => {
      const userSkills = skillsByUser[profile.id] || {
        teach: [],
        learn: []
      };

      const offers = offersByUser[profile.id]?.length
        ? offersByUser[profile.id]
        : userSkills.teach;

      const matchedSkills = offers.filter(skill =>
        myLearnSkills.some(wanted =>
          skill.toLowerCase().includes(wanted) ||
          wanted.includes(skill.toLowerCase())
        )
      );

      const ratingInfo = ratingsByUser[profile.id];

      const avgRating = ratingInfo
        ? (
            ratingInfo.sum / ratingInfo.count
          ).toFixed(1)
        : null;

      const requestStatus =
        sentStatusByReceiver[profile.id] || null;

      return {
        id: profile.id,
        username: profile.username || "user",
        name:
          profile.full_name ||
          profile.username ||
          "SkillNet Member",
        avatarUrl: profile.avatar_url || "",
        bio: profile.bio || "",
        location: profile.location || "Location not added",
        level: profile.level || "Beginner",
        method: profile.method || "Online and offline",

        teaches: offers,
        learns: userSkills.learn,
        matchedSkills,

        requestStatus,

        matchStatus:
          existingMatchStatus[profile.id] ||
          (
            requestStatus === "Accepted"
              ? "connected"
              : requestStatus
                ? "requested"
                : "suggested"
          ),

        avgRating,
        reviewCount: ratingInfo?.count || 0,
        score: matchedSkills.length
      };
    });

    // SYNC MATCH SCORES
    if (partners.length) {
      const matchRows = partners.map(partner => ({
        user_id: user.id,
        partner_id: partner.id,
        score: partner.score,
        matched_skills: partner.matchedSkills,
        status: partner.matchStatus,
        updated_at: new Date().toISOString()
      }));

      const { error } = await sb
        .from("matches")
        .upsert(matchRows, {
          onConflict: "user_id,partner_id"
        });

      if (error) {
        console.error("Sync matches error:", error);
      }
    }

    return partners;
  }

  // ==========================================
  // PUBLIC PARTNER PROFILE
  // ==========================================

  async function openPartnerProfile(partnerId) {
    if (!state.user || !partnerId) return;

    showToast("Loading partner profile...", "info");

    try {
      const [
        profileRes,
        skillsRes,
        reviewsRes
      ] = await Promise.all([
        sb.from("profiles")
          .select(
            "id, username, full_name, avatar_url, location, level, method, bio"
          )
          .eq("id", partnerId)
          .maybeSingle(),

        sb.from("skills")
          .select("user_id, name, level, type")
          .eq("user_id", partnerId),

        sb.from("reviews")
          .select("rating, comment")
          .eq("reviewed_user_id", partnerId)
      ]);

      if (profileRes.error) throw profileRes.error;
      if (skillsRes.error) throw skillsRes.error;
      if (reviewsRes.error) throw reviewsRes.error;

      const profile = profileRes.data;

      if (!profile) {
        showToast("Partner profile not found.", "error");
        return;
      }

      const skills = skillsRes.data || [];
      const reviews = reviewsRes.data || [];

      const teachingSkills = skills.filter(
        skill => skill.type === "teach"
      );

      const learningSkills = skills.filter(
        skill => skill.type === "learn"
      );

      const averageRating = reviews.length
        ? (
            reviews.reduce(
              (total, review) =>
                total + Number(review.rating || 0),
              0
            ) / reviews.length
          ).toFixed(1)
        : null;

      const renderSkills = items => {
        if (!items.length) {
          return `<p class="sn-profile-muted">No skills listed yet.</p>`;
        }

        return `
          <div class="sn-profile-chips">
            ${items.map(skill => `
              <span class="sn-chip">
                ${esc(skill.name)}
                ${
                  skill.level
                    ? `<small>${esc(skill.level)}</small>`
                    : ""
                }
              </span>
            `).join("")}
          </div>
        `;
      };

      const renderReviews = reviews.length
        ? reviews.map(review => `
            <div class="sn-profile-review">
              <strong>
                ★ ${esc(review.rating)}/5
              </strong>

              <p>
                ${esc(review.comment || "No comment provided.")}
              </p>
            </div>
          `).join("")
        : `
          <p class="sn-profile-muted">
            This member has no reviews yet.
          </p>
        `;

      const profileName =
        profile.full_name ||
        profile.username ||
        "SkillNet Member";

      const body = `
        <div class="sn-public-profile">

          <div class="sn-profile-hero">

            <div class="sn-profile-avatar-wrap">
              ${renderAvatar(
                profile.avatar_url,
                profileName,
                "sn-profile-avatar"
              )}
            </div>

            <div class="sn-profile-identity">
              <h2>${esc(profileName)}</h2>

              <p class="sn-profile-username">
                @${esc(profile.username || "user")}
              </p>

              <p>
                📍 ${esc(profile.location || "Location not added")}
              </p>

              <span class="sn-profile-level">
                ${esc(profile.level || "Beginner")}
              </span>
            </div>

          </div>

          <section class="sn-profile-section">
            <h3>About Me</h3>

            <p>
              ${esc(
                profile.bio ||
                "This user has not added a bio yet."
              )}
            </p>
          </section>

          <section class="sn-profile-section">
            <h3>Learning Method</h3>

            <p>
              ${esc(profile.method || "Not specified")}
            </p>
          </section>

          <section class="sn-profile-section">
            <h3>Skills Offered</h3>

            ${renderSkills(teachingSkills)}
          </section>

          <section class="sn-profile-section">
            <h3>Wants to Learn</h3>

            ${renderSkills(learningSkills)}
          </section>

          <section class="sn-profile-section">
            <h3>Ratings & Reviews</h3>

            <div class="sn-profile-rating">
              <strong>
                ★ ${averageRating || "No rating"}
              </strong>

              <span>
                ${reviews.length} review(s)
              </span>
            </div>

            ${renderReviews}
          </section>

          <div class="sn-profile-footer">
            <button
              type="button"
              class="btn btn-primary"
              data-profile-message="${esc(profile.id)}"
              data-profile-message-name="${esc(profileName)}"
            >
              Message ${esc(profileName)}
            </button>
          </div>

        </div>
      `;

      if (!window.SkillNetMain?.openModal) {
        console.error("SkillNetMain.openModal is unavailable.");
        showToast("Profile window is unavailable.", "error");
        return;
      }

      window.SkillNetMain.openModal(
        "Partner Profile",
        body
      );

      // MESSAGE FROM PROFILE
      const messageButton = document.querySelector(
        "[data-profile-message]"
      );

      messageButton?.addEventListener("click", () => {
        window.SkillNetMain.closeModal();

        window.SkillNetAuth?.showScreen(
          "app",
          { page: "messages" }
        );

        window.SkillNetMessages?.openWithPartner(
          profile.id,
          profileName
        );
      });

    } catch (error) {
      console.error("Open partner profile error:", error);

      showToast(
        "Failed to load partner profile. Check console for details.",
        "error"
      );
    }
  }

  // ==========================================
  // RENDER PARTNER CARD
  // ==========================================

  async function renderMatches(
    query = "",
    level = "All levels"
  ) {
    const panel = getPanel();

    if (!panel) {
      console.error(
        "Find Partners panel not found: #page-find-partners .panel"
      );
      return;
    }

    if (!state.user) {
      panel.querySelector(".sn-matching-module")?.remove();
      return;
    }

    if (isRendering) return;
    isRendering = true;

    try {
      loadedPartners = await fetchPartners();

      const search = query.trim().toLowerCase();

      const matches = loadedPartners
        .filter(partner =>
          (
            level === "All levels" ||
            partner.level === level
          ) &&
          (
            !search ||
            [
              partner.name,
              partner.username,
              partner.location,
              partner.bio,
              ...partner.teaches,
              ...partner.learns
            ]
              .join(" ")
              .toLowerCase()
              .includes(search)
          )
        )
        .sort((a, b) => b.score - a.score);

      panel.querySelector(".sn-matching-module")?.remove();

      const placeholderEmpty = panel.querySelector(
        ":scope > .empty-state"
      );

      if (placeholderEmpty) {
        placeholderEmpty.style.display = "none";
      }

      const wrapper = document.createElement("div");
      wrapper.className = "sn-matching-module";

      wrapper.innerHTML = `
        <p class="sn-result-count">
          ${matches.length}
          registered member${matches.length === 1 ? "" : "s"} found
        </p>

        <div class="sn-list">

          ${
            matches.map(partner => `
              <article class="sn-card">

                <div class="sn-partner-heading">

                  <div class="sn-partner-avatar-wrap">
                    ${renderAvatar(
                      partner.avatarUrl,
                      partner.name
                    )}
                  </div>

                  <div class="sn-partner-heading-info">
                    <h3>${esc(partner.name)}</h3>

                    <p>
                      @${esc(partner.username)}
                    </p>

                    <p>
                      📍 ${esc(partner.location)}
                      · ${esc(partner.level)}
                      ${
                        partner.avgRating
                          ? ` · ★ ${partner.avgRating} (${partner.reviewCount})`
                          : ""
                      }
                    </p>
                  </div>

                </div>

                <div class="sn-partner-details">

                  <p>
                    <strong>Skill offers</strong><br>

                    ${
                      partner.teaches.length
                        ? partner.teaches.map(skill => `
                            <span class="sn-chip">
                              ${esc(skill)}
                            </span>
                          `).join(" ")
                        : `<small>No teaching offers listed</small>`
                    }
                  </p>

                  <p>
                    <strong>Wants to learn</strong><br>

                    ${
                      partner.learns.length
                        ? partner.learns.map(skill => `
                            <span class="sn-chip">
                              ${esc(skill)}
                            </span>
                          `).join(" ")
                        : `<small>No learning goals listed</small>`
                    }
                  </p>

                  <p>
                    ${esc(partner.method)}
                  </p>

                </div>

                <div class="sn-inline-actions">

                  <button
                    class="btn btn-primary btn-small sn-view-profile-btn"
                    type="button"
                    data-skillnet-profile-id="${esc(partner.id)}"
                  >
                    View Profile
                  </button>

                  <button
                    class="btn btn-outline btn-small"
                    type="button"
                    data-skillnet-connect="${esc(partner.id)}"
                    ${partner.requestStatus ? "disabled" : ""}
                  >
                    ${
                      partner.requestStatus
                        ? `Request ${esc(partner.requestStatus.toLowerCase())}`
                        : "Send learning request"
                    }
                  </button>

                  <button
                    class="btn btn-outline btn-small"
                    type="button"
                    data-skillnet-message-id="${esc(partner.id)}"
                    data-skillnet-message-name="${esc(partner.name)}"
                  >
                    Message
                  </button>

                  <button
                    class="text-button"
                    type="button"
                    data-skillnet-review-id="${esc(partner.id)}"
                    data-skillnet-review-name="${esc(partner.name)}"
                  >
                    ★ Review
                  </button>

                </div>

              </article>
            `).join("")
          }

          ${
            matches.length
              ? ""
              : `
                <div class="sn-empty">
                  No matching members yet.
                  Try another keyword or invite friends
                  to register on SkillNet.
                </div>
              `
          }

        </div>
      `;

      panel.appendChild(wrapper);

      console.log(
        `SkillNet: rendered ${matches.length} partner card(s).`
      );

    } catch (error) {
      console.error("Render matches error:", error);
      showToast("Failed to display partners.", "error");
    } finally {
      isRendering = false;
    }
  }

  // ==========================================
  // SEND LEARNING REQUEST
  // ==========================================

  async function sendRequest(partner) {
    const user = state.user;
    if (!user || !partner) return;

    const chosenSkill =
      partner.matchedSkills[0] ||
      partner.teaches[0] ||
      "";

    if (!chosenSkill) {
      showToast(
        "Partner belum memiliki skill yang ditawarkan.",
        "error"
      );
      return;
    }

    const { error } = await sb
      .from("learning_requests")
      .insert({
        sender_id: user.id,
        receiver_id: partner.id,
        skill_name: chosenSkill,
        status: "Pending"
      });

    if (error) {
      console.error("Send learning request error:", error);

      showToast(
        "Gagal mengirim learning request.",
        "error"
      );

      return;
    }

    const { error: matchError } = await sb
      .from("matches")
      .upsert(
        {
          user_id: user.id,
          partner_id: partner.id,
          score: partner.score,
          matched_skills: partner.matchedSkills,
          status: "requested",
          updated_at: new Date().toISOString()
        },
        {
          onConflict: "user_id,partner_id"
        }
      );

    if (matchError) {
      console.error("Update match error:", matchError);
    }

    showToast(
      `Learning request berhasil dikirim ke ${partner.name}.`,
      "success"
    );

    const values = getSearchValues();

    await Promise.all([
      renderMatches(values.query, values.level),
      window.SkillNetMain?.refreshAll()
    ]);
  }

  // ==========================================
  // REVIEW MODAL
  // ==========================================

  function openReviewModal(partnerId, partnerName) {
    const user = state.user;

    if (!user || !window.SkillNetMain?.openModal) {
      return;
    }

    const body = `
      <form class="sn-form">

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

          <textarea
            name="comment"
            placeholder="Share your learning experience with ${esc(partnerName)}..."
            maxlength="500"
          ></textarea>
        </div>

        <div class="sn-actions">

          <button
            type="button"
            class="btn btn-outline"
            data-sn-cancel
          >
            Cancel
          </button>

          <button
            class="btn btn-primary"
            type="submit"
          >
            Submit review
          </button>

        </div>

      </form>
    `;

    window.SkillNetMain.openModal(
      `Review ${partnerName}`,
      body,
      async (fd, form) => {
        const rating = Number(fd.get("rating") || 5);
        const comment = String(
          fd.get("comment") || ""
        ).trim();

        const submitBtn = $(
          'button[type="submit"]',
          form
        );

        submitBtn.disabled = true;
        submitBtn.textContent = "Submitting...";

        try {
          const { error } = await sb
            .from("reviews")
            .insert({
              reviewer_id: user.id,
              reviewed_user_id: partnerId,
              rating,
              comment
            });

          if (error) throw error;

          window.SkillNetMain.closeModal();

          showToast(
            `Terima kasih! Ulasan untuk ${partnerName} berhasil disimpan.`,
            "success"
          );

          const values = getSearchValues();

          await Promise.all([
            renderMatches(values.query, values.level),
            window.SkillNetMain.refreshAll()
          ]);

        } catch (error) {
          console.error("Submit review error:", error);

          showToast(
            "Gagal mengirim ulasan.",
            "error"
          );

        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "Submit review";
        }
      }
    );

    document
      .querySelector("[data-sn-cancel]")
      ?.addEventListener("click", () => {
        window.SkillNetMain.closeModal();
      });
  }

  // ==========================================
  // BUTTON EVENT HANDLER
  // ==========================================

  function bindPartnerActions(panel) {
    if (panel.dataset.partnerActionsReady === "true") {
      return;
    }

    panel.dataset.partnerActionsReady = "true";

    panel.addEventListener("click", event => {
      const target = event.target;

      if (!(target instanceof Element)) return;

      // VIEW PROFILE
      const profileButton = target.closest(
        "[data-skillnet-profile-id]"
      );

      if (profileButton) {
        openPartnerProfile(
          profileButton.dataset.skillnetProfileId
        );
        return;
      }

      // SEND REQUEST
      const connectButton = target.closest(
        "[data-skillnet-connect]"
      );

      if (connectButton) {
        const partner = loadedPartners.find(
          item =>
            item.id === connectButton.dataset.skillnetConnect
        );

        if (partner && !partner.requestStatus) {
          sendRequest(partner);
        }

        return;
      }

      // MESSAGE
      const messageButton = target.closest(
        "[data-skillnet-message-id]"
      );

      if (messageButton) {
        const partnerId =
          messageButton.dataset.skillnetMessageId;

        const partnerName =
          messageButton.dataset.skillnetMessageName;

        window.SkillNetAuth?.showScreen(
          "app",
          { page: "messages" }
        );

        window.SkillNetMessages?.openWithPartner(
          partnerId,
          partnerName
        );

        return;
      }

      // REVIEW
      const reviewButton = target.closest(
        "[data-skillnet-review-id]"
      );

      if (reviewButton) {
        openReviewModal(
          reviewButton.dataset.skillnetReviewId,
          reviewButton.dataset.skillnetReviewName || "Partner"
        );
      }
    });
  }

  // ==========================================
  // INITIALIZE MATCHING
  // ==========================================

  function initMatching() {
    const panel = getPanel();

    if (!panel) {
      console.error(
        "SkillNet: #page-find-partners .panel not found."
      );
      return;
    }

    bindPartnerActions(panel);

    if (panel.dataset.matchingModuleReady === "true") {
      if (state.user) {
        renderMatches();
      }
      return;
    }

    panel.dataset.matchingModuleReady = "true";

    const searchInput = $(
      ".search-controls input",
      panel
    );

    const levelSelect = $(
      ".search-controls select",
      panel
    );

    const searchButton = $(
      ".search-controls button",
      panel
    );

    const runSearch = () => {
      renderMatches(
        searchInput?.value || "",
        levelSelect?.value || "All levels"
      );
    };

    searchButton?.addEventListener(
      "click",
      runSearch
    );

    searchInput?.addEventListener(
      "keydown",
      event => {
        if (event.key === "Enter") {
          event.preventDefault();
          runSearch();
        }
      }
    );

    levelSelect?.addEventListener(
      "change",
      runSearch
    );

    $$(".tab-button", panel).forEach(button => {
      button.addEventListener("click", () => {
        $$(".tab-button", panel).forEach(item => {
          item.classList.toggle(
            "is-selected",
            item === button
          );
        });

        if (searchInput) {
          searchInput.placeholder =
            button.textContent.includes("Manual")
              ? "Search people or skills..."
              : "Search a skill, e.g. UI design";
        }
      });
    });

    if (state.user) {
      renderMatches();
    }
  }

  // ==========================================
  // AUTH CHANGED
  // ==========================================

  window.addEventListener(
    "skillnet:auth-changed",
    () => {
      const panel = getPanel();

      if (!panel) return;

      if (state.user) {
        renderMatches();
      } else {
        panel.querySelector(
          ".sn-matching-module"
        )?.remove();
      }
    }
  );

  // ==========================================
  // PUBLIC API
  // ==========================================

  window.SkillNetMatching = {
    render: () => {
      const values = getSearchValues();

      return renderMatches(
        values.query,
        values.level
      );
    },

    openProfile: openPartnerProfile
  };

  // ==========================================
  // START
  // ==========================================

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initMatching,
      { once: true }
    );
  } else {
    initMatching();
  }

})();
