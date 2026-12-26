
(function () {
    const user = requireLogin("ADMIN");
    if (!user) return;

    const $ = id => document.getElementById(id);

        // ---------- DASHBOARD KPI NAVIGATION ----------

    function makeCardClickable(elementId, destination, description) {
        const card = $(elementId).closest(".stat-card");

        card.style.cursor = "pointer";
        card.setAttribute("role", "link");
        card.setAttribute("tabindex", "0");
        card.setAttribute("aria-label", description);

        card.addEventListener("click", () => {
            window.location.href = destination;
        });

        card.addEventListener("keydown", e => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                window.location.href = destination;
            }
        });
    }

    makeCardClickable(
        "s-accounts",
        "admin_users.html",
        "View all customer accounts"
    );

    makeCardClickable(
        "s-money",
        "admin_balances.html",
        "View customer account balances"
    );

    makeCardClickable(
        "s-today",
        "admin_transactions.html?period=today",
        "View today's transactions"
    );

    makeCardClickable(
        "s-failed",
        "admin_transactions.html?status=Failed",
        "View failed transactions"
    );

    makeCardClickable(
        "s-pending",
        "admin_pending.html",
        "View pending approvals"
    );

    $("user-name").textContent = user.name || "Admin";
    $("welcome-name").textContent = user.name || "Admin";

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

    const n = v => Number(v || 0).toLocaleString("en-IN");

    const COLORS = {
        Success: "#36D6A0",
        Failed: "#FB7185",
        Pending: "#FBBF24"
    };

    const TYPE_LABEL = {
        DEPOSIT: "Deposit",
        WITHDRAW: "Withdrawal",
        TRANSFER: "Transfer"
    };

    function drawChart(id, config) {
        const existing = Chart.getChart(id);

        if (existing) {
            existing.destroy();
        }

        return new Chart($(id), config);
    }

    function charts(s) {
        if (typeof Chart === "undefined") {
            showMessage(
                "Charts could not load. Check your internet connection.",
                true
            );
            return;
        }

        const statuses = Object.keys(s.byStatus || {});

        drawChart("chart-status", {
            type: "doughnut",

            data: {
                labels: statuses,

                datasets: [{
                    data: statuses.map(k => s.byStatus[k]),
                    backgroundColor: statuses.map(
                        k => COLORS[k] || "#94A3B8"
                    ),
                    borderColor: "#17263B",
                    borderWidth: 4,
                    hoverOffset: 8
                }]
            },

            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "70%",

                plugins: {
                    legend: {
                        position: "bottom",

                        labels: {
                            color: "#CBD5E1",
                            padding: 22,
                            usePointStyle: true,
                            pointStyle: "circle",
                            font: {
                                family: "Inter",
                                size: 11
                            }
                        }
                    },

                    tooltip: {
                        backgroundColor: "#0B1425",
                        titleColor: "#F1F5F9",
                        bodyColor: "#CBD5E1",
                        borderColor: "rgba(148,163,184,.2)",
                        borderWidth: 1,
                        padding: 12
                    }
                }
            }
        });

        const types = Object.keys(s.byType || {});

        drawChart("chart-type", {
            type: "bar",

            data: {
                labels: types.map(
                    k => TYPE_LABEL[k] || k
                ),

                datasets: [{
                    label: "Transactions",
                    data: types.map(k => s.byType[k]),

                    backgroundColor: [
                        "rgba(54,214,160,.85)",
                        "rgba(251,113,133,.85)",
                        "rgba(129,140,248,.85)"
                    ],

                    borderRadius: 8,
                    maxBarThickness: 55
                }]
            },

            options: {
                responsive: true,
                maintainAspectRatio: false,

                plugins: {
                    legend: {
                        display: false
                    },

                    tooltip: {
                        backgroundColor: "#0B1425",
                        titleColor: "#F1F5F9",
                        bodyColor: "#CBD5E1",
                        borderColor: "rgba(148,163,184,.2)",
                        borderWidth: 1,
                        padding: 12
                    }
                },

                scales: {
                    x: {
                        ticks: {
                            color: "#CBD5E1",
                            font: {
                                family: "Inter",
                                size: 11
                            }
                        },

                        grid: {
                            display: false
                        },

                        border: {
                            display: false
                        }
                    },

                    y: {
                        beginAtZero: true,

                        ticks: {
                            color: "#94A3B8",
                            precision: 0,
                            font: {
                                family: "JetBrains Mono",
                                size: 10
                            }
                        },

                        grid: {
                            color: "rgba(148,163,184,.09)"
                        },

                        border: {
                            display: false
                        }
                    }
                }
            }
        });
    }

    function renderFailureReasons(reasons) {
        const container = $("failure-reasons");

        const entries = Object.entries(reasons || {})
            .filter(([reason, count]) => Number(count) > 0)
            .sort((a, b) => Number(b[1]) - Number(a[1]));

        if (entries.length === 0) {
            container.innerHTML = `
                <p class="failure-empty">
                    No failed customer transactions recorded today.
                </p>
            `;
            return;
        }

        const maxCount = Math.max(
            ...entries.map(([, count]) => Number(count))
        );

        container.innerHTML = `
            <div class="failure-list">
                ${entries.map(([reason, count]) => {
                    const value = Number(count);
                    const width = Math.round(
                        (value / maxCount) * 100
                    );

                    return `
                        <div class="failure-row">
                            <div class="failure-meta">
                                <span class="failure-reason">
                                    ${esc(reason)}
                                </span>

                                <strong class="failure-count">
                                    ${n(value)}
                                </strong>
                            </div>

                            <div class="failure-track">
                                <div
                                    class="failure-fill"
                                    style="width:${width}%"
                                ></div>
                            </div>
                        </div>
                    `;
                }).join("")}
            </div>
        `;
    }

    function typePill(t) {
        const type = String(t || "").toLowerCase();

        return `<span class="pill p-${esc(type)}">
            ${TYPE_LABEL[t] ? TYPE_LABEL[t].toUpperCase() : esc(t)}
        </span>`;
    }

    function statusPill(s) {
        return `<span class="pill p-${esc(String(s || "").toLowerCase())}">
            ${esc(s)}
        </span>`;
    }

    function amountCell(t) {
        const amt = rupee(t.amount);

        if (t.status !== "Success") {
            return `<span style="color:var(--muted)">${amt}</span>`;
        }

        if (t.type === "DEPOSIT") {
            return `<span class="good">+ ${amt}</span>`;
        }

        if (t.type === "WITHDRAW") {
            return `<span class="bad">− ${amt}</span>`;
        }

        return amt;
    }

    function recent(rows) {
        $("recent-body").innerHTML = rows.length
            ? rows.slice(0, 8).map(t => `
                <tr>
                    <td class="mono">TX-${esc(t.transID)}</td>
                    <td>${typePill(t.type)}</td>
                    <td class="mono">
                        ${esc(t.senderAcc ?? "—")} →
                        ${esc(t.receiverAcc ?? "—")}
                    </td>
                    <td class="right mono">${amountCell(t)}</td>
                    <td>${statusPill(t.status)}</td>
                    <td>${esc(formatDate(t.timestamp))}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="6">No transactions recorded yet.</td></tr>`;
    }

    let loading = false;

    async function init() {
        if (loading) return;

        loading = true;

        try {
            const [s, rows] = await Promise.all([
                api("/admin/summary"),
                api("/admin/transactions")
            ]);

            $("message").style.display = "none";

            $("s-accounts").textContent = n(s.accounts);

            $("d-accounts").textContent =
                `${n(s.activeAccounts)} active, ${n(s.closedAccounts)} closed.`;

            $("s-money").textContent = rupee(s.totalMoney);
            $("s-today").textContent = n(s.transactionsToday);

            // This card now shows today's failed transactions.
            $("s-failed").textContent =
                n(s.failedTransactionsToday);

            $("s-pending").textContent = n(s.pendingCount);

            $("d-pending").textContent =
                s.closureRequests > 0
                    ? `Transactions waiting, plus ${s.closureRequests} closure request(s).`
                    : "Transactions waiting for approval.";

            recent(rows);
            renderFailureReasons(s.failuresByReason);
            charts(s);

        } catch (e) {
            showMessage(e.message, true);

            $("recent-body").innerHTML =
                `<tr><td colspan="6">Could not load transaction data.</td></tr>`;

            $("failure-reasons").innerHTML = `
                <p class="failure-empty">
                    Could not load failure information.
                </p>
            `;
        } finally {
            loading = false;
        }
    }

    init();

    // Refresh dashboard data every 30 seconds.
    setInterval(init, 30000);
})();
