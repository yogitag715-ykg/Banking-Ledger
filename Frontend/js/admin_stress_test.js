(function () {
    const user = requireLogin("ADMIN");
    if (!user) return;

    const $ = id => document.getElementById(id);

    let testType = "single";
    let lastRun = null;
    let runsCache = [];

    $("user-name").textContent = user.name;
    $("logout-btn").addEventListener("click", logout);

    function showMessage(text, isError) {
        const m = $("message");
        m.textContent = text;
        m.style.display = "block";
        m.style.color = isError ? "var(--error)" : "var(--mint)";
        m.style.background = isError
            ? "rgba(255,107,107,0.1)"
            : "rgba(61,220,151,0.1)";
    }

    function hideExportButton() {
        const b = $("export-btn");
        if (b) b.style.display = "none";
    }
    
    function showExportButton() {
        let b = $("export-btn");
        if (!b) {
            b = document.createElement("button");
            b.id = "export-btn";
            b.className = "button";
            b.textContent = "Export Report PDF";
            b.style.cssText = "margin-top:16px;padding:10px 18px;border-radius:8px;border:1px solid var(--mint);background:transparent;color:var(--mint);font-weight:600;cursor:pointer;";
            b.addEventListener("click", () => {
                if (lastRun) exportStressPdf(lastRun);
            });
            $("result-body").appendChild(b);
        }
        b.style.display = "inline-block";
    }

    const n = v => Number(v || 0).toLocaleString("en-IN");

    function rupee(value) {
        return "₹" + Number(value || 0).toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function updateLockLabel() {
        $("lock-label").textContent =
            $("lock-toggle").checked ? "ON" : "OFF";
    }

    function setType(type) {
        testType = type;

        const toggle = $("lock-toggle");
        const requestsInput = $("requests");

        if (type === "transfer" || type === "withdrawal") {
            toggle.checked = true;
            toggle.disabled = true;

            $("lock-hint").textContent = type === "transfer"
                ? "Transfers always use account locks to preserve total money."
                : "Withdrawals always use account locks to prevent overdrawing.";

            requestsInput.value = 100;
            $("threads").value = 20;

            requestsInput.max = type === "transfer" ? 1000 : 2000;

            $("requests-hint").textContent = type === "transfer"
                ? "Total requests across all threads. Up to 1,000."
                : "Total requests across all threads. Up to 2,000.";

        } else {
            toggle.disabled = false;
            toggle.checked = false;

            $("lock-hint").textContent =
                "Turn it ON to prevent lost updates.";

            requestsInput.value = 100;
            requestsInput.max = 2000;
            $("threads").value = 50;

            $("requests-hint").textContent =
                "Total requests across all threads. Up to 2,000.";
        }

        updateLockLabel();
    }

    $("test-type").addEventListener("change", e =>
        setType(e.target.value)
    );

    $("lock-toggle").addEventListener("change", updateLockLabel);

    function stat(label, value, desc, tone) {
        return `<div class="stat">
            <div class="stat-label">${label}</div>
            <div class="stat-val mono ${tone || ""}">${value}</div>
            <div class="stat-desc">${desc}</div>
        </div>`;
    }

    function showFailureAnalysis(res) {
        const panel = $("failure-analysis");
        const list = $("failure-reasons");
        const classification = $("failure-classification-summary");

        if (!panel || !list) return;

        const counts = res.failureReasonCounts || {};
        const details = Object.entries(counts);

        const classified = details.reduce(
            (total, [, count]) => total + Number(count || 0),
            0
        );

        const failed = Number(res.failedCount || 0);

        panel.style.display = "block";

        if (classification) {
            classification.textContent =
                `Classified ${n(classified)} of ${n(failed)} failed requests.`;
        }

        if (!details.length) {
            list.innerHTML =
                "<li>No failed requests were recorded in this run.</li>";
            return;
        }

        const examples = String(res.failureReasons || "").split("\n");

        list.innerHTML = details.map(([reason, count]) => {
            const example = examples.find(line =>
                line.startsWith(reason + " (")
            );

            return `<li>
                <strong>${esc(reason)}: ${n(count)}</strong>
                ${example
                    ? " — " + esc(example.substring(example.indexOf("):") + 2))
                    : ""}
            </li>`;
        }).join("");
    }

    function showLostUpdateAnalysis(res) {
        const panel = $("lost-update-analysis");
        const explanation = $("lost-update-explanation");

        if (!panel || !explanation) return;

        panel.style.display = "block";

        const lost = Number(res.lost || 0);

        explanation.textContent = lost > 0
            ? `${n(lost)} deposit updates were lost. Multiple threads read the same previous balance, calculated updated balances independently, and overwrote one another. These are not necessarily failed requests; they are incorrect final-balance results caused by concurrent writes without locking.`
            : "No lost updates were detected. The final balance matches the expected balance.";
    }

    function showAccountInfo(res) {
        let el = $("account-info");
        if (!el) {
            el = document.createElement("div");
            el.id = "account-info";
            el.style.cssText = "margin-bottom:14px;font-size:13px;color:var(--muted);";
            $("result-body").insertBefore(el, $("stats-top"));
        }
        if (res.customerName) {
            el.innerHTML = "Test account: <strong style='color:var(--mint)'>#"
                + esc(res.accountNumber) + "</strong> — " + esc(res.customerName);
            el.style.display = "block";
        } else {
            el.style.display = "none";
        }
    }

    function showResult(res) {
        const badge = $("verdict-badge");

        badge.textContent = res.passed ? "PASS" : "FAIL";
        badge.className = "badge " + (res.passed ? "pass" : "fail");

        $("result-idle").style.display = "none";
        $("result-body").style.display = "block";

        showAccountInfo(res);

        const line = $("verdict-line");
        line.className = res.passed ? "pass" : "fail";

        const lostPanel = $("lost-update-analysis");

        if (lostPanel) {
            lostPanel.style.display = "none";
        }

        if (testType === "single") {
            const lost = Number(res.lost || 0);

            $("stats-top").innerHTML =
                stat(
                    "Expected Deposits",
                    n(res.expected),
                    "Deposits that should have been applied"
                ) +
                stat(
                    "Final Balance",
                    rupee(res.actual),
                    "Final test-account balance",
                    res.passed ? "good" : "bad"
                ) +
                stat(
                    "Lost Updates",
                    n(lost),
                    "Deposits lost due to concurrent writes",
                    lost > 0 ? "bad" : "good"
                );

            $("stats-bottom").innerHTML =
                stat(
                    "Total Duration",
                    n(res.durationMs) + " ms",
                    "Time taken to complete the test"
                ) +
                stat(
                    "Throughput",
                    n(Math.round(res.throughput)) + " req/s",
                    "Requests processed per second"
                ) +
                stat(
                    "Successful Requests",
                    n(res.successCount),
                    "Deposit requests completed",
                    Number(res.successCount) === Number(res.expected)
                        ? "good" : "bad"
                ) +
                stat(
                    "Failed Requests",
                    n(res.failedCount),
                    "Requests that threw exceptions",
                    res.failedCount > 0 ? "bad" : "good"
                );

            line.textContent = res.passed
                ? "No deposit was lost. The per-account lock preserved every update."
                : `Race condition, incomplete request accounting, or failure classification problem detected. Lost balance: ${rupee(lost)}.`;

            showLostUpdateAnalysis(res);

        } else if (testType === "withdrawal") {

            $("stats-top").innerHTML =
                stat(
                    "Opening Balance",
                    rupee(res.openingBalance),
                    "Initial test-account balance"
                ) +
                stat(
                    "Final Balance",
                    rupee(res.finalBalance),
                    "Balance after concurrent withdrawals"
                ) +
                stat(
                    "Balance Mismatch",
                    rupee(res.balanceMismatch),
                    "Expected value: zero",
                    Number(res.balanceMismatch) !== 0 ? "bad" : "good"
                );

            $("stats-bottom").innerHTML =
                stat(
                    "Successful",
                    n(res.successCount),
                    "Withdrawals processed"
                ) +
                stat(
                    "Failed",
                    n(res.failedCount),
                    "Rejected withdrawal requests",
                    res.failedCount > 0 ? "bad" : "good"
                ) +
                stat(
                    "Insufficient Balance",
                    n(res.insufficientBalanceCount),
                    "Insufficient-balance rejections"
                ) +
                stat(
                    "Duration",
                    n(res.durationMs) + " ms",
                    "Time taken"
                ) +
                stat(
                    "Throughput",
                    n(Math.round(res.throughput)) + " req/s",
                    "Requests processed per second"
                );

            line.textContent = res.passed
                ? "All requests were accounted for, failures were classified, and the final balance is correct."
                : "The withdrawal test detected a count, classification, or balance-consistency problem.";

        } else {

            const diff = Number(res.difference || 0);

            const accountCount = Array.isArray(res.accountsUsed)
                ? res.accountsUsed.length
                : Number(res.accountsUsed || 0);

            $("stats-top").innerHTML =
                stat(
                    "Total Before",
                    rupee(res.totalBefore),
                    "Money in selected customer accounts before the test"
                ) +
                stat(
                    "Total After",
                    rupee(res.totalAfter),
                    "Money after concurrent transfers",
                    res.passed ? "good" : "bad"
                ) +
                stat(
                    "Difference",
                    rupee(res.difference),
                    "Must be zero",
                    diff !== 0 ? "bad" : "good"
                );

            $("stats-bottom").innerHTML =
                stat(
                    "Successful",
                    n(res.successCount),
                    "Completed transfers"
                ) +
                stat(
                    "Failed",
                    n(res.failedCount),
                    "Rejected transfers",
                    res.failedCount > 0 ? "bad" : "good"
                ) +
                stat(
                    "Pending",
                    n(res.pendingCount),
                    "Waiting for admin approval"
                ) +
                stat(
                    "Insufficient Balance",
                    n(res.insufficientBalanceCount),
                    "Insufficient-balance rejections"
                ) +
                stat(
                    "Duration",
                    n(res.durationMs) + " ms",
                    "Time taken"
                ) +
                stat(
                    "Throughput",
                    n(Math.round(res.throughput)) + " req/s",
                    "Requests processed per second"
                ) +
                stat(
                    "Accounts Used",
                    n(accountCount),
                    "Active customer accounts"
                );

            line.textContent = res.passed
                ? "Total money before and after is identical. Requests were accounted for and failures were classified."
                : "The total changed or some requests were not correctly accounted for or classified.";
        }

        showFailureAnalysis(res);
    }

    function bar(canvasId, values, colors, labels) {
        const existing = Chart.getChart(canvasId);

        if (existing) {
            existing.destroy();
        }

        return new Chart($(canvasId), {
            type: "bar",
            data: {
                labels,
                datasets: [{
                    data: values,
                    backgroundColor: colors,
                    borderRadius: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    x: {
                        ticks: { color: "#8FA89B" },
                        grid: { display: false }
                    },
                    y: {
                        ticks: { color: "#8FA89B" },
                        grid: {
                            color: "rgba(255,255,255,0.06)"
                        },
                        beginAtZero: true
                    }
                }
            }
        });
    }

    function drawCharts(runs) {
        if (typeof Chart === "undefined") return;

        const data = runs.slice(0, 12).reverse();

        const labels = data.map(r =>
            "RUN-" + String(r.runID).padStart(3, "0")
        );

        bar(
            "chart-lost",
            data.map(r => r.lostUpdates),
            data.map(r =>
                r.lostUpdates > 0 ? "#FF6B6B" : "#3DDC97"
            ),
            labels
        );

        bar(
            "chart-duration",
            data.map(r => r.duration),
            data.map(r =>
                r.lockEnabled ? "#3DDC97" : "#8FA89B"
            ),
            labels
        );
    }

    async function loadRuns() {
        try {
            const runs = await api("/stress-test/runs");
            runsCache = runs;

            $("runs-body").innerHTML = runs.length
                ? runs.map(r => `<tr>
                    <td class="mono">RUN-${String(r.runID).padStart(3, "0")}</td>
                    <td>${formatDate(r.dateTime)}</td>
                    <td class="right mono">${n(r.requestNo)}</td>
                    <td class="right mono good">${n(r.successCount)}</td>
                    <td class="right mono ${r.failedCount > 0 ? "bad" : ""}">${n(r.failedCount)}</td>
                    <td class="right mono">${n(r.duration)}</td>
                    <td class="right mono">${n(Math.round(r.throughput))}</td>
                    <td class="right">
                        <span class="pill ${r.lockEnabled ? "on" : "off"}">
                            ${r.lockEnabled ? "ON" : "OFF"}
                        </span>
                    </td>
                    <td class="right mono ${r.lostUpdates > 0 ? "bad" : ""}">
                        ${n(r.lostUpdates)}
                    </td>
                    <td class="mono">
                        ${esc(r.failureSummary || "—").replaceAll("\n", " | ")}
                    </td>
                    <td class="right">
                        <button type="button" class="past-pdf" data-id="${r.runID}"
                            style="padding:4px 10px;border-radius:6px;border:1px solid var(--mint);background:rgba(61,220,151,0.08);color:var(--mint);font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;">Export PDF</button>
                    </td>
                </tr>`).join("")
                : `<tr><td colspan="11">No runs yet.</td></tr>`;

            drawCharts(runs);

        } catch (e) {
            showMessage(e.message, true);
        }
    }

    $("run-btn").addEventListener("click", async () => {
        const threads = Number($("threads").value);
        const requests = Number($("requests").value);
        const lockOn = $("lock-toggle").checked;

        const maxReq = testType === "transfer" ? 1000 : 2000;

        if (!Number.isInteger(threads) || threads < 1 || threads > 100) {
            return showMessage(
                "Threads must be a whole number from 1 to 100.",
                true
            );
        }

        if (!Number.isInteger(requests)
                || requests < 1
                || requests > maxReq) {
            return showMessage(
                `Requests must be a whole number from 1 to ${maxReq.toLocaleString("en-IN")}.`,
                true
            );
        }

        const btn = $("run-btn");

        btn.disabled = true;
        $("run-label").textContent = "Running...";
        $("message").style.display = "none";
        hideExportButton();
        lastRun = null;
        $("result-body").style.display = "none";
        $("result-idle").style.display = "block";

        $("result-idle").textContent =
            "Running " + n(requests) + " requests on "
            + threads + " threads...";

        $("verdict-badge").textContent = "RUNNING";
        $("verdict-badge").className = "badge";

        try {
            let res;

            if (testType === "single") {
                res = await api(
                    "/stress-test",
                    "POST",
                    { threads, requests, lockOn }
                );

            } else if (testType === "withdrawal") {
                res = await api(
                    "/stress-test/withdrawals",
                    "POST",
                    { threads, requests, lockOn: true }
                );

            } else {
                res = await api(
                    "/stress-test/transfers",
                    "POST",
                    { threads, requests }
                );
            }

            showResult(res);

            lastRun = {
                result: res,
                type: testType,
                threads,
                requests,
                lockOn: testType === "single" ? lockOn : true
            };
            showExportButton();
            await loadRuns();

        } catch (e) {
            $("result-idle").textContent =
                "The test could not finish.";

            $("verdict-badge").textContent = "ERROR";
            $("verdict-badge").className = "badge fail";

            showMessage(e.message, true);

        } finally {
            btn.disabled = false;
            $("run-label").textContent = "Run Test";
        }
    });

    $("runs-body").addEventListener("click", event => {
        const btn = event.target.closest(".past-pdf");
        if (!btn) return;

        const run = runsCache.find(r => String(r.runID) === btn.dataset.id);
        if (!run) return;

        if (run.reportPayload) {
            try {
                exportStressPdf(JSON.parse(run.reportPayload));
                return;
            } catch (e) {
                console.error("Failed to parse saved report payload:", e);
            }
        }
        exportPastRunPdf(run);
    });

    setType("single");
    loadRuns();

})();