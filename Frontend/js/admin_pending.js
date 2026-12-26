(function () {
    const user = requireLogin("ADMIN");
    if (!user) return;

    const $ = id => document.getElementById(id);
    $("user-name").textContent = user.name;
    $("logout-btn").addEventListener("click", logout);

    function showMessage(text, isError) {
        const m = $("message");
        m.textContent = text;
        m.style.display = "block";
        m.style.color = isError ? "var(--error)" : "var(--mint)";
        m.style.background = isError ? "rgba(255,107,107,0.1)" : "rgba(61,220,151,0.1)";
    }

    async function loadApprovalHistory() {
    const body = $("approval-history-body");

    try {
        const rows = await api("/admin/approval-history");
        const resolved = rows.filter(t => t.status !== "Pending");

        body.innerHTML = resolved.length
            ? resolved.map(t => `<tr>
                <td class="mono">TX-${t.transID}</td>
                <td>${formatDate(t.timestamp)}</td>
                <td>${esc(t.type)}</td>
                <td class="mono">${t.senderAcc ?? "—"}</td>
                <td class="mono">${t.receiverAcc ?? "—"}</td>
                <td class="right mono">${rupee(t.amount)}</td>
                <td>${esc(t.status)}</td>
                <td>${esc(t.failReason || "—")}</td>
            </tr>`).join("")
            : `<tr><td colspan="8">No completed approval decisions yet.</td></tr>`;
    } catch (e) {
        body.innerHTML =
            `<tr><td colspan="8">${esc(e.message)}</td></tr>`;
            await loadApprovalHistory();
    }
    }

    async function load() {
        try {
            const rows = await api("/admin/pending");
            $("count").textContent = rows.length + " pending";
            $("pending-body").innerHTML = rows.length
                ? rows.map(t => `<tr>
                    <td class="mono">TX-${t.transID}</td>
                    <td>${formatDate(t.timestamp)}</td>
                    <td class="mono">${t.senderAcc} → ${t.receiverAcc}</td>
                    <td class="right mono">${rupee(t.amount)}</td>
                    <td><div class="td-status"><span class="status-dot" style="background:#E0A029;box-shadow:none"></span> Pending</div></td>
                    <td class="right">
                        <button class="btn-outline btn-sm" data-act="approve" data-id="${t.transID}">Approve</button>
                        <button class="btn-danger btn-sm" data-act="reject" data-id="${t.transID}">Reject</button>
                    </td>
                  </tr>`).join("")
                : `<tr><td colspan="6">Nothing is waiting for approval.</td></tr>`;
        } catch (e) {
            showMessage(e.message, true);
        }
        
        await loadApprovalHistory();
    }

    $("pending-body").addEventListener("click", async (e) => {
        const btn = e.target.closest("button[data-act]");
        if (!btn) return;
        const act = btn.dataset.act, id = btn.dataset.id;
        if (act === "approve" && !confirm(`Approve TX-${id}? The money will move now.`)) return;
        document.querySelectorAll("#pending-body button").forEach(b => b.disabled = true);
        try {
            const res = await api(`/admin/pending/${id}/${act}`, "POST");
            showMessage(`TX-${id}: ${res.result}.`, res.result.startsWith("Could not"));
        } catch (err) {
            showMessage(err.message, true);
        }
        await load();
    });

    load();
})();