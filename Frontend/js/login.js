    (function () {
        const $ = id => document.getElementById(id);
        const loginForm = $("login-form");
        const box = $("message");

        loginForm.querySelector(".btn-submit").type = "submit";

        function show(text, isError) {
            box.textContent = text;
            box.className = isError ? "msg-error" : "msg-success";
            box.style.display = "block";
        }

        loginForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const email = $("login-email").value.trim();
            const password = $("login-password").value;
            if (!email || !password) return show("Enter your administrator email and password.", true);

            const btn = loginForm.querySelector(".btn-submit");
            btn.disabled = true;
            try {
                const user = await api("/auth/login", "POST", { role: "ADMIN", email, password });
                if (user.role !== "ADMIN") throw new Error("Administrator access only.");
                saveUser(user);
                window.location = "admin_overview.html";
            } catch (err) {
                show(err.message, true);
            } finally {
                btn.disabled = false;
            }
        });
    })();
