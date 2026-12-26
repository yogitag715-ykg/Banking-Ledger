
(function () {
    const user = requireLogin("ADMIN");
    if (!user) return;

    const $ = id => document.getElementById(id);
    const PAGE_SIZE = 12;

    let all = [];
    let filtered = [];
    let page = 1;

    $("user-name").textContent = user.name || "Admin";
    $("logout-btn").addEventListener("click", logout);

    function showMessage(text, isError) {
        const m = $("message");
        m.textContent = text;
        m.style.display = "block";
        m.style.color = isError ? "var(--error)" : "var(--mint)";
        m.style.background = isError
            ? "rgba(251,113,133,0.1)"
            : "rgba(54,214,160,0.1)";
    }

    function applyFilters() {
        const status = $("filter-status").value;
        const q = $("search").value.trim().toLowerCase();

        filtered = all.filter(r =>
            (!status || r.status === status) &&
            (
                !q ||
                String(r.name || "").toLowerCase().includes(q) ||
                String(r.accountNumber || "").includes(q)
            )
        );

        page = 1;
        render();
    }

    function render() {
        $("count").textContent = filtered.length + " accounts";

        const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
        if (page > pages) page = pages;

        const rows = filtered.slice(
            (page - 1) * PAGE_SIZE,
            page * PAGE_SIZE
        );

        $("balances-body").innerHTML = rows.length
            ? rows.map(r => `
                <tr>
                    <td class="mono">${esc(r.accountNumber)}</td>
                    <td>${esc(r.name)}</td>
                    <td>${esc(r.email)}</td>
                    <td class="right mono">${rupee(r.balance)}</td>
                    <td>${esc(r.status)}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="5">No matching accounts found.</td></tr>`;

        let html = `<button data-page="${page - 1}" ${page === 1 ? "disabled" : ""}>‹ Previous</button>`;

        const start = Math.max(1, page - 3);
        const end = Math.min(pages, start + 6);

        for (let p = start; p <= end; p++) {
            html += `<button data-page="${p}" class="${p === page ? "current" : ""}">${p}</button>`;
        }

        html += `<button data-page="${page + 1}" ${page === pages ? "disabled" : ""}>Next ›</button>`;

        $("pagination").innerHTML = html;
    }

    async function load() {
        try {
            const users = await api("/admin/users");

            all = users.filter(r => r.accountNumber != null);

            const totalBalance = all.reduce(
                (sum, r) => sum + Number(r.balance || 0),
                0
            );

            $("total-balance").textContent = rupee(totalBalance);

            applyFilters();
        } catch (e) {
            showMessage(e.message, true);
            $("balances-body").innerHTML =
                `<tr><td colspan="5">Could not load account balances.</td></tr>`;
        }
    }

    $("filter-status").addEventListener("change", applyFilters);
    $("search").addEventListener("input", applyFilters);

    $("pagination").addEventListener("click", e => {
        const btn = e.target.closest("button[data-page]");

        if (!btn || btn.disabled) return;

        page = Number(btn.dataset.page);
        render();
    });

    load();
})();