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
    navigate("member-portfolio");
    await load(memberId);
  }

  async function load(memberId) {
    const el = $("#member-portfolio-content");
    if (!el) return;
    el.innerHTML = "<p>Memuat portfolio...</p>";

    const [projectsResult, achievementsResult] = await Promise.all([
      sb.from("portfolio").select("*").eq("user_id", memberId),
      sb.from("achievements").select("*").eq("user_id", memberId)
    ]);

    const projects = projectsResult.data || [];
    const achievements = achievementsResult.data || [];

    const get = (obj, keys) => {
      for (const key of keys) {
        if (obj[key] !== undefined && obj[key] !== null && obj[key] !== "") {
          return obj[key];
        }
      }
      return "";
    };

    el.innerHTML = `
      <h2>Portfolio</h2>
      <div class="sn-member-portfolio-grid">
        ${projects.length ? projects.map(p => {
          const title = get(p, ["title", "name", "project_title"]) || "Project";
          const desc = get(p, ["description", "details"]);
          const image = get(p, ["image_url", "image", "image_path"]);
          const link = get(p, ["project_url", "url", "link"]);

          return `
            <article class="sn-portfolio-card">
              ${image ? `<img src="${esc(image)}" alt="${esc(title)}">` : ""}
              <h3>${esc(title)}</h3>
              <p>${esc(desc || "Tidak ada deskripsi.")}</p>
              ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Lihat Project</a>` : ""}
            </article>
          `;
        }).join("") : "<p>Belum ada portfolio.</p>"}
      </div>

      <h2>Achievements</h2>
      <div class="sn-achievement-list">
        ${achievements.length ? achievements.map(a => {
          const title = get(a, ["title", "name", "achievement_name"]) || "Achievement";
          const desc = get(a, ["description", "details"]);
          const date = get(a, ["date", "achieved_at", "created_at"]);

          return `
            <article class="sn-achievement-card">
              <h3>${esc(title)}</h3>
              <p>${esc(desc || "")}</p>
              ${date ? `<span>${esc(String(date).slice(0, 10))}</span>` : ""}
            </article>
          `;
        }).join("") : "<p>Belum ada achievement.</p>"}
      </div>
    `;
  }

  window.SkillNetPortfolio = { open, load };
})();