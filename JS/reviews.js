(() => {
  const sb = window.SkillNetDB?.sb;
  if (!sb) return;

  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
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
    navigate("member-reviews");
    await load(memberId);
  }

  async function load(memberId) {
    const el = $("#member-reviews-content");
    if (!el) return;
    el.innerHTML = "<p>Memuat reviews...</p>";

    const { data: reviews, error } = await sb
      .from("reviews")
      .select("*")
      .eq("reviewed_user_id", memberId)
      .order("created_at", { ascending: false });

    if (error) {
      el.innerHTML = "<p>Gagal memuat reviews.</p>";
      return;
    }

    const list = reviews || [];
    const count = list.length;
    const average = count
      ? (list.reduce((sum, r) => sum + Number(r.rating || 0), 0) / count).toFixed(1)
      : "0.0";

    const counts = [1, 2, 3, 4, 5].map(star =>
      list.filter(r => Number(r.rating) === star).length
    );

    const reviewerIds = [...new Set(list.map(r => r.reviewer_id).filter(Boolean))];
    let reviewers = {};

    if (reviewerIds.length) {
      const { data } = await sb.from("profiles")
        .select("id,username,full_name,avatar_url")
        .in("id", reviewerIds);

      (data || []).forEach(p => reviewers[p.id] = p);
    }

    el.innerHTML = `
      <div class="sn-rating-summary">
        <h2>${average} / 5</h2>
        <p>★★★★★</p>
        <span>${count} ulasan</span>
      </div>

      <div class="sn-rating-bars">
        ${[5, 4, 3, 2, 1].map(star => `
          <div class="sn-rating-row">
            <span>${star} ★</span>
            <div class="sn-rating-track">
              <div class="sn-rating-fill"
                style="width:${count ? counts[star - 1] / count * 100 : 0}%"></div>
            </div>
            <span>${counts[star - 1]}</span>
          </div>
        `).join("")}
      </div>

      <h3>Semua Reviews</h3>
      <div class="sn-review-list">
        ${list.length ? list.map(r => {
          const p = reviewers[r.reviewer_id] || {};
          return `
            <article class="sn-review-card">
              <div class="sn-review-user">
                <img src="${esc(p.avatar_url || "https://placehold.co/45x45?text=U")}"
                  alt="Foto reviewer">
                <div>
                  <strong>${esc(p.full_name || p.username || "Member")}</strong>
                  <div>${"★".repeat(Math.max(0, Math.min(5, Number(r.rating) || 0)))}</div>
                </div>
              </div>
              <p>${esc(r.comment || "Tidak ada komentar.")}</p>
            </article>
          `;
        }).join("") : "<p>Belum ada reviews.</p>"}
      </div>
    `;
  }

  window.SkillNetReviews = { open, load };
})();