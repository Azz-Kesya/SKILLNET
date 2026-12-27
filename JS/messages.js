(() => {
  "use strict";

  const { sb, state } = window.SkillNetDB || {};
  if (!sb) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  let activePartner = null; // { id, name, conversationId }
  let conversations = []; // [{ id, partnerId, name }]
  let realtimeChannel = null;

  function orderedPair(a, b) {
    return a < b ? [a, b] : [b, a];
  }

  async function ensureConversation(meId, partnerId) {
    const [p1, p2] = orderedPair(meId, partnerId);
    const { data: existing, error: findErr } = await sb
      .from("conversations")
      .select("id")
      .eq("participant_one", p1)
      .eq("participant_two", p2)
      .maybeSingle();

    if (findErr) throw findErr;
    if (existing?.id) return existing.id;

    const { data: created, error: createErr } = await sb
      .from("conversations")
      .insert({ participant_one: p1, participant_two: p2 })
      .select("id")
      .single();

    if (createErr) throw createErr;
    return created.id;
  }

  async function fetchConversations() {
    const user = state.user;
    if (!user) return [];

    const [convRes, reqRes, msgRes] = await Promise.all([
      sb
        .from("conversations")
        .select("id, participant_one, participant_two, last_message_at")
        .or(`participant_one.eq.${user.id},participant_two.eq.${user.id}`)
        .order("last_message_at", { ascending: false }),
      sb
        .from("learning_requests")
        .select("sender_id, receiver_id")
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`),
      sb
        .from("messages")
        .select("sender_id, receiver_id, conversation_id")
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
    ]);

    const convByPartner = {};
    (convRes.data || []).forEach(c => {
      const other = c.participant_one === user.id ? c.participant_two : c.participant_one;
      if (other && other !== user.id) convByPartner[other] = c.id;
    });

    const partnerIds = new Set(Object.keys(convByPartner));
    (reqRes.data || []).forEach(r => {
      const other = r.sender_id === user.id ? r.receiver_id : r.sender_id;
      if (other && other !== user.id) partnerIds.add(other);
    });
    (msgRes.data || []).forEach(m => {
      const other = m.sender_id === user.id ? m.receiver_id : m.sender_id;
      if (other && other !== user.id) partnerIds.add(other);
    });
    if (activePartner?.id) partnerIds.add(activePartner.id);

    const ids = [...partnerIds];
    if (!ids.length) return [];

    const { data: profiles } = await sb
      .from("profiles")
      .select("id, full_name, username")
      .in("id", ids);

    const profileMap = Object.fromEntries(
      (profiles || []).map(p => [p.id, p.full_name || p.username || "SkillNet member"])
    );

    return ids.map(pid => ({
      conversationId: convByPartner[pid] || null,
      id: pid,
      name: profileMap[pid] || "SkillNet member"
    }));
  }

  async function renderConversationList(panel) {
    if (!panel) return;
    conversations = await fetchConversations();

    const empty = panel.querySelector(":scope > .empty-state");
    if (empty) empty.style.display = "none";

    panel.querySelector(".sn-messages-module")?.remove();

    const module = document.createElement("div");
    module.className = "sn-messages-module";
    module.innerHTML = `
      <div class="sn-message-list sn-list">
        ${renderConversationCards(conversations)}
      </div>
      <section class="sn-inline-chat" aria-live="polite" style="margin-top:18px">
        <div class="sn-empty">Select a conversation to start chatting.</div>
      </section>`;
    panel.appendChild(module);
  }

  function renderConversationCards(items) {
    return items.map(partner => `
      <article class="sn-card">
        <h3>${esc(partner.name)}</h3>
        <p>${partner.conversationId ? "Active conversation" : "Direct message"}</p>
        <button
          class="btn btn-outline btn-small"
          type="button"
          data-skillnet-open-chat="${esc(partner.id)}"
          data-skillnet-open-name="${esc(partner.name)}"
        >Open chat</button>
      </article>
    `).join("") || `<div class="sn-empty">No conversations yet. Find a partner and click Message or send a learning request.</div>`;
  }

  async function renderActiveChat(panel, partner) {
    const user = state.user;
    if (!user || !partner?.id) return;
    const chatPanel = panel.querySelector(".sn-inline-chat");
    if (!chatPanel) return;

    let conversationId = partner.conversationId;
    try {
      if (!conversationId) {
        conversationId = await ensureConversation(user.id, partner.id);
        partner.conversationId = conversationId;
      }
    } catch (err) {
      console.error("Ensure conversation error:", err);
    }

    const query = conversationId
      ? sb
          .from("messages")
          .select("id, sender_id, receiver_id, conversation_id, body, created_at")
          .or(`conversation_id.eq.${conversationId},and(sender_id.eq.${user.id},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${user.id})`)
          .order("created_at", { ascending: true })
      : sb
          .from("messages")
          .select("id, sender_id, receiver_id, conversation_id, body, created_at")
          .or(`and(sender_id.eq.${user.id},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${user.id})`)
          .order("created_at", { ascending: true });

    const { data: msgs, error } = await query;
    if (error) {
      console.error("Load messages error:", error);
      return;
    }

    chatPanel.innerHTML = `
      <div class="panel-heading">
        <div>
          <h2>Chat with ${esc(partner.name)}</h2>
          <p>Messages are synced with Supabase.</p>
        </div>
        <button class="btn btn-outline btn-small" type="button" data-skillnet-close-chat>Close</button>
      </div>
      <div class="sn-chat-log">
        ${(msgs || []).map(message => `
          <div class="sn-chat-bubble ${message.sender_id === user.id ? "mine" : ""}">
            <p>${esc(message.body)}</p>
            <small>${new Date(message.created_at).toLocaleString()}</small>
          </div>
        `).join("") || `<p class="sn-empty">Start the conversation with a friendly introduction.</p>`}
      </div>
      <form class="sn-form sn-chat-form">
        <div class="sn-field">
          <label for="skillnet-message-input">Message to ${esc(partner.name)}</label>
          <input id="skillnet-message-input" name="message" placeholder="Write a message..." required maxlength="500" autocomplete="off">
        </div>
        <div class="sn-actions"><button class="btn btn-primary" type="submit">Send message</button></div>
      </form>`;

    const log = chatPanel.querySelector(".sn-chat-log");
    if (log) log.scrollTop = log.scrollHeight;

    const form = chatPanel.querySelector(".sn-chat-form");
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const input = form.elements.message;
      const text = input.value.trim();
      if (!text) return;

      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = true;

      try {
        const convId = partner.conversationId || await ensureConversation(user.id, partner.id);
        partner.conversationId = convId;

        const { error: sendError } = await sb.from("messages").insert({
          conversation_id: convId,
          sender_id: user.id,
          receiver_id: partner.id,
          body: text
        });
        if (sendError) throw sendError;

        await sb
          .from("conversations")
          .update({ last_message_at: new Date().toISOString() })
          .eq("id", convId);

        await renderActiveChat(panel, partner);
        await renderConversationListOnly(panel);
      } catch (err) {
        console.error("Send message error:", err);
        window.SkillNetToast?.show("Gagal mengirim pesan.", "error");
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  async function renderConversationListOnly(panel) {
    const list = panel?.querySelector(".sn-message-list");
    if (!list) return;
    conversations = await fetchConversations();
    list.innerHTML = renderConversationCards(conversations);
  }

  function setupRealtime() {
    if (realtimeChannel) {
      sb.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    const user = state.user;
    if (!user) return;

    realtimeChannel = sb
      .channel(`skillnet-messages-${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        payload => {
          const msg = payload.new;
          if (!msg || (msg.sender_id !== user.id && msg.receiver_id !== user.id)) return;
          const panel = $("#page-messages .panel");
          if (!panel) return;
          renderConversationListOnly(panel);
          if (
            activePartner &&
            (msg.sender_id === activePartner.id || msg.receiver_id === activePartner.id)
          ) {
            renderActiveChat(panel, activePartner);
          }
        }
      )
      .subscribe();
  }

  function initMessages() {
    const panel = $("#page-messages .panel");
    if (!panel || panel.dataset.messagesModuleReady === "true") return;
    panel.dataset.messagesModuleReady = "true";

    panel.addEventListener("click", event => {
      const openButton = event.target.closest("[data-skillnet-open-chat]");
      if (openButton) {
        const partnerId = openButton.dataset.skillnetOpenChat;
        const found = conversations.find(c => c.id === partnerId);
        activePartner = {
          id: partnerId,
          name: openButton.dataset.skillnetOpenName || found?.name || "SkillNet member",
          conversationId: found?.conversationId || null
        };
        renderActiveChat(panel, activePartner);
        return;
      }
      if (event.target.closest("[data-skillnet-close-chat]")) {
        activePartner = null;
        const chatPanel = panel.querySelector(".sn-inline-chat");
        if (chatPanel) chatPanel.innerHTML = `<div class="sn-empty">Select a conversation to start chatting.</div>`;
      }
    });

    if (state.user) {
      renderConversationList(panel);
      setupRealtime();
    }
  }

  window.addEventListener("skillnet:auth-changed", () => {
    const panel = $("#page-messages .panel");
    if (!state.user) {
      activePartner = null;
      if (realtimeChannel) {
        sb.removeChannel(realtimeChannel);
        realtimeChannel = null;
      }
      panel?.querySelector(".sn-messages-module")?.remove();
      return;
    }
    if (panel) {
      renderConversationList(panel);
      setupRealtime();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMessages, { once: true });
  } else {
    initMessages();
  }

  window.SkillNetMessages = {
    async refresh() {
      const panel = $("#page-messages .panel");
      if (!panel) return;
      if (!panel.querySelector(".sn-messages-module")) {
        await renderConversationList(panel);
      } else {
        await renderConversationListOnly(panel);
      }
      if (activePartner) await renderActiveChat(panel, activePartner);
    },
    async openWithPartner(id, name) {
      activePartner = { id, name, conversationId: null };
      const panel = $("#page-messages .panel");
      if (!panel) return;
      await renderConversationList(panel);
      await renderActiveChat(panel, activePartner);
    }
  };
})();
