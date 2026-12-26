(function () {
    const user = requireLogin("ADMIN");
    if (!user) return;

    const $ = id => document.getElementById(id);

    const dashboardParams = new URLSearchParams(window.location.search);

    if(dashboardParams.get("status")) {
        $("filter-status").value = dashboardParams.get("status");
    }
    const GREEN = "var(--mint)", RED = "var(--error)", AMBER = "#E0A029", GREY = "var(--muted)";

    $("user-name").textContent = user.name;
    $("logout-btn").addEventListener("click", logout);

    function showMessage(text, isError) {
        const m = $("message");
        m.textContent = text;
        m.style.display = "block";
        m.style.color = isError ? "var(--error)" : "var(--mint)";
        m.style.background = isError ? "rgba(255,107,107,0.1)" : "rgba(61,220,151,0.1)";
    }

    function statusColor(s) {
        if (s === "Success") return GREEN;
        if (s === "Failed") return RED;
        if (s === "Pending") return AMBER;
        return GREY;
    }

    function dot(color) {
        return `<span class="status-dot" style="background:${color};box-shadow:none"></span>`;
    }

    const typeLabel = t => t === "DEPOSIT" ? "Deposit" : t === "WITHDRAW" ? "Withdraw" : "Transfer";

    async function load() {
        const params = new URLSearchParams();
        if ($("filter-status").value) params.set("status", $("filter-status").value);
        if ($("filter-type").value) params.set("type", $("filter-type").value);
        const acc = $("filter-account").value.trim();
        if (acc) {
            if (!/^\d+$/.test(acc)) return showMessage("Account number must be digits only.", true);
            params.set("account", acc);
        }
        if ($("filter-tests").checked) params.set("includeTests", "true");
        $("message").style.display = "none";

        let rows = [];
        try {
            const qs = params.toString();
            rows = await api("/admin/transactions" + (qs ? "?" + qs : ""));

            if (dashboardParams.get("period") == "today") {
                const today = new Date().toLocaleDateString("en-CA");
                
                rows = rows.filter(t => 
                    new Date(t.timestamp).toLocaleDateString("en-CA") === today
                );
            }
        } catch (e) {
            showMessage(e.message, true);
            $("tx-body").innerHTML = `<tr><td colspan="8">Could not load transactions.</td></tr>`;
            return;
        }

        $("sum-shown").textContent = rows.length;
        $("sum-success").textContent = rows.filter(t => t.status === "Success").length;
        $("sum-failed").textContent = rows.filter(t => t.status === "Failed").length;

        $("tx-body").innerHTML = rows.length
            ? rows.map(t => `<tr>
                <td>${formatDate(t.timestamp)}</td>
                <td class="mono">TX-${t.transID}</td>
                <td>${typeLabel(t.type)}</td>
                <td class="mono">${t.senderAcc ?? "—"}</td>
                <td class="mono">${t.receiverAcc ?? "—"}</td>
                <td class="right mono">${rupee(t.amount)}</td>
                <td><div class="td-status">${dot(statusColor(t.status))} ${esc(t.status)}</div></td>
                <td class="${t.status === "Failed" ? "bad" : ""}" title="${esc(t.failReason || "")}">${esc(t.failReason || "")}</td>
              </tr>`).join("")
            : `<tr><td colspan="8">No transactions match these filters.</td></tr>`;
    }

    $("apply-btn").addEventListener("click", load);
    ["filter-status", "filter-type", "filter-tests"].forEach(id => $(id).addEventListener("change", load));
    $("filter-account").addEventListener("keydown", (e) => { if (e.key === "Enter") load(); });
    $("reset-btn").addEventListener("click", () => {
        $("filter-status").value = "";
        $("filter-type").value = "";
        $("filter-account").value = "";
        $("filter-tests").checked = false;
        load();
    });

    load();
})();