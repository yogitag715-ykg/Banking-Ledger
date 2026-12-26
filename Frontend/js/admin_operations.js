(function () {
    const $ = id => document.getElementById(id);

    const operation = document.body.dataset.operation;
    const form = $("operation-form");
    const message = $("operation-message");
    const result = $("operation-result");
    const submitButton = $("submit-operation");

    let accounts = [];
    let reviewConfirmed = false;

    requireLogin("ADMIN");

    const currentUser = getUser();

    if (currentUser && $("user-name")) {
        $("user-name").textContent = currentUser.name || "Administrator";
    }

    $("logout-btn").addEventListener("click", logout);

    function showMessage(text, isError = false) {
        message.textContent = text;
        message.className = isError
            ? "operation-message error"
            : "operation-message success";
        message.hidden = false;
    }

    function findAccount(number) {
        return accounts.find(account =>
            String(account.accountNumber) === String(number)
        );
    }

    function accountLabel(account) {
        if (!account) return "";
        return `${account.name || "Customer"} — ${account.accountNumber}`;
    }

    function dispatchAccountChange(select) {
        select.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function syncSearchInput(select) {
        const input = select._searchInput;
        const account = findAccount(select.value);

        if (input) {
            input.value = account ? accountLabel(account) : "";
        }
    }

    function renderAccountSuggestions(select, query = "") {
        const list = select._suggestionList;
        if (!list) return;

        const term = query.trim().toLowerCase();
        const matches = accounts.filter(account => {
            const searchable = [
                account.name,
                account.accountNumber,
                account.email,
                account.mobile,
                account.phone,
                account.status
            ].filter(Boolean).join(" ").toLowerCase();

            return searchable.includes(term);
        }).slice(0, 12);

        list.innerHTML = "";

        if (!matches.length) {
            const empty = document.createElement("div");
            empty.textContent = "No matching accounts found.";
            empty.style.cssText = "padding:12px 14px;color:#94a3b8;font-size:12px;";
            list.appendChild(empty);
        } else {
            matches.forEach(account => {
                const option = document.createElement("button");
                option.type = "button";
                option.style.cssText = "display:flex;width:100%;justify-content:space-between;align-items:center;gap:12px;padding:11px 13px;border:0;border-bottom:1px solid rgba(148,163,184,.12);background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit;";

                const name = document.createElement("span");
                name.textContent = `${account.name || "Customer"} — ${account.accountNumber}`;

                const status = document.createElement("small");
                status.textContent = account.status || "Unknown";
                status.style.cssText = "flex-shrink:0;color:#94a3b8;font-size:10px;";

                option.append(name, status);
                option.addEventListener("mousedown", event => event.preventDefault());
                option.addEventListener("click", () => {
                    select.value = String(account.accountNumber);
                    syncSearchInput(select);
                    list.hidden = true;
                    dispatchAccountChange(select);
                });
                list.appendChild(option);
            });
        }

        list.hidden = false;
    }

    function makeSearchableSelect(select, placeholder) {
        if (select._searchInput) return;

        const wrapper = document.createElement("div");
        wrapper.style.cssText = "position:relative;width:100%;";
        select.parentNode.insertBefore(wrapper, select);
        wrapper.appendChild(select);

        const input = document.createElement("input");
        input.type = "text";
        input.id = `${select.id}-search`;
        input.autocomplete = "off";
        input.placeholder = placeholder;
        input.setAttribute("aria-label", placeholder);
        input.required = true;

        const computed = window.getComputedStyle(select);
        [
            "backgroundColor",
            "color",
            "border",
            "borderRadius",
            "padding",
            "font",
            "letterSpacing",
            "height",
            "boxSizing",
            "width"
        ].forEach(property => {
            input.style[property] = computed[property];
        });

        input.style.width = "100%";
        input.style.outline = "none";

        const label = select.parentElement.querySelector(`label[for="${select.id}"]`);
        if (label) label.htmlFor = input.id;

        const list = document.createElement("div");
        list.hidden = true;
        list.style.cssText = "position:absolute;top:calc(100% + 5px);left:0;right:0;z-index:1000;max-height:260px;overflow-y:auto;background:#10251f;border:1px solid rgba(148,163,184,.3);border-radius:9px;box-shadow:0 12px 28px rgba(0,0,0,.35);color:#f1f5f9;";

        select.required = false;
        select.style.display = "none";

        wrapper.insertBefore(input, select);
        wrapper.appendChild(list);

        select._searchInput = input;
        select._suggestionList = list;

        input.addEventListener("focus", () => {
            renderAccountSuggestions(
                select,
                input.value === accountLabel(findAccount(select.value))
                    ? ""
                    : input.value
            );
        });

        input.addEventListener("input", () => {
            select.value = "";
            dispatchAccountChange(select);
            renderAccountSuggestions(select, input.value);
        });

        input.addEventListener("keydown", event => {
            if (event.key === "Escape") list.hidden = true;
        });

        input.addEventListener("blur", () => {
            window.setTimeout(() => {
                list.hidden = true;
                if (select.value) syncSearchInput(select);
            }, 150);
        });
    }

    function customerDetails(account, heading) {
        if (!account) return "";

        const rows = [
            `<div class="detail-row">
                <span>${heading}</span>
                <strong>${esc(account.name || "N/A")}</strong>
            </div>`,
            `<div class="detail-row">
                <span>Account number</span>
                <strong>${esc(account.accountNumber)}</strong>
            </div>`
        ];

        if (account.email) {
            rows.push(`
                <div class="detail-row">
                    <span>Email</span>
                    <strong>${esc(account.email)}</strong>
                </div>
            `);
        }

        const mobile = account.mobile || account.phone;

        if (mobile) {
            rows.push(`
                <div class="detail-row">
                    <span>Mobile</span>
                    <strong>${esc(mobile)}</strong>
                </div>
            `);
        }

        return rows.join("");
    }

    function showResult(data, details = {}) {
        result.hidden = false;

        const rows = [];

        if (operation === "transfer") {
            rows.push(
                `<div><span>Sender</span><strong>${esc(details.sender?.name || "N/A")}</strong></div>`,
                `<div><span>Sender account</span><strong>${esc(data.fromAccount ?? details.sender?.accountNumber ?? "N/A")}</strong></div>`
            );

            if (details.sender?.email) {
                rows.push(`<div><span>Sender email</span><strong>${esc(details.sender.email)}</strong></div>`);
            }

            if (details.sender?.mobile || details.sender?.phone) {
                rows.push(`<div><span>Sender mobile</span><strong>${esc(details.sender.mobile || details.sender.phone)}</strong></div>`);
            }

            rows.push(
                `<div><span>Receiver</span><strong>${esc(details.receiver?.name || "N/A")}</strong></div>`,
                `<div><span>Receiver account</span><strong>${esc(data.toAccount ?? details.receiver?.accountNumber ?? "N/A")}</strong></div>`
            );

            if (details.receiver?.email) {
                rows.push(`<div><span>Receiver email</span><strong>${esc(details.receiver.email)}</strong></div>`);
            }

            if (details.receiver?.mobile || details.receiver?.phone) {
                rows.push(`<div><span>Receiver mobile</span><strong>${esc(details.receiver.mobile || details.receiver.phone)}</strong></div>`);
            }

            if (details.senderBefore) {
                rows.push(`<div><span>Sender balance before</span><strong>${rupee(details.senderBefore.balance)}</strong></div>`);
            }

            if (details.senderAfter) {
                rows.push(`<div><span>Sender balance after</span><strong>${rupee(details.senderAfter.balance)}</strong></div>`);
            }

            if (details.receiverBefore) {
                rows.push(`<div><span>Receiver balance before</span><strong>${rupee(details.receiverBefore.balance)}</strong></div>`);
            }

            if (details.receiverAfter) {
                rows.push(`<div><span>Receiver balance after</span><strong>${rupee(details.receiverAfter.balance)}</strong></div>`);
            }
        } else {
            rows.push(customerDetails(details.customer, "Customer"));

            if (details.customerBefore) {
                rows.push(`<div><span>Balance before</span><strong>${rupee(details.customerBefore.balance)}</strong></div>`);
            }

            const balanceAfter =
                details.customerAfter?.balance ?? data.balanceAfter;

            if (balanceAfter != null) {
                rows.push(`<div><span>Balance after</span><strong>${rupee(balanceAfter)}</strong></div>`);
            }
        }

        rows.push(
            `<div><span>Operation</span><strong>${esc(data.operation || operation.toUpperCase())}</strong></div>`,
            `<div><span>Status</span><strong>${esc(data.status || "Success")}</strong></div>`,
            `<div><span>Amount</span><strong>${rupee(data.amount)}</strong></div>`
        );

        result.innerHTML = rows.join("") +
            `<p>${esc(data.message || "")}</p>`;
    }

    function showOperationReport(data, details) {
        const container = $("account-summary");

        if (!container) return;

        const customer = details.customer;
        const before = details.customerBefore;
        const after = details.customerAfter;

        if (!customer || !before || !after) {
            showMessage(
                "Transaction response received, but the updated account details could not be loaded.",
                true
            );
            return;
        }

        const rows = [
            `<div class="detail-name">Transaction Receipt</div>`,
            customerDetails(customer, "Customer"),
            `<div class="detail-row">
                <span>Balance before</span>
                <strong>${rupee(before.balance)}</strong>
            </div>`,
            `<div class="detail-row">
                <span>Balance after</span>
                <strong>${rupee(after.balance)}</strong>
            </div>`,
            `<div class="detail-row">
                <span>Operation</span>
                <strong>${esc(data.operation || operation.toUpperCase())}</strong>
            </div>`,
            `<div class="detail-row">
                <span>Status</span>
                <strong>${esc(data.status || "Success")}</strong>
            </div>`,
            `<div class="detail-row">
                <span>Amount</span>
                <strong>${rupee(data.amount)}</strong>
            </div>`
        ];

        container.innerHTML = `
            <section class="operation-report">
                ${rows.join("")}
                <p>${esc(data.message || "Transaction completed and recorded in the ledger.")}</p>
            </section>
        `;
    }

    function fillAccountSelect(select) {
        const eligible = accounts.filter(account =>
            account.accountNumber != null
        );

        select.innerHTML = "";

        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Select customer account";
        select.appendChild(placeholder);

        eligible.forEach(account => {
            const option = document.createElement("option");
            option.value = String(account.accountNumber);
            option.textContent = accountLabel(account);
            select.appendChild(option);
        });

        makeSearchableSelect(
            select,
            operation === "transfer"
                ? "Search by customer or account number"
                : "Search customer or account number"
        );

        if (select._searchInput && !eligible.length) {
            select._searchInput.placeholder = "No customer accounts available";
        }
    }

    function renderAccountSummary(containerId, account) {
        const container = $(containerId);

        if (!container) return;

        if (!account) {
            container.className = "empty";
            container.textContent = "Select an account to view its details.";
            return;
        }

        container.className = "";

        const rows = [
            `<div class="detail-name">${esc(account.name || "Customer")}</div>`,
            `<div class="detail-row"><span>Account number</span><strong>${esc(account.accountNumber)}</strong></div>`,
            `<div class="detail-row"><span>Balance</span><strong>${rupee(account.balance)}</strong></div>`,
            `<div class="detail-row"><span>Status</span><strong>${esc(account.status || "N/A")}</strong></div>`
        ];

        if (account.email) {
            rows.push(`<div class="detail-row"><span>Email</span><strong>${esc(account.email)}</strong></div>`);
        }

        const mobile = account.mobile || account.phone;

        if (mobile) {
            rows.push(`<div class="detail-row"><span>Mobile</span><strong>${esc(mobile)}</strong></div>`);
        }

        container.innerHTML = rows.join("");
    }

    function updateTransferSummaries() {
        renderAccountSummary(
            "from-account-summary",
            findAccount($("from-account").value)
        );

        renderAccountSummary(
            "to-account-summary",
            findAccount($("to-account").value)
        );
    }

    function updateSingleAccountSummary() {
        const container = $("account-summary");

        if (!container) return;

        const account = findAccount($("account-number").value);

        if (!account) {
            container.innerHTML = `
                <p class="summary-empty">
                    Select a customer account to view its account information.
                </p>
            `;
            return;
        }

        container.innerHTML = `
            <div class="account-owner">${esc(account.name || "Customer")}</div>
            <div class="account-number-label">Account number</div>
            <div class="account-number-value">${esc(account.accountNumber)}</div>
            <div class="summary-divider"></div>
            <div class="balance-label">Current balance</div>
            <div class="balance-value">${rupee(account.balance)}</div>
            <span class="summary-status">${esc(account.status)}</span>
        `;
    }

    function selectedAccount() {
        return findAccount($("account-number")?.value);
    }

    function loadAccounts() {
        return api("/admin/users").then(data => {
            accounts = data;

            if (operation === "transfer") {
                const from = $("from-account");
                const to = $("to-account");

                const previousFrom = from.value;
                const previousTo = to.value;

                fillAccountSelect(from);
                fillAccountSelect(to);

                if (findAccount(previousFrom)) {
                    from.value = previousFrom;
                }

                if (findAccount(previousTo)) {
                    to.value = previousTo;
                }

                syncSearchInput(from);
                syncSearchInput(to);

                updateTransferSummaries();
                return;
            }

            const select = $("account-number");
            const previousSelection = select.value;

            fillAccountSelect(select);

            if (findAccount(previousSelection)) {
                select.value = previousSelection;
            }

            syncSearchInput(select);
            updateSingleAccountSummary();
        });
    }

    function hideReview() {
        const box = $("review-box");

        if (box) {
            box.classList.remove("visible");
        }

        reviewConfirmed = false;
    }

    function getRequest() {
        const amount = Number($("amount").value);

        if (!Number.isFinite(amount) || amount <= 0) {
            throw new Error("Enter an amount greater than zero.");
        }

        if (operation === "transfer") {
            const fromAccount = Number($("from-account").value);
            const toAccount = Number($("to-account").value);

            if (!fromAccount || !toAccount) {
                throw new Error("Select both accounts.");
            }

            if (fromAccount === toAccount) {
                throw new Error("Sender and receiver accounts must be different.");
            }

            const sender = findAccount(fromAccount);
            const receiver = findAccount(toAccount);

            if (!sender || !receiver) {
                throw new Error("Unable to find the selected account details.");
            }

            return {
                endpoint: "/admin/operations/transfer",
                body: {
                    fromAccount,
                    toAccount,
                    amount: amount.toFixed(2)
                }
            };
        }

        const accountNumber = Number($("account-number").value);

        if (!accountNumber) {
            throw new Error("Select a customer account.");
        }

        return {
            endpoint: operation === "deposit"
                ? "/admin/operations/deposit"
                : "/admin/operations/withdrawal",
            body: {
                accountNumber,
                amount: amount.toFixed(2)
            }
        };
    }

    function showReview() {
        if (operation === "transfer") {
            const sender = findAccount($("from-account").value);
            const receiver = findAccount($("to-account").value);

            if (!sender || !receiver) {
                throw new Error("Select valid sender and receiver accounts.");
            }

            $("review-from").textContent =
                `${sender.name} — ${sender.accountNumber}`;

            $("review-to").textContent =
                `${receiver.name} — ${receiver.accountNumber}`;

            $("review-amount").textContent = rupee($("amount").value);
            $("review-box").classList.add("visible");
            return;
        }

        const account = selectedAccount();

        if (!account) {
            throw new Error("Select a valid customer account.");
        }

        $("review-account").textContent =
            `${account.name} — ${account.accountNumber}`;

        $("review-amount").textContent = rupee($("amount").value);
        $("review-box").classList.add("visible");
    }

    function showTransferReport(data, details) {
        const container = document.querySelector(".account-details");

        if (!container) return;

        const sender = details.sender;
        const receiver = details.receiver;

        const email = account =>
            account.email
                ? `<div>${esc(account.email)}</div>`
                : "";

        const mobile = account => {
            const number = account.mobile || account.phone;

            return number
                ? `<div>${esc(number)}</div>`
                : "";
        };

        const balanceRow = (label, before, after) => {
            if (!before || !after) return "";

            return `
                <div class="transfer-balance-row">
                    <span>${label}</span>
                    <strong>${rupee(before.balance)}</strong>
                    <strong>${rupee(after.balance)}</strong>
                </div>
            `;
        };

        container.innerHTML = `
            <section class="transfer-report">

                <div class="transfer-report-header">
                    <h3>Transfer Receipt</h3>
                    <span class="transfer-status">
                        ${esc(data.status || "Completed")}
                    </span>
                </div>

                <div class="transfer-parties">

                    <div class="transfer-party">
                        <div class="transfer-party-label">Sender</div>
                        <div class="transfer-party-name">
                            ${esc(sender?.name || "N/A")}
                        </div>
                        <div class="transfer-party-info">
                            <div>Account: ${esc(sender?.accountNumber ?? "N/A")}</div>
                            ${email(sender || {})}
                            ${mobile(sender || {})}
                        </div>
                    </div>

                    <div class="transfer-party">
                        <div class="transfer-party-label">Receiver</div>
                        <div class="transfer-party-name">
                            ${esc(receiver?.name || "N/A")}
                        </div>
                        <div class="transfer-party-info">
                            <div>Account: ${esc(receiver?.accountNumber ?? "N/A")}</div>
                            ${email(receiver || {})}
                            ${mobile(receiver || {})}
                        </div>
                    </div>

                </div>

                <div class="transfer-amount-box">
                    <span>Amount transferred</span>
                    <strong>${rupee(data.amount)}</strong>
                </div>

                <div class="transfer-balance-section">
                    <h4>Balance summary</h4>

                    <div class="transfer-balance-table">
                        <div class="transfer-balance-row header">
                            <span>Account</span>
                            <strong>Before</strong>
                            <strong>After</strong>
                        </div>

                        ${balanceRow("Sender", details.senderBefore, details.senderAfter)}
                        ${balanceRow("Receiver", details.receiverBefore, details.receiverAfter)}
                    </div>
                </div>

                <div class="transfer-report-footer">
                    <strong>Transaction:</strong> TRANSFER
                    <br>
                    ${esc(data.message || "Transfer response received.")}
                </div>

            </section>
        `;
    }

    async function processOperation() {
        const request = getRequest();

        const senderBefore = operation === "transfer"
            ? findAccount($("from-account").value)
            : null;

        const receiverBefore = operation === "transfer"
            ? findAccount($("to-account").value)
            : null;

        const customerBefore = operation !== "transfer"
            ? selectedAccount()
            : null;

        submitButton.disabled = true;
        submitButton.textContent = "Processing...";

        try {
            const data = await api(
                request.endpoint,
                "POST",
                request.body
            );

            await loadAccounts();

            const details = operation === "transfer"
                ? {
                    sender: senderBefore,
                    receiver: receiverBefore,
                    senderBefore,
                    receiverBefore,
                    senderAfter: findAccount(senderBefore.accountNumber),
                    receiverAfter: findAccount(receiverBefore.accountNumber)
                }
                : {
                    customer: customerBefore,
                    customerBefore,
                    customerAfter: findAccount(customerBefore.accountNumber)
                };

            if (operation === "transfer") {
                updateTransferSummaries();
                showTransferReport(data, details);
                showMessage((data.message || "completed").replace(/\brecordedin\b/gi, "recorded in"));
            } else {
                showOperationReport(data, details);
                showMessage(data.status === "Pending" ? (data.message || "Pending") : "completed");
            }

            $("amount").value = "";
            hideReview();

            if (operation === "transfer") {
                updateTransferSummaries();
            }

        } catch (error) {
            showMessage(error.message, true);

        } finally {
            submitButton.disabled = false;

            submitButton.textContent =
                operation === "deposit" ? "Review deposit" :
                operation === "withdrawal" ? "Review withdrawal" :
                "Review transfer";
        }
    }

    form.addEventListener("submit", event => {
        event.preventDefault();

        message.hidden = true;
        result.hidden = true;

        try {
            getRequest();

            if (!reviewConfirmed) {
                showReview();
                return;
            }

            processOperation();

        } catch (error) {
            showMessage(error.message, true);
        }
    });

    if (operation === "transfer") {
        $("from-account").addEventListener("change", () => {
            hideReview();
            result.hidden = true;
            message.hidden = true;
            updateTransferSummaries();
        });

        $("to-account").addEventListener("change", () => {
            hideReview();
            result.hidden = true;
            message.hidden = true;
            updateTransferSummaries();
        });

        $("amount").addEventListener("input", hideReview);

        $("cancel-review").addEventListener("click", hideReview);

        $("confirm-review").addEventListener("click", () => {
            reviewConfirmed = true;
            $("review-box").classList.remove("visible");
            processOperation();
        });
    }

    if (operation === "deposit" || operation === "withdrawal") {
        $("account-number").addEventListener("change", () => {
            hideReview();
            result.hidden = true;
            message.hidden = true;
            updateSingleAccountSummary();
        });

        $("amount").addEventListener("input", hideReview);

        $("cancel-review").addEventListener("click", hideReview);

        $("confirm-review").addEventListener("click", () => {
            reviewConfirmed = true;
            $("review-box").classList.remove("visible");
            processOperation();
        });
    }

    loadAccounts().catch(error =>
        showMessage(error.message, true)
    );

    submitButton.textContent =
        operation === "deposit" ? "Review deposit" :
        operation === "withdrawal" ? "Review withdrawal" :
        "Review transfer";

})();