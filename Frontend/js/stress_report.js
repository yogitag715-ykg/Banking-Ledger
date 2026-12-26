(function () {
    const n = v => Number(v || 0).toLocaleString("en-IN");

    const rupee = v =>
        "₹" + Number(v || 0).toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));

    const TYPE_NAME = {
        single: "Single-account deposits",
        withdrawal: "Concurrent withdrawals",
        transfer: "Multi-account transfers"
    };

    const TYPE_INTRO = {
        single:
            "Many threads deposit random amounts (₹100–₹1,000) into an active customer account at the same time. " +
            "Without a lock, two threads can read the same balance and overwrite each other, " +
            "so some deposits are lost. With the per-account lock, every deposit waits for its turn " +
            "and no update is lost.",
        withdrawal:
            "Many threads withdraw random amounts (₹100–₹1,000) from an active customer account at the same time. " +
            "Requests within the available balance must succeed, and requests after the balance runs out " +
            "must be rejected as Insufficient balance. The balance must never go negative.",
        transfer:
            "Many threads transfer random amounts (₹100–₹1,000) between active customer accounts at the same time. " +
            "A transfer only moves money from one account to another, so the total money across all " +
            "participating accounts must be exactly the same before and after the test."
    };

    function reasonMeaning(reason) {
        const r = String(reason || "").toLowerCase();
        if (r.includes("insufficient")) {
            return "The account did not have enough money for the request. This is a correct and expected rejection.";
        }
        if (r.includes("inactive") || r.includes("closed")) {
            return "The account was inactive or closed, and the system refuses transactions on such accounts.";
        }
        if (r.includes("invalid account") || r.includes("not found")) {
            return "The account number does not exist.";
        }
        if (r.includes("invalid amount")) {
            return "The amount was not valid (zero, negative or missing).";
        }
        if (r.includes("lock") || r.includes("concurrency")) {
            return "A locking or concurrency problem occurred while the request was processed.";
        }
        if (r.includes("database")) {
            return "The database reported an error while the request was saved.";
        }
        if (r.includes("validation")) {
            return "The request broke a business rule of the system.";
        }
        if (r.includes("reject")) {
            return "The administrator rejected the request.";
        }
        if (r.includes("unexpected")) {
            return "An unexpected error occurred while the request was processed.";
        }
        return "The system recorded the request as failed with this reason.";
    }

    const BORDER = "1px solid #cfd8d3";

   const cell = (bg, color, extra) =>
        `background:${bg} !important;color:${color} !important;border:${BORDER};padding:2.5px 9px;font-family:Arial,Helvetica,sans-serif;vertical-align:top;${extra || ""}`;

    function h2(text) {
        return `<div style="font-size:14.5px;font-weight:700;color:#0b5d3b;margin:8px 0 4px;border-bottom:2px solid #0b5d3b;padding-bottom:3px;page-break-after:avoid;break-after:avoid;">${esc(text)}</div>`;
    }

    function section(title, body) {
        return `<div>${h2(title)}${body}</div>`;
    }

    function para(text) {
        return `<div class="keep" style="font-size:12.5px;line-height:1.6;color:#222;margin:0 0 8px;">${text}</div>`;
    }

    function metaRow(label, value) {
        return `<tr>
            <td style="${cell("#f1f6f3", "#111", "font-weight:700;width:34%;font-size:12px;")}">${esc(label)}</td>
            <td style="${cell("#ffffff", "#111", "font-size:12px;")}">${value}</td>
        </tr>`;
    }

    function resultRow(label, value, meaning, tone) {
        const color = tone === "bad" ? "#c62828" : tone === "good" ? "#0b7a43" : "#111";
        return `<tr style="page-break-inside:avoid;">
            <td style="${cell("#ffffff", "#111", "font-size:12px;font-weight:700;width:27%;")}">${esc(label)}</td>
            <td style="${cell("#ffffff", color, "font-size:12px;font-weight:700;width:20%;")}">${value}</td>
            <td style="${cell("#ffffff", "#333", "font-size:11.5px;")}">${meaning}</td>
        </tr>`;
    }

    function table(rows) {
        return `<table style="width:100%;border-collapse:collapse;margin:0 0 6px;background:#ffffff !important;color:#111 !important;">${rows}</table>`;
    }

    function resultHeader() {
        const th = cell("#0b5d3b", "#ffffff", "font-size:12px;text-align:left;");
        return `<tr><th style="${th}">Metric</th><th style="${th}">Value</th><th style="${th}">What it means</th></tr>`;
    }

    function buildSingle(run, res) {
        const lost = Number(res.lost || 0);
        const failed = Number(res.failedCount || 0);
        const success = res.successCount ?? (run.requests - failed);
        const expected = Number(res.expected || 0);
        const actual = Number(res.actual || 0);
        const startBal = Number(res.startingBalance || 0);
        const finalBal = Number(res.finalBalance ?? (startBal + actual));
        const accLabel = res.customerName ? `${esc(res.customerName)} (#${esc(res.accountNumber)})` : "the selected customer account";

        const rows =
            resultRow("Starting balance", rupee(startBal),
                "Customer account balance before the test started.") +
            resultRow("Expected net deposit", rupee(expected),
                "Total sum of all deposit amounts sent across threads.") +
            resultRow("Actual net deposit", rupee(actual),
                "Actual increase recorded in the account balance.", res.passed ? "good" : "bad") +
            resultRow("Final balance", rupee(finalBal),
                "Customer account balance after all deposits completed.", res.passed ? "good" : "bad") +
            resultRow("Lost amount", rupee(lost),
                "Money overwritten by concurrent threads (expected − actual). Must be ₹0.00.",
                lost > 0 ? "bad" : "good") +
            resultRow("Successful requests", n(success),
                "Requests that finished without an error. A request can succeed and still be lost if the lock is OFF.") +
            resultRow("Failed requests", n(failed),
                "Requests that threw an error.", failed > 0 ? "bad" : "good");

        let explain;
        if (run.lockOn) {
            explain = res.passed
                ? `The test ran with the per-account lock <b>ON</b> on ${accLabel}. ${n(run.requests)} deposits totaling ${rupee(expected)} were sent from ${n(run.threads)} threads at the same time. ` +
                  `The balance moved from ${rupee(startBal)} to ${rupee(finalBal)}, an exact gain of ${rupee(actual)}, and no money was lost. ` +
                  `The lock made each thread wait its turn, so every deposit was applied. <b>Verdict: PASS.</b>`
                : `The test ran with the lock <b>ON</b>, but the actual gain is ${rupee(actual)} instead of ${rupee(expected)} ` +
                  `(${rupee(lost)} lost). This is not expected and must be investigated. <b>Verdict: FAIL.</b>`;
        } else if (lost > 0) {
            explain = `The test ran with the lock <b>OFF</b> on purpose on ${accLabel}, to show what happens without protection. ${n(run.requests)} deposits totaling ${rupee(expected)} were sent from ${n(run.threads)} threads at the same time. ` +
                `Many threads read the same old balance, added their deposit independently and wrote the result back, overwriting each other. ` +
                `The actual gain is only ${rupee(actual)} instead of ${rupee(expected)}, so <b>${rupee(lost)} was lost</b>. ` +
                `<b>Verdict: FAIL</b>, which is the expected result of this demonstration. It proves the race condition is real, ` +
                `and the same test with the lock ON passes.`;
        } else {
            explain = `The test ran with the lock <b>OFF</b>, but no deposit was lost this time. A race condition depends on timing, so it may not happen on every run. ` +
                `The actual gain is ${rupee(actual)} against the expected ${rupee(expected)}. ` +
                `<b>Verdict: ${res.passed ? "PASS" : "FAIL"}.</b> Run it again with more threads to see lost updates.`;
        }

        return { rows, explain };
    }

    function buildWithdrawal(run, res) {
        const opening = Number(res.openingBalance || 0);
        const success = Number(res.successCount || 0);
        const failed = Number(res.failedCount || 0);
        const insufficient = Number(res.insufficientBalanceCount || 0);
        const mismatch = Number(res.balanceMismatch || 0);
        const accLabel = res.customerName ? `${esc(res.customerName)} (#${esc(res.accountNumber)})` : "the selected customer account";

        const rows =
            resultRow("Opening balance", rupee(opening),
                "Customer account balance before the concurrent withdrawals started.") +
            resultRow("Final balance", rupee(res.finalBalance),
                "Balance after all withdrawals finished. It must equal the opening balance minus the successful withdrawals.") +
            resultRow("Balance mismatch", rupee(mismatch),
                "Difference between the actual and the expected final balance. Must be ₹0.00.",
                mismatch !== 0 ? "bad" : "good") +
            resultRow("Successful withdrawals", n(success),
                "Withdrawals that were completed.") +
            resultRow("Failed withdrawals", n(failed),
                "Withdrawals the system rejected.", failed > 0 ? "bad" : "good") +
            resultRow("Insufficient balance", n(insufficient),
                "Rejections because the available balance ran out.");

        const explain =
            `${n(run.requests)} concurrent withdrawals were sent from ${n(run.threads)} threads against ${accLabel} (opening balance ${rupee(opening)}). ` +
            `<b>${n(success)} succeeded and ${n(failed)} were rejected</b>` +
            (insufficient ? `, ${n(insufficient)} of them as Insufficient balance` : "") + `. ` +
            `The final balance is ${rupee(res.finalBalance)} and the balance mismatch is ${rupee(mismatch)}. ` +
            (res.passed
                ? `Every request was accounted for, the balance never went negative, and no two threads withdrew the same money, because the balance check and the deduction happen together inside the lock. <b>Verdict: PASS.</b>`
                : `The counts or the final balance do not match the expected values, so a consistency problem was detected. <b>Verdict: FAIL.</b>`);

        return { rows, explain };
    }

    function buildTransfer(run, res) {
        const difference = Number(res.difference || 0);
        const success = Number(res.successCount || 0);
        const failed = Number(res.failedCount || 0);
        const pending = Number(res.pendingCount || 0);
        const insufficient = Number(res.insufficientBalanceCount || 0);
        const accounts = Array.isArray(res.accountsUsed)
            ? res.accountsUsed.length : Number(res.accountsUsed || 0);

        const rows =
            resultRow("Total before", rupee(res.totalBefore),
                "Total money in the selected customer accounts before the test.") +
            resultRow("Total after", rupee(res.totalAfter),
                "Total money in the same accounts after all transfers finished.",
                difference !== 0 ? "bad" : "good") +
            resultRow("Difference", rupee(difference),
                "Total after minus total before. Must be ₹0.00, because transfers only move money.",
                difference !== 0 ? "bad" : "good") +
            resultRow("Successful transfers", n(success),
                "Transfers that were completed.") +
            resultRow("Failed transfers", n(failed),
                "Transfers the system rejected.", failed > 0 ? "bad" : "good") +
            resultRow("Pending transfers", n(pending),
                "Transfers held for administrator approval because of their amount.") +
            resultRow("Insufficient balance", n(insufficient),
                "Rejections because the sender did not have enough money.") +
            resultRow("Accounts used", n(accounts),
                "Number of active customer accounts that took part in the test.");

        const explain =
            `${n(run.requests)} transfers were sent from ${n(run.threads)} threads at the same time across ${n(accounts)} active customer accounts. ` +
            `The total money was ${rupee(res.totalBefore)} before and ${rupee(res.totalAfter)} after, a difference of ${rupee(difference)}. ` +
            `<b>${n(success)} transfers succeeded and ${n(failed)} were rejected</b>` +
            (insufficient ? ` (${n(insufficient)} for Insufficient balance)` : "") + `. ` +
            (res.passed
                ? `No money was created or destroyed. Transfers lock both accounts, always the lower account number first, so two opposite transfers can never block each other, and no update is lost. <b>Verdict: PASS.</b>`
                : `The total money changed or some requests were not accounted for. <b>Verdict: FAIL.</b>`);

        return { rows, explain };
    }

    function buildFailureAnalysis(res) {
        const counts = Object.entries(res.failureReasonCounts || {});
        const failed = Number(res.failedCount || 0);

        if (counts.length === 0) {
            return para("No failed requests were recorded in this run.");
        }

        const classified = counts.reduce((s, [, c]) => s + Number(c || 0), 0);

        const th = cell("#0b5d3b", "#ffffff", "font-size:12px;text-align:left;");
        const rows = counts.map(([reason, count]) => `
            <tr style="page-break-inside:avoid;">
                <td style="${cell("#ffffff", "#111", "font-size:12px;font-weight:700;width:27%;")}">${esc(reason)}</td>
                <td style="${cell("#ffffff", "#c62828", "font-size:12px;font-weight:700;width:20%;")}">${n(count)}</td>
                <td style="${cell("#ffffff", "#333", "font-size:11.5px;")}">${esc(reasonMeaning(reason))}</td>
            </tr>`).join("");

        return table(
            `<tr><th style="${th}">Reason</th><th style="${th}">Count</th><th style="${th}">What it means</th></tr>` + rows
        ) + para(`Classified <b>${n(classified)} of ${n(failed || classified)}</b> failed requests. ` +
            `Every failure is saved with its reason, so nothing disappears without a record.`);
    }

    function buildReportHtml(run) {
        const res = run.result || {};
        const type = run.type;
        const passed = !!res.passed;
        const duration = Number(res.durationMs || 0);
        const throughput = res.throughput != null
            ? Number(res.throughput)
            : (Number(run.requests) * 1000) / Math.max(duration, 1);

        const runId = res.runID != null
            ? "RUN-" + String(res.runID).padStart(3, "0") : "—";

        const content =
            type === "single" ? buildSingle(run, res)
            : type === "withdrawal" ? buildWithdrawal(run, res)
            : buildTransfer(run, res);

        const verdictBg = passed ? "#e3f4ea" : "#fde8e8";
        const verdictColor = passed ? "#0b7a43" : "#c62828";

        const common =
            resultRow("Total duration", n(duration) + " ms",
                "Time taken to complete the whole test.") +
            resultRow("Throughput", n(Math.round(throughput)) + " req/s",
                `Requests per second = ${n(run.requests)} × 1000 ÷ ${n(duration)} ms.`);

        const targetAccountRow = res.accountNumber
            ? metaRow("Target account", esc(`${res.customerName || "Customer"} (#${res.accountNumber})`))
            : (Array.isArray(res.accountsUsed)
                ? metaRow("Target accounts", esc(`${res.accountsUsed.length} active customer accounts (${res.accountsUsed.join(", ")})`))
                : "");

        return `
        <div style="width:700px;padding:6px 8px;background:#ffffff;color:#111111;font-family:Arial,Helvetica,sans-serif;">

            <div style="text-align:center;border-bottom:3px solid #0b5d3b;padding-bottom:6px;">
                <div style="font-size:11px;letter-spacing:2px;color:#555;">HIGH-THROUGHPUT CONCURRENT BANKING LEDGER</div>
                <div style="font-size:20px;font-weight:700;color:#0b5d3b;margin-top:2px;">System Verification Report</div>
            </div>

            <div style="margin:6px 0 0;">
                ${table(
                    metaRow("Run ID", esc(runId)) +
                    metaRow("Date and time", esc(new Date().toLocaleString("en-IN"))) +
                    metaRow("Test type", esc(TYPE_NAME[type] || type)) +
                    targetAccountRow +
                    metaRow("Number of threads", n(run.threads)) +
                    metaRow("Number of requests", n(run.requests)) +
                    metaRow("Lock (synchronization)", run.lockOn ? "ON" : "OFF")
                )}
            </div>

           <div class="keep" style="margin:6px 0 0;padding:6px;border-radius:6px;background:${verdictBg};color:${verdictColor};text-align:center;font-size:16px;font-weight:700;">
                VERDICT: ${passed ? "PASS" : "FAIL"}
            </div>

            ${section("1. What this test checks", para(TYPE_INTRO[type] || ""))}

            ${section("2. Results", table(resultHeader() + content.rows + common))}

            <div style="page-break-before:always;break-before:page;">
                ${section("3. Explanation of the result", para(content.explain))}
            </div>

            ${section("4. Failure analysis", buildFailureAnalysis(res))}

            ${section("5. Conclusion", para(
                passed
                    ? "The system gave the correct result under concurrent load. The per-account locking keeps every balance correct, even when many requests hit the same account at the same time."
                    : (type === "single" && !run.lockOn
                        ? "This run was made with the lock OFF to demonstrate the race condition. It shows what would go wrong without the per-account lock. Run the test again with the lock ON to see the system pass."
                        : "The run did not give the expected result and should be investigated before the system is relied on.")
            ))}

            <div style="margin-top:10px;border-top:1px solid #cfd8d3;padding-top:6px;font-size:10.5px;color:#666;text-align:center;">
                This test runs directly on active customer accounts in the ledger database and records real transactions.
            </div>
        </div>`;
    }

    function parseSummary(text) {
        return String(text || "").split("\n").map(line => {
            const m = line.match(/^(.*?) \((\d+)\): (.*)$/);
            return m ? { reason: m[1], count: Number(m[2]), example: m[3] } : null;
        }).filter(Boolean);
    }

    function buildPastHtml(run) {
        const requests = Number(run.requestNo || 0);
        const success = Number(run.successCount || 0);
        const failed = Number(run.failedCount || 0);
        const lost = Number(run.lostUpdates || 0);
        const duration = Number(run.duration || 0);
        const throughput = run.throughput != null
            ? Number(run.throughput)
            : (requests * 1000) / Math.max(duration, 1);
        const lockOn = !!run.lockEnabled;
        const countsOk = success + failed === requests;
        const passed = lost === 0 && countsOk;

        const runId = "RUN-" + String(run.runID).padStart(3, "0");
        const when = run.dateTime
            ? new Date(run.dateTime).toLocaleString("en-IN") : "—";

        const typeText = lockOn ? "Not recorded for this run" : TYPE_NAME.single;

        const rows =
            resultRow("Requests", n(requests), "Total requests sent in the test.") +
            resultRow("Successful requests", n(success), "Requests that finished without an error.") +
            resultRow("Failed requests", n(failed),
                "Requests the system rejected, each with a reason (see section 3).",
                failed > 0 ? "bad" : "good") +
            resultRow("Lost amount / updates", n(lost),
                "Amount or updates overwritten by another thread. Must be 0 when the lock is ON.",
                lost > 0 ? "bad" : "good") +
            resultRow("Total duration", n(duration) + " ms", "Time taken to complete the whole test.") +
            resultRow("Throughput", n(Math.round(throughput)) + " req/s",
                `Requests per second = ${n(requests)} × 1000 ÷ ${n(duration)} ms.`);

        let explain;
        if (!lockOn && lost > 0) {
            explain = `This run was made with the lock <b>OFF</b> on purpose, to show what happens without protection. ` +
                `${n(requests)} requests ran at the same time and <b>${rupee(lost)} was lost</b>, because threads read the same old balance ` +
                `and overwrote each other. <b>Verdict: FAIL</b>, which is the expected result of this demonstration. ` +
                `It proves the race condition is real, and a run with the lock ON loses nothing.`;
        } else if (!lockOn) {
            explain = `This run was made with the lock <b>OFF</b>, but no update was lost this time. A race condition depends on timing, so it does not happen on every run. ` +
                `<b>Verdict: ${passed ? "PASS" : "FAIL"}.</b>`;
        } else if (passed) {
            explain = `This run used the per-account lock (<b>ON</b>). ${n(requests)} requests ran at the same time: ${n(success)} succeeded and ${n(failed)} were rejected with a reason` +
                `, so every request is accounted for. No update was lost (lost = 0), so no money was created or destroyed. <b>Verdict: PASS.</b>`;
        } else {
            explain = `This run used the lock (<b>ON</b>), but ${lost > 0 ? rupee(lost) + " was lost" : "the successful and failed requests do not add up to the total"}. ` +
                `This is not expected and must be investigated. <b>Verdict: FAIL.</b>`;
        }

        const parsed = parseSummary(run.failureSummary);
        let failureHtml;
        if (parsed.length === 0) {
            failureHtml = para("No failed requests were recorded in this run.");
        } else {
            const th = cell("#0b5d3b", "#ffffff", "font-size:12px;text-align:left;");
            const body = parsed.map(p => `
                <tr style="page-break-inside:avoid;">
                    <td style="${cell("#ffffff", "#111", "font-size:12px;font-weight:700;width:27%;")}">${esc(p.reason)}</td>
                    <td style="${cell("#ffffff", "#c62828", "font-size:12px;font-weight:700;width:20%;")}">${n(p.count)}</td>
                    <td style="${cell("#ffffff", "#333", "font-size:11.5px;")}">${esc(reasonMeaning(p.reason))}<br><i>Example message: ${esc(p.example)}</i></td>
                </tr>`).join("");
            const classified = parsed.reduce((t, p) => t + p.count, 0);
            failureHtml = table(
                `<tr><th style="${th}">Reason</th><th style="${th}">Count</th><th style="${th}">What it means</th></tr>` + body
            ) + para(`Classified <b>${n(classified)} of ${n(failed || classified)}</b> failed requests.`);
        }

        const verdictBg = passed ? "#e3f4ea" : "#fde8e8";
        const verdictColor = passed ? "#0b7a43" : "#c62828";

        return `
        <div style="width:700px;padding:6px 8px;background:#ffffff;color:#111111;font-family:Arial,Helvetica,sans-serif;">

            <div style="text-align:center;border-bottom:3px solid #0b5d3b;padding-bottom:10px;">
                <div style="font-size:11px;letter-spacing:2px;color:#555;">HIGH-THROUGHPUT CONCURRENT BANKING LEDGER</div>
                <div style="font-size:22px;font-weight:700;color:#0b5d3b;margin-top:4px;">System Verification Report</div>
            </div>

            <div style="margin:10px 0 0;">
                ${table(
                    metaRow("Run ID", esc(runId)) +
                    metaRow("Date and time", esc(when)) +
                    metaRow("Test type", esc(typeText)) +
                    metaRow("Number of requests", n(requests)) +
                    metaRow("Lock (synchronization)", lockOn ? "ON" : "OFF")
                )}
            </div>

            <div class="keep" style="margin:10px 0 0;padding:8px;border-radius:6px;background:${verdictBg};color:${verdictColor};text-align:center;font-size:18px;font-weight:700;">
                VERDICT: ${passed ? "PASS" : "FAIL"}
            </div>

            ${section("1. Results", table(resultHeader() + rows))}

            ${section("2. Explanation of the result", para(explain))}

            ${section("3. Failure analysis", failureHtml)}

            <div style="margin-top:10px;border-top:1px solid #cfd8d3;padding-top:6px;font-size:10.5px;color:#666;text-align:center;">
                Report generated from the saved record of this run. The verdict is calculated from the saved counts. Thread count and balance figures are shown only in the report exported right after a test.
            </div>
        </div>`;
    }

    function savePdf(html, filename) {
        if (typeof html2pdf === "undefined") {
            alert("PDF library could not be loaded. Check that js/html2pdf.bundle.min.js is in the js folder and reload the page.");
            return Promise.reject(new Error("html2pdf missing"));
        }

        const wrap = document.createElement("div");
        wrap.style.cssText = "width:700px;background:#ffffff;";
        wrap.innerHTML =
            `<style>
                .pdf-root, .pdf-root * { box-sizing: border-box !important; }
                .pdf-root { width: 700px !important; background: #ffffff !important; }
                .pdf-root table { width: 100% !important; min-width: 0 !important; table-layout: fixed !important; border-collapse: collapse !important; }
                .pdf-root td, .pdf-root th { white-space: normal !important; overflow-wrap: anywhere !important; word-break: normal !important; }
            </style>
            <div class="pdf-root">${html}</div>`;

        const prevX = window.scrollX, prevY = window.scrollY;
        window.scrollTo(0, 0);
        const restore = () => window.scrollTo(prevX, prevY);

        return html2pdf().set({
            margin: [10, 10, 10, 10],
            filename,
            image: { type: "jpeg", quality: 0.98 },
            html2canvas: {
                scale: 2,
                backgroundColor: "#ffffff",
                scrollX: 0,
                scrollY: 0
            },
            jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
            pagebreak: { mode: ["css", "legacy"], avoid: [".keep", "tr"] }
        }).from(wrap).save().then(restore, e => { restore(); throw e; });
    }

    function exportStressPdf(run) {
        const id = run.result && run.result.runID != null
            ? "RUN-" + String(run.result.runID).padStart(3, "0") : "Run";
        return savePdf(buildReportHtml(run), id + "_System_Verification_Report.pdf");
    }

    function exportPastRunPdf(run) {
        const id = "RUN-" + String(run.runID).padStart(3, "0");
        return savePdf(buildPastHtml(run), id + "_System_Verification_Report.pdf");
    }

    window.exportStressPdf = exportStressPdf;
    window.exportPastRunPdf = exportPastRunPdf;
    window.buildStressReportHtml = buildReportHtml;
})();