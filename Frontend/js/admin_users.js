(function () {
    const user = requireLogin("ADMIN");
    if (!user) return;

    const $ = id => document.getElementById(id);
    const PAGE_SIZE = 12;
    let all = [], filtered = [], page = 1;
    let panelToken = 0;   // ignores a slow response if another customer was clicked meanwhile

    $("user-name").textContent = user.name;
    $("logout-btn").addEventListener("click", logout);

    function showMessage(text, isError) {
        const m = $("message");
        m.textContent = text;
        m.style.display = "block";
        m.style.color = isError ? "var(--error)" : "var(--mint)";
        m.style.background = isError ? "rgba(255,107,107,0.1)" : "rgba(61,220,151,0.1)";
    }

    const color = s => s === "Active" ? "var(--mint)" : s === "Closure Requested" ? "#E0A029" : "var(--muted)";
    const dot = c => `<span class="status-dot" style="background:${c};box-shadow:none"></span>`;

    function actions(r) {
        if (r.accountNumber == null) {
            return `<button class="btn-outline btn-sm" data-create-user="${r.userID}">Create Account</button>`;
        }
        const a = r.accountNumber;
        if (r.status === "Active") return `<button class="btn-danger btn-sm" data-act="close" data-acc="${a}">Close</button>`;
        if (r.status === "Closure Requested") {
            return `<button class="btn-outline btn-sm" data-act="approve" data-acc="${a}">Approve</button>` +
                   `<button class="btn-danger btn-sm" data-act="reject" data-acc="${a}">Reject</button>`;
        }
        if (r.status === "Closed") return `<button class="btn-outline btn-sm" data-act="reactivate" data-acc="${a}">Reactivate</button>`;
        return "";
    }

    function apply() {
        const status = $("filter-status").value;
        const q = $("search").value.trim().toLowerCase();
        filtered = all.filter(r =>
            (!status || r.status === status) &&
            (!q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q) ||
                   String(r.accountNumber ?? "").includes(q)));
        page = 1;
        render();
    }

    function render() {
        $("count").textContent = filtered.length + " rows";
        const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
        if (page > pages) page = pages;
        const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

        $("users-body").innerHTML = slice.length
            ? slice.map(r => `<tr>
                <td class="mono">${r.userID}</td>
                <td title="${esc(r.name)}"><button type="button" class="name-link" data-user="${r.userID}">${esc(r.name)}</button></td>
                <td title="${esc(r.email)}">${esc(r.email)}</td>
                <td class="mono">${r.accountNumber ?? "—"}</td>
                <td class="right mono">${r.balance == null ? "—" : rupee(r.balance)}</td>
                <td><div class="td-status">${dot(color(r.status))} ${esc(r.status)}</div></td>
                <td class="right">${actions(r)}</td>
              </tr>`).join("")
            : `<tr><td colspan="7">No users match.</td></tr>`;

        let html = `<button data-page="${page - 1}" ${page === 1 ? "disabled" : ""}>‹ Previous</button>`;
        const start = Math.max(1, page - 3), end = Math.min(pages, start + 6);
        for (let p = start; p <= end; p++) html += `<button data-page="${p}" class="${p === page ? "current" : ""}">${p}</button>`;
        html += `<button data-page="${page + 1}" ${page === pages ? "disabled" : ""}>Next ›</button>`;
        $("pagination").innerHTML = html;
    }

    async function load() {
        try {
            all = await api("/admin/users");
            apply();
        } catch (e) {
            showMessage(e.message, true);
        }
    }

    // ---------- CUSTOMER DETAILS PANEL ----------

    const panel = $("customer-panel");
    const WIDE_AT = 820;                 // at this width the panel switches to a full table
    const TYPE_LABEL = { DEPOSIT: "Deposit", WITHDRAW: "Withdrawal", TRANSFER: "Transfer" };
    let rowsCache = [], accCache = null;

    function infoRow(label, value) {
        return `<div class="cp-row"><span>${label}</span><strong>${value}</strong></div>`;
    }

    // Amount as seen from this account: money in is +, money out is -.
    function amountText(t, acc) {
        const amt = rupee(t.amount);
        if (t.status !== "Success") return `<span style="color:var(--muted)">${amt}</span>`;
        const out = t.type === "WITHDRAW" || (t.type === "TRANSFER" && String(t.senderAcc) === String(acc));
        return out ? `<span class="bad">− ${amt}</span>` : `<span class="good">+ ${amt}</span>`;
    }

    function renderStatement() {
        const rows = rowsCache, acc = accCache;

        if (!rows.length) {
            $("cp-statement").innerHTML = `<p class="cp-empty">No transactions recorded for this account.</p>`;
            return;
        }

        // Wide panel: full table with every column.
        if (panel.offsetWidth >= WIDE_AT) {
            $("cp-statement").innerHTML = `
                <table class="cp-table">
                    <thead><tr>
                        <th>Date</th><th>Ref</th><th>Type</th><th>From</th><th>To</th>
                        <th class="r">Amount</th><th>Status</th><th>Reason</th>
                    </tr></thead>
                    <tbody>${rows.map(t => `<tr>
                        <td>${esc(formatDate(t.timestamp))}</td>
                        <td class="mono">TX-${esc(t.transID)}</td>
                        <td>${esc(TYPE_LABEL[t.type] || t.type)}</td>
                        <td class="mono">${esc(t.senderAcc ?? "—")}</td>
                        <td class="mono">${esc(t.receiverAcc ?? "—")}</td>
                        <td class="r mono">${amountText(t, acc)}</td>
                        <td>${esc(t.status)}</td>
                        <td class="bad">${esc(t.failReason || "")}</td>
                    </tr>`).join("")}</tbody>
                </table>
                <p class="cp-empty">Showing the latest ${rows.length} transactions.</p>`;
            return;
        }

        // Narrow panel: compact cards, latest 10.
        $("cp-statement").innerHTML = rows.slice(0, 10).map(t => `
            <div class="cp-tx">
                <div>
                    <strong>${esc(TYPE_LABEL[t.type] || t.type)}</strong>
                    <small>TX-${esc(t.transID)} · ${esc(t.senderAcc ?? "—")} → ${esc(t.receiverAcc ?? "—")}</small>
                </div>
                <div class="amt mono">${amountText(t, acc)}</div>
                <small>${esc(formatDate(t.timestamp))} · ${esc(t.status)}</small>
                ${t.failReason ? `<div class="reason">${esc(t.failReason)}</div>` : ""}
            </div>`).join("") +
            `<p class="cp-empty">Showing the latest ${Math.min(10, rows.length)} of ${rows.length}. Drag the left edge or press ⤢ to see all.</p>`;
    }

    async function openPanel(userID) {
        const r = all.find(x => String(x.userID) === String(userID));
        if (!r) return;

        const token = ++panelToken;
        rowsCache = [];
        accCache = r.accountNumber;

        $("cp-name").textContent = r.name;
        $("cp-info").innerHTML =
            infoRow("User ID", esc(r.userID)) +
            infoRow("Email", esc(r.email)) +
            infoRow("Account number", r.accountNumber ?? "—") +
            infoRow("Balance", r.balance == null ? "—" : rupee(r.balance)) +
            infoRow("Status", esc(r.status));

        $("panel-overlay").hidden = false;
        panel.hidden = false;

        if (r.accountNumber == null) {
            $("cp-statement").innerHTML = `<p class="cp-empty">This customer has no account yet.</p>`;
            return;
        }

        $("cp-statement").innerHTML = `<p class="cp-empty">Loading transactions...</p>`;
        try {
            const rows = await api(`/admin/transactions?account=${r.accountNumber}`);
            if (token !== panelToken) return;
            rowsCache = rows;
            renderStatement();
        } catch (e) {
            if (token !== panelToken) return;
            $("cp-statement").innerHTML = `<p class="cp-empty">${esc(e.message)}</p>`;
        }
    }

    function closePanel() {
        panelToken++;
        panel.style.width = "";          // back to the default width next time
        $("panel-overlay").hidden = true;
        panel.hidden = true;
    }

    // Full screen / restore button.
    $("cp-expand").addEventListener("click", () => {
        const isFull = panel.offsetWidth >= window.innerWidth - 4;
        panel.style.width = isFull ? "" : "100vw";
        renderStatement();
    });

    // Drag the left edge to resize.
    const handle = $("cp-resize");
    handle.addEventListener("mousedown", e => {
        e.preventDefault();
        handle.classList.add("dragging");

        const move = ev => {
            const w = Math.min(window.innerWidth, Math.max(380, window.innerWidth - ev.clientX));
            panel.style.width = w + "px";
        };
        const up = () => {
            handle.classList.remove("dragging");
            document.removeEventListener("mousemove", move);
            document.removeEventListener("mouseup", up);
            renderStatement();
        };
        document.addEventListener("mousemove", move);
        document.addEventListener("mouseup", up);
    });

    $("cp-close").addEventListener("click", closePanel);
    $("panel-overlay").addEventListener("click", closePanel);
    document.addEventListener("keydown", e => { if (e.key === "Escape") { closePanel(); closeCreatePanel(); } });

    // ---------- TABLE EVENTS ----------

    $("pagination").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-page]");
        if (!b || b.disabled) return;
        page = Number(b.dataset.page);
        render();
    });

    $("users-body").addEventListener("click", async (e) => {
        const nameBtn = e.target.closest(".name-link");
        if (nameBtn) {
            openPanel(nameBtn.dataset.user);
            return;
        }

        const createBtn = e.target.closest("button[data-create-user]");
        if (createBtn) {
            const row = all.find(x => String(x.userID) === String(createBtn.dataset.createUser));
            if (row) openCreatePanel(row);
            return;
        }

        const btn = e.target.closest("button[data-act]");
        if (!btn) return;
        const act = btn.dataset.act, acc = btn.dataset.acc;
        if (act === "close" && !confirm(`Close Account ${acc}? Its balance must be 0.`)) return;
        btn.disabled = true;
        try {
            await api(`/admin/accounts/${acc}/${act}`, "POST");
            const words = { close: "closed", approve: "closed (request approved)", reject: "kept open (request rejected)", reactivate: "reactivated" };
            showMessage(`Account ${acc} ${words[act]}.`, false);
            await load();
        } catch (err) {
            showMessage(err.message, true);   // e.g. "Balance must be 0 before closing"
            btn.disabled = false;
        }
    });

    $("filter-status").addEventListener("change", apply);
    $("search").addEventListener("input", apply);

    // ---------- CREATE ACCOUNT MODAL ----------

    const createPanel = $("create-panel");

    function openCreatePanel(existingUser) {
        $("create-form").reset();
        $("create-name").value = "";
        $("create-email").value = "";
        $("create-mobile").value = "";
        $("create-password").value = "";
        $("create-password").type = "password";
        $("toggle-create-pass").textContent = "Show";
        $("create-deposit").value = "";

        if (existingUser) {
            $("create-userid").value = existingUser.userID;
            $("create-title").textContent = "Open Account for " + existingUser.name;
            $("create-subtitle").textContent = "Provision a new active ledger account for " + existingUser.email + ".";
            $("create-new-fields").style.display = "none";
            $("create-name").required = false;
            $("create-email").required = false;
            $("create-password").required = false;
        } else {
            $("create-userid").value = "";
            $("create-title").textContent = "Create Customer Account";
            $("create-subtitle").textContent = "Register a new customer profile and provision an active ledger account.";
            $("create-new-fields").style.display = "flex";
            $("create-name").required = true;
            $("create-email").required = true;
            $("create-password").required = true;
        }
        createPanel.classList.remove("is-full");
        $("create-overlay").hidden = false;
        createPanel.hidden = false;
        setTimeout(() => (existingUser ? $("create-deposit") : $("create-name")).focus(), 30);
    }

    function closeCreatePanel() {
        createPanel.classList.remove("is-full");
        $("create-overlay").hidden = true;
        createPanel.hidden = true;
    }

    $("create-expand").addEventListener("click", () => {
        createPanel.classList.toggle("is-full");
    });

    $("toggle-create-pass").addEventListener("click", () => {
        const inp = $("create-password");
        const isHidden = inp.type === "password";
        inp.type = isHidden ? "text" : "password";
        $("toggle-create-pass").textContent = isHidden ? "Hide" : "Show";
    });

    $("open-create-btn").addEventListener("click", () => openCreatePanel(null));
    $("create-close").addEventListener("click", closeCreatePanel);
    $("create-cancel").addEventListener("click", closeCreatePanel);
    $("create-overlay").addEventListener("click", closeCreatePanel);

    $("create-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = $("create-submit");
        btn.disabled = true;
        const userID = $("create-userid").value ? Number($("create-userid").value) : null;
        const depositVal = $("create-deposit").value.trim();
        const payload = {
            userID,
            name: $("create-name").value.trim(),
            email: $("create-email").value.trim(),
            mobile: $("create-mobile").value.trim(),
            password: $("create-password").value,
            initialDeposit: depositVal === "" ? 0 : Number(depositVal)
        };
        try {
            const res = await api("/admin/accounts", "POST", payload);
            closeCreatePanel();
            showMessage(`Account #${res.accountNumber} created for ${res.name} with balance ${rupee(res.balance)}.`, false);
            await load();
        } catch (err) {
            showMessage(err.message, true);
        } finally {
            btn.disabled = false;
        }
    });

    load();
})();